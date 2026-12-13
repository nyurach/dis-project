/**
 * Sign-up and login API (design section 3.1, Figure 1).
 *
 *   GET  /api/auth/countries   countries for the sign-up form, with the region their data goes to
 *   POST /api/auth/signup      create an account in the home region, then log in
 *   POST /api/auth/login       check e-mail + password + role, start a session
 *   POST /api/auth/logout      end the session
 *   GET  /api/auth/me          the logged-in user (401 if none)
 *
 * The session token is kept in an HttpOnly cookie, never in the response body.
 */
import { Router } from 'express';
import {
  AppError, login, logout, registerUser, REGIONS, type PublicUser, type RegisterInput, type RoleName,
} from '../../../tigress-db/src/index.js';
import { clearSessionCookie, readCookie, requireUser, SESSION_COOKIE, setSessionCookie } from '../http.js';

export const authRouter = Router();

/** The fields the pages need; internal ones (timestamps, phone, ...) stay on the server. */
function toClientUser(u: PublicUser) {
  return {
    userId: u.userId, role: u.role, name: u.name, surname: u.surname, email: u.email,
    country: u.country, homeRegion: u.homeRegion, preferredLanguage: u.preferredLanguage, timezone: u.timezone,
  };
}

/** Reads an optional string field; empty strings count as "not given". */
function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Only students and teachers can log in through the page (see the role cards in Figure 1). */
function pageRole(value: unknown): RoleName {
  if (value === 'student' || value === 'teacher') return value;
  throw new AppError('VALIDATION', 'Please choose Student or Teacher');
}

/**
 * Countries the sign-up form offers, each with the region whose database will
 * store the account. Output: `[{ code: 'FI', region: 'eu', regionName: 'Europe' }, ...]`
 */
authRouter.get('/countries', (_req, res) => {
  res.json(REGIONS.flatMap((r) => r.countries.map((code) => ({ code, region: r.code, regionName: r.name }))));
});

/**
 * Sign-up. Input: `{ role, name, surname, email, password, country, birthDate?, gender?,
 * preferredLanguage?, timezone? }`. The account is written to the region of `country`;
 * then the user is logged in (session cookie).
 * Output: `201 { user }`. Errors: 400 VALIDATION, 409 EMAIL_TAKEN, 503 DB_UNAVAILABLE.
 */
authRouter.post('/signup', async (req, res) => {
  const b = req.body ?? {};
  const input: RegisterInput = {
    role: pageRole(b.role),
    name: String(b.name ?? ''),
    surname: String(b.surname ?? ''),
    email: String(b.email ?? ''),
    password: String(b.password ?? ''),
    country: String(b.country ?? ''),
    birthDate: optionalText(b.birthDate),
    gender: optionalText(b.gender),
    preferredLanguage: optionalText(b.preferredLanguage),
    timezone: optionalText(b.timezone),
  };
  await registerUser(input);
  const session = await login({ email: input.email, password: input.password, role: input.role });
  setSessionCookie(res, session.sessionToken, null);
  res.status(201).json({ user: toClientUser(session.user) });
});

/**
 * Login. Input: `{ email, password, role, keepSignedIn }`.
 * Output: `{ user }` + session cookie (kept for 30 days with keepSignedIn, otherwise until the browser closes).
 * Errors: 400 VALIDATION, 401 INVALID_CREDENTIALS, 403 WRONG_ROLE, 503 DB_UNAVAILABLE.
 */
authRouter.post('/login', async (req, res) => {
  const b = req.body ?? {};
  const keepSignedIn = b.keepSignedIn === true;
  const session = await login({
    email: String(b.email ?? ''),
    password: String(b.password ?? ''),
    role: pageRole(b.role),
    keepSignedIn,
  });
  setSessionCookie(res, session.sessionToken, keepSignedIn ? session.expiresAt : null);
  res.json({ user: toClientUser(session.user) });
});

/** Logout: revokes the session in its region and deletes the cookie. Output: `204`. */
authRouter.post('/logout', async (req, res) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await logout(token);
  clearSessionCookie(res);
  res.status(204).end();
});

/** The logged-in user. Output: `{ user }`, or 401 NOT_LOGGED_IN. */
authRouter.get('/me', requireUser, (_req, res) => {
  res.json({ user: toClientUser(res.locals.user) });
});
