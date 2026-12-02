/**
 * Account registration and login across regional databases.
 *
 * Databases involved:
 *   - global directory DB: e-mail lookup key -> home region (no personal data)
 *   - regional DBs (eu, asia, me): the actual user rows and sessions
 *
 * REGISTRATION (a small saga with a compensation step, because one SQL
 * transaction cannot span two databases):
 *   1. pick the home region from the user's country
 *   2. reserve the e-mail in the directory (status 'pending') -> global uniqueness
 *   3. insert the user into the regional DB
 *      - on failure: delete the reservation again (compensation) and rethrow
 *   4. mark the directory entry 'active'
 *
 * LOGIN:
 *   1. ask the directory which region holds the e-mail
 *      - if the directory is down, ask every region in parallel instead (fallback)
 *   2. load the user from that region and verify the password
 *   3. check the selected role (Student/Teacher) matches
 *   4. create a session in the same region and return its token
 */
import { randomUUID } from 'node:crypto';
import { SESSION_TTL_HOURS, type RegionCode } from '../config.js';
import { emailLookupKey, normalizeEmail } from '../auth/emailLookup.js';
import { DUMMY_HASH_PROMISE, hashPassword, verifyPassword } from '../auth/password.js';
import { hashSessionToken, newSessionToken, regionOfToken } from '../auth/sessionToken.js';
import { allRegionCodes, regionPool, withTransaction } from '../db/pools.js';
import { regionForCountry } from '../db/regionRouter.js';
import { AuthError, isConnectionError, wrapDbError } from '../errors.js';
import * as directory from '../repositories/directoryRepository.js';
import * as sessions from '../repositories/sessionRepository.js';
import * as users from '../repositories/userRepository.js';
import {
  SELF_REGISTER_ROLES,
  type LoginInput,
  type LoginResult,
  type PublicUser,
  type RegisterInput,
  type RoleName,
} from '../types.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

/**
 * Registers a new account in the correct regional database.
 *
 * @param input sign-up form data; `country` decides the home region
 * @param options.allowedRoles roles accepted (default: student, teacher).
 *        An admin tool may pass all roles to create staff accounts.
 * @returns the created user (without password hash)
 * @throws AuthError VALIDATION | EMAIL_TAKEN | DB_UNAVAILABLE
 */
export async function registerUser(
  input: RegisterInput,
  options: { allowedRoles?: readonly RoleName[] } = {},
): Promise<PublicUser> {
  validateRegistration(input, options.allowedRoles ?? SELF_REGISTER_ROLES);

  const email = normalizeEmail(input.email);
  const lookup = emailLookupKey(email);
  const region = regionForCountry(input.country);
  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);

  // Step 2: reserve the e-mail globally.
  let reserved: boolean;
  try {
    reserved = await directory.reserveEmail(lookup, userId, region);
  } catch (err) {
    throw wrapDbError(err, 'Account directory is unavailable, please try again later');
  }
  if (!reserved) throw new AuthError('EMAIL_TAKEN', 'An account with this e-mail already exists');

  // Step 3: write the user to the home region; undo the reservation on failure.
  try {
    await users.insertUser(regionPool(region), {
      userId,
      role: input.role,
      name: input.name.trim(),
      surname: input.surname.trim(),
      email,
      passwordHash,
      country: input.country.trim().toUpperCase(),
      homeRegion: region,
      birthDate: input.birthDate,
      gender: input.gender,
      preferredLanguage: input.preferredLanguage,
      timezone: input.timezone,
      phoneNumber: input.phoneNumber,
    });
  } catch (err) {
    await directory.deleteEntry(userId).catch(() => {
      /* if this also fails the entry stays 'pending'; see README "Known limitations" */
    });
    if ((err as { code?: string }).code === '23505') {
      throw new AuthError('EMAIL_TAKEN', 'An account with this e-mail already exists');
    }
    throw wrapDbError(err, `The ${region} database is unavailable, please try again later`);
  }

  // Step 4: confirm. Login does not depend on this flag, so a failure here is harmless.
  await directory.activateEntry(userId).catch(() => {});

  const created = await users.findUserById(regionPool(region), userId);
  return created!;
}

/**
 * Logs a user in and creates a session in their home region.
 *
 * @param input e-mail, password, optional role choice and "keep me signed in"
 * @returns the user, an opaque session token and its expiry time
 * @throws AuthError VALIDATION | INVALID_CREDENTIALS | WRONG_ROLE | DB_UNAVAILABLE
 */
export async function login(input: LoginInput): Promise<LoginResult> {
  if (!input.email?.trim() || !input.password) {
    throw new AuthError('VALIDATION', 'E-mail and password are required');
  }
  const email = normalizeEmail(input.email);

  const found = await findUserAnyRegion(email);
  // Always run one scrypt verification so unknown e-mails take as long as wrong passwords.
  const ok = await verifyPassword(input.password, found?.user.passwordHash ?? (await DUMMY_HASH_PROMISE));
  if (!found || !ok) throw new AuthError('INVALID_CREDENTIALS', 'Wrong e-mail or password');

  const { user, region } = found;
  if (input.role && input.role !== user.role) {
    throw new AuthError('WRONG_ROLE', `This account is not registered as a ${input.role}`);
  }

  const token = newSessionToken(region);
  const ttlHours = input.keepSignedIn ? SESSION_TTL_HOURS.keepSignedIn : SESSION_TTL_HOURS.normal;
  const expiresAt = new Date(Date.now() + ttlHours * 3600_000);

  try {
    const lastLoginAt = await withTransaction(regionPool(region), async (tx) => {
      await sessions.insertSession(tx, hashSessionToken(token), user.userId, expiresAt);
      return users.touchLastLogin(tx, user.userId);
    });
    return { user: { ...users.toPublicUser(user), lastLoginAt }, sessionToken: token, expiresAt };
  } catch (err) {
    throw wrapDbError(err, `The ${region} database is unavailable, please try again later`);
  }
}

