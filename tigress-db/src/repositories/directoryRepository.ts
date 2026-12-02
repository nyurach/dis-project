/**
 * Queries against the global DB (email lookup key -> home region).
 */
import type { RegionCode } from '../config.js';
import { directoryPool, type Queryable } from '../db/pools.js';

export interface DirectoryEntry {
  userId: string;
  region: RegionCode;
  status: 'pending' | 'active';
}

export async function reserveEmail(
  emailLookup: string,
  userId: string,
  region: RegionCode,
  db: Queryable = directoryPool(),
): Promise<boolean> {
  const res = await db.query(
    `INSERT INTO user_directory (email_lookup, user_id, region_code, status)
     VALUES ($1, $2, $3, 'pending')
     ON CONFLICT (email_lookup) DO NOTHING`,
    [emailLookup, userId, region],
  );
  return res.rowCount === 1;
}

export async function activateEntry(userId: string, db: Queryable = directoryPool()): Promise<void> {
  await db.query(`UPDATE user_directory SET status = 'active' WHERE user_id = $1`, [userId]);
}

export async function deleteEntry(userId: string, db: Queryable = directoryPool()): Promise<void> {
  await db.query(`DELETE FROM user_directory WHERE user_id = $1`, [userId]);
}

export async function findByEmailLookup(
  emailLookup: string,
  db: Queryable = directoryPool(),
): Promise<DirectoryEntry | null> {
  const res = await db.query<{ user_id: string; region_code: RegionCode; status: 'pending' | 'active' }>(
    `SELECT user_id, region_code, status FROM user_directory WHERE email_lookup = $1`,
    [emailLookup],
  );
  const row = res.rows[0];
  return row ? { userId: row.user_id, region: row.region_code, status: row.status } : null;
}

export async function findStalePending(
  olderThanMinutes: number,
  db: Queryable = directoryPool(),
): Promise<{ userId: string; region: RegionCode }[]> {
  const res = await db.query<{ user_id: string; region_code: RegionCode }>(
    `SELECT user_id, region_code FROM user_directory
     WHERE status = 'pending' AND created_at < now() - make_interval(mins => $1)`,
    [olderThanMinutes],
  );
  return res.rows.map((r) => ({ userId: r.user_id, region: r.region_code }));
}
