/**
 * Creates the global DB and one DB per region on the local
 * PostgreSQL server, then applies the SQL files in sql/directory and sql/regional.
 *
 * Each database records applied files in schema_migrations, so running setup
 * again only applies new files.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminConnectionString, connectionString, databaseName, REGIONS, type RegionCode } from '../src/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reset = process.argv.includes('--reset');
const quiet = process.argv.includes('--quiet');
const log = (msg: string) => { if (!quiet) console.log(msg); };

type Target = RegionCode | 'directory';
const targets: Target[] = ['directory', ...REGIONS.map((r) => r.code)];

async function main(): Promise<void> {
  const admin = new pg.Client({ connectionString: adminConnectionString() });
  await admin.connect();
  try {
    for (const target of targets) {
      const db = databaseName(target);
      if (reset) {
        await admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(db)} WITH (FORCE)`);
        log(`dropped   ${db}`);
      }
      const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
      if (exists.rowCount === 0) {
        await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(db)}`);
        log(`created   ${db}`);
      } else {
        log(`exists    ${db}`);
      }
    }
  } finally {
    await admin.end();
  }

  for (const target of targets) {
    const folder = path.join(ROOT, 'sql', target === 'directory' ? 'directory' : 'regional');
    await applyMigrations(target, folder);
  }

  const dir = new pg.Client({ connectionString: connectionString('directory') });
  await dir.connect();
  try {
    for (const r of REGIONS) {
      await dir.query(
        `INSERT INTO region (region_code, name) VALUES ($1, $2)
         ON CONFLICT (region_code) DO UPDATE SET name = EXCLUDED.name`,
        [r.code, r.name],
      );
    }
  } finally {
    await dir.end();
  }
  log('done.');
}

async function applyMigrations(target: Target, folder: string): Promise<void> {
  const client = new pg.Client({ connectionString: connectionString(target) });
  await client.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const applied = new Set(
      (await client.query<{ filename: string }>('SELECT filename FROM schema_migrations')).rows.map((r) => r.filename),
    );
    const files = (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(path.join(folder, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        log(`applied   ${databaseName(target)} <- ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Failed to apply ${file} to ${databaseName(target)}: ${(err as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  console.error('\nIs PostgreSQL running, and are PGUSER/PGPASSWORD in .env correct?');
  process.exit(1);
});
