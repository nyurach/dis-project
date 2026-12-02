/**
 * Role-based access control (design section 7, access rights table in section 2).
 * Services receive the logged-in user ("actor", from getUserBySessionToken) and
 * check the role here before touching any database.
 */
import { AppError } from '../errors.js';
import { isRegionCode } from '../db/regionRouter.js';
import type { RegionCode } from '../config.js';
import type { PublicUser, RoleName } from '../types.js';

/**
 * Throws FORBIDDEN unless the actor has one of the roles.
 * @param action  human readable action for the error message, e.g. "submit homework"
 */
export function requireRole(actor: PublicUser, roles: readonly RoleName[], action: string): void {
  if (!actor || !roles.includes(actor.role)) {
    throw new AppError('FORBIDDEN', `Only ${roles.join(' / ')} users can ${action}`);
  }
}

/** Validates a region code that came from the client (e.g. from a review list item). */
export function requireRegion(value: string): RegionCode {
  if (!isRegionCode(value)) throw new AppError('VALIDATION', `Unknown region "${value}"`);
  return value;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Throws VALIDATION if `value` is not a UUID (avoids a DB error on bad ids). */
export function requireUuid(value: string, what: string): void {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new AppError('VALIDATION', `Invalid ${what} id`);
  }
}