/**
 * Resolves a session token (from a cookie/header) to its user.
 * Uses the region prefix in the token, so the directory is not needed.
 *
 * @returns the user, or null if the token is unknown, expired or revoked
 */
export async function getUserBySessionToken(token: string): Promise<PublicUser | null> {
  const region = regionOfToken(token);
  if (!region) return null;
  const pool = regionPool(region);
  const userId = await sessions.findActiveSessionUserId(pool, hashSessionToken(token));
  return userId ? users.findUserById(pool, userId) : null;
}

/**
 * Logs out: revokes the session.
 * @returns true if an active session was revoked
 */
export async function logout(token: string): Promise<boolean> {
  const region = regionOfToken(token);
  if (!region) return false;
  return sessions.revokeSession(regionPool(region), hashSessionToken(token));
}

// --------------------------------------------------------------- helpers --

/**
 * Finds the account for an e-mail: directory first, then (only if the
 * directory is unreachable) a parallel search of all regions.
 */
async function findUserAnyRegion(
  email: string,
): Promise<{ user: users.UserWithSecret; region: RegionCode } | null> {
  let entry: directory.DirectoryEntry | null;
  try {
    entry = await directory.findByEmailLookup(emailLookupKey(email));
  } catch (err) {
    if (!isConnectionError(err)) throw err;
    return searchAllRegions(email);
  }
  if (!entry) return null;

  try {
    const user = await users.findUserByEmail(regionPool(entry.region), email);
    return user ? { user, region: entry.region } : null;
  } catch (err) {
    throw wrapDbError(err, `The ${entry.region} database is unavailable, please try again later`);
  }
}

/** Fallback when the directory is down: ask every regional DB at once. */
async function searchAllRegions(
  email: string,
): Promise<{ user: users.UserWithSecret; region: RegionCode } | null> {
  const regions = allRegionCodes();
  const results = await Promise.allSettled(
    regions.map((r) => users.findUserByEmail(regionPool(r), email)),
  );
  for (let i = 0; i < regions.length; i++) {
    const res = results[i];
    if (res.status === 'fulfilled' && res.value) return { user: res.value, region: regions[i] };
  }
  if (results.some((r) => r.status === 'rejected')) {
    // The account might be in a region we could not reach.
    throw new AuthError('DB_UNAVAILABLE', 'Login is temporarily unavailable, please try again later');
  }
  return null;
}

function validateRegistration(input: RegisterInput, allowedRoles: readonly RoleName[]): void {
  const problems: string[] = [];
  if (!input.email || !EMAIL_RE.test(input.email.trim())) problems.push('a valid e-mail');
  if (!input.password || input.password.length < MIN_PASSWORD_LENGTH) {
    problems.push(`a password of at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (!input.name?.trim()) problems.push('a first name');
  if (!input.surname?.trim()) problems.push('a surname');
  if (!input.country || !/^[A-Za-z]{2}$/.test(input.country.trim())) {
    problems.push('a 2-letter country code');
  }
  if (!allowedRoles.includes(input.role)) problems.push(`a role from: ${allowedRoles.join(', ')}`);
  if (input.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
    problems.push('a birth date as YYYY-MM-DD');
  }
  if (problems.length) {
    throw new AuthError('VALIDATION', `Please provide ${problems.join(', ')}`);
  }
}

/**
 * Repairs registrations that crashed between "reserve e-mail" and "activate":
 * a stale 'pending' directory entry is activated if the user exists in its
 * region, otherwise deleted so the e-mail can be used again.
 * The backend should call it periodically (e.g. every few minutes).
 *
 * @param olderThanMinutes only touch reservations at least this old
 * @returns how many entries were activated / deleted
 */
export async function cleanupStaleReservations(
  olderThanMinutes = 10,
): Promise<{ activated: number; deleted: number }> {
  const stale = await directory.findStalePending(olderThanMinutes);
  let activated = 0;
  let deleted = 0;
  for (const entry of stale) {
    const user = await users.findUserById(regionPool(entry.region), entry.userId);
    if (user) {
      await directory.activateEntry(entry.userId);
      activated++;
    } else {
      await directory.deleteEntry(entry.userId);
      deleted++;
    }
  }
  return { activated, deleted };
}

/**
 * Finds a user by e-mail without a password (directory, then home region).
 * For internal tools such as the seed script only; never expose this to the frontend.
 */
export async function findUserByEmailInternal(email: string): Promise<PublicUser | null> {
  const found = await findUserAnyRegion(normalizeEmail(email));
  return found ? users.toPublicUser(found.user) : null;
}
