/**
 * Errors thrown by the services. Each has a stable `code` so the backend can
 * map it to an HTTP status:
 *
 *   VALIDATION 400 | INVALID_CREDENTIALS 401 | WRONG_ROLE, FORBIDDEN, NOT_ENROLLED 403
 *   NOT_FOUND 404 | EMAIL_TAKEN, CONFLICT, DEADLINE_PASSED 409
 *   DB_UNAVAILABLE 503
 */
export type AppErrorCode =
  | 'VALIDATION'
  | 'EMAIL_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'WRONG_ROLE'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'NOT_ENROLLED'
  | 'CONFLICT'
  | 'DEADLINE_PASSED'
  | 'DB_UNAVAILABLE';

export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Suggested HTTP status for each error code (for the backend). */
export const HTTP_STATUS: Record<AppErrorCode, number> = {
  VALIDATION: 400,
  INVALID_CREDENTIALS: 401,
  WRONG_ROLE: 403,
  FORBIDDEN: 403,
  NOT_ENROLLED: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  CONFLICT: 409,
  DEADLINE_PASSED: 409,
  DB_UNAVAILABLE: 503,
};

/** Kept for the auth code: AuthError is the same class as AppError. */
export { AppError as AuthError };
export type AuthErrorCode = AppErrorCode;

const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'EHOSTUNREACH',
  '3D000', // database does not exist
  '28P01', // wrong password for the DB user
  '57P01', '57P03', '08001', '08006', // server shutting down / cannot connect
]);

/** True if `err` means "this database cannot be reached" rather than a bad query. */
export function isConnectionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: string }).code;
  if (code && CONNECTION_ERROR_CODES.has(code)) return true;
  if (err instanceof AggregateError) return err.errors.some(isConnectionError);
  return /Connection terminated|timeout exceeded when trying to connect/i.test(err.message);
}

/**
 * Turns a DB connection error into AppError('DB_UNAVAILABLE', message);
 * other errors are returned unchanged.
 */
export function wrapDbError(err: unknown, message: string): Error {
  if (err instanceof AppError) return err;
  if (isConnectionError(err)) return new AppError('DB_UNAVAILABLE', message);
  return err as Error;
}
