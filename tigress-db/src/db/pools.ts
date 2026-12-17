/**
 * Connection pools: one per regional database plus one for the global db.
 * Pools are created lazily and shared by the whole process.
 */
import pg from 'pg';
import { connectionString, REGIONS, type RegionCode } from '../config.js';

const pools = new Map<string, pg.Pool>();

function getPool(target: RegionCode | 'directory'): pg.Pool {
  let pool = pools.get(target);
  if (!pool) {
    pool = new pg.Pool({ connectionString: connectionString(target), max: 10 });
    // Without a listener, a database that goes down while a connection is idle would stop the whole process.
    // The pool drops the broken connection itself; the next query reports the problem.
    pool.on('error', () => {});
    pools.set(target, pool);
  }
  return pool;
}

export function regionPool(region: RegionCode): pg.Pool {
  return getPool(region);
}

export function directoryPool(): pg.Pool {
  return getPool('directory');
}

export function allRegionCodes(): RegionCode[] {
  return REGIONS.map((r) => r.code);
}

export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

export async function withTransaction<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function closeAllPools(): Promise<void> {
  const all = [...pools.values()];
  pools.clear();
  await Promise.all(all.map((p) => p.end()));
}
