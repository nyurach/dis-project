/**
 * E-mail helpers. The global directory never stores the e-mail itself, only a
 * keyed hash of it (HMAC-SHA256), so it holds no readable personal data.
 */
import { createHmac } from 'node:crypto';
import { EMAIL_LOOKUP_SECRET } from '../config.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailLookupKey(email: string): string {
  return createHmac('sha256', EMAIL_LOOKUP_SECRET).update(normalizeEmail(email)).digest('hex');
}
