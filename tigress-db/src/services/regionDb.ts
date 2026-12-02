/**
 * Small helpers used by every service to run work against ONE regional database
 * and turn "database unreachable" errors into AppError('DB_UNAVAILABLE').
 */
import type { RegionCode } from '../config.js';
import { regionPool, withTransaction, type Queryable } from '../db/pools.js';
import { wrapDbError } from '../errors.js';

/**
 * Runs `work` in a transaction on the region's database.
 * @returns what `work` returns (committed), or rethrows (rolled back)
 */
export async function inRegionTransaction<T>(region: RegionCode, work: (tx: Queryable) => Promise<T>): Promise<T> {
  try {
    return await withTransaction(regionPool(region), work);
  } catch (err) {
    throw wrapDbError(err, `The ${region} database is unavailable, please try again later`);
  }
}

/** Runs read-only `work` on the region's database (no transaction). */
export async function readRegion<T>(region: RegionCode, work: (db: Queryable) => Promise<T>): Promise<T> {
  try {
    return await work(regionPool(region));
  } catch (err) {
    throw wrapDbError(err, `The ${region} database is unavailable, please try again later`);
  }
}
