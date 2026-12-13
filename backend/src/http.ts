/**
 * Shared HTTP helpers for all routes: session cookie handling, the
 * "who is logged in" middleware and the error handler.
 *
 * Teammates adding routes (student page, homework, ...) use `requireUser`:
 *
 *   router.get('/student/page', requireUser, async (req, res) => {
 *     res.json(await getStudentPage(res.locals.user));
 *   });
 */
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { AppError, getUserBySessionToken, HTTP_STATUS, type PublicUser } from '../../tigress-db/src/index.js';

/** Name of the cookie that holds the session token ("<region>.<random>"). */
export const SESSION_COOKIE = 'tigress_session';

/**
 * Reads one cookie from the request header.
 * @returns the cookie value, or null if it is not set
 */
export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/**
 * Stores the session token in an HttpOnly cookie (JavaScript in the page cannot read it).
 * @param expiresAt when "keep me signed in" is chosen the cookie lives until then;
 *                  otherwise null = deleted when the browser closes
 */
export function setSessionCookie(res: Response, token: string, expiresAt: Date | null): void {
  const options: CookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' };
  if (expiresAt) options.expires = expiresAt;
  res.cookie(SESSION_COOKIE, token, options);
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/**
 * The user fields the pages need; internal ones (timestamps, phone, ...) stay
 * on the server. Used by every route that sends a user to the browser.
 */
export function toClientUser(u: PublicUser) {
  return {
    userId: u.userId, role: u.role, name: u.name, surname: u.surname, email: u.email,
    country: u.country, homeRegion: u.homeRegion, birthDate: u.birthDate,
    preferredLanguage: u.preferredLanguage, timezone: u.timezone,
  };
}

/**
 * Finds the logged-in user of a request from the session cookie.
 * @returns the user, or null if there is no valid session
 */
export async function currentUser(req: Request): Promise<PublicUser | null> {
  const token = readCookie(req, SESSION_COOKIE);
  return token ? getUserBySessionToken(token) : null;
}

/**
 * Middleware: lets the request through only with a valid session and puts the
 * user in `res.locals.user`. Otherwise answers 401.
 */
export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = await currentUser(req);
  if (!user) {
    res.status(401).json({ code: 'NOT_LOGGED_IN', message: 'Please log in' });
    return;
  }
  res.locals.user = user;
  next();
}

/**
 * Error handler (registered last). Expected errors from tigress-db are AppErrors
 * with a stable code: they become `{ code, message }` with the matching status.
 * Anything else is a bug: logged, and the client gets a generic 500.
 */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(HTTP_STATUS[err.code]).json({ code: err.code, message: err.message });
    return;
  }
  if ((err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ code: 'VALIDATION', message: 'Request body is not valid JSON' });
    return;
  }
  console.error(err);
  res.status(500).json({ code: 'INTERNAL', message: 'Something went wrong, please try again' });
}
