import { pathToFileURL } from 'node:url';
import { closeAllPools, directoryPool, getCatalogueChecksums, regionPool, REGIONS } from '../src/index.js';

const COUNT_QUERY = `
  SELECT
    (SELECT COUNT(*) FROM app_user u JOIN role r ON r.role_id = u.role_id WHERE r.name = 'student')::int AS students,
    (SELECT COUNT(*) FROM app_user u JOIN role r ON r.role_id = u.role_id WHERE r.name = 'teacher')::int AS teachers,
    (SELECT COUNT(*) FROM app_user u JOIN role r ON r.role_id = u.role_id WHERE r.name NOT IN ('student', 'teacher'))::int AS staff,
    (SELECT COUNT(*) FROM course)::int AS courses,
    (SELECT COUNT(*) FROM curriculum)::int AS curricula,
    (SELECT COUNT(*) FROM lesson)::int AS lessons,
    (SELECT COUNT(*) FROM material)::int AS materials,
    (SELECT COUNT(*) FROM assignment)::int AS assignments,
    (SELECT COUNT(*) FROM enrolment)::int AS enrolments,
    (SELECT COUNT(*) FROM lesson_progress)::int AS "lessons done"`;

export async function printStats(): Promise<void> {
  const rows: Record<string, unknown> = {};
  const submissions: Record<string, unknown> = {};
  for (const { code } of REGIONS) {
    const db = regionPool(code);
    try {
      rows[code] = (await db.query(COUNT_QUERY)).rows[0];
      const byStatus = await db.query(`SELECT status, COUNT(*)::int AS n FROM submission GROUP BY status ORDER BY status`);
      const byPartition = await db.query(
        `SELECT tableoid::regclass::text AS part, COUNT(*)::int AS n FROM submission GROUP BY 1 ORDER BY 1`,
      );
      submissions[code] = Object.fromEntries([...byStatus.rows, ...byPartition.rows].map((r) => [r.status ?? r.part, r.n]));
    } catch {
      rows[code] = { reachable: false };
    }
  }
  console.log('\nRows per regional database (users and their records: home region only; catalogue: full copy everywhere)');
  console.table(rows);
  const checksums = await getCatalogueChecksums();
  const known = Object.values(checksums).filter((c) => c !== null);
  console.log(`Catalogue copies: ${new Set(known).size <= 1 ? 'identical' : 'DIFFERENT (replication still has to run)'}`, checksums);
  console.log('Submissions per region by status and by hash partition');
  console.table(submissions);

  try {
    const res = await directoryPool().query(
      `SELECT region_code, COUNT(*)::int AS n FROM user_directory GROUP BY region_code ORDER BY region_code`,
    );
    console.log('Global directory: accounts per home region');
    console.table(Object.fromEntries(res.rows.map((r) => [r.region_code, r.n])));
  } catch {
    console.log('Global directory: UNREACHABLE');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  printStats()
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(() => closeAllPools());
}
