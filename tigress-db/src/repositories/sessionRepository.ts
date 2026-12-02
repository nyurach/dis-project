/**
 * Queries against the user_session table of ONE regional database.
 */
import type { Queryable } from '../db/pools.js';

export async function insertSession(
  db: Queryable,
  tokenHash: string,
  userId: string,
  expiresAt: Date,
): Promise<void> {
  await db.query(
    `INSERT INTO user_session (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt],
  );
}

export async function findActiveSessionUserId(db: Queryable, tokenHash: string): Promise<string | null> {
  const res = await db.query<{ user_id: string }>(
    `SELECT user_id FROM user_session
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  return res.rows[0]?.user_id ?? null;
}

export async function revokeSession(db: Queryable, tokenHash: string): Promise<boolean> {
  const res = await db.query(
    `UPDATE user_session SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash],
  );
  return res.rowCount === 1;
}
