/**
 * Session tokens look like "<region>.<random base64url>".
 * The region prefix lets the backend find the right regional DB for a request
 * without asking the global directory. Only SHA-256(token) is stored in the DB.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { RegionCode } from '../config.js';
import { isRegionCode } from '../db/regionRouter.js';

export function newSessionToken(region: RegionCode): string {
  return `${region}.${randomBytes(32).toString('base64url')}`;
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function regionOfToken(token: string): RegionCode | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const region = token.slice(0, dot);
  return isRegionCode(region) ? region : null;
}
