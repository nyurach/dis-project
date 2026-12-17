/**
 * SQL for catalogue replication: the change log (source region), the position
 * (target region), and reading / writing a whole course or curriculum.
 */
import type { RegionCode } from '../config.js';
import type { Queryable } from '../db/pools.js';

export type CatalogueEntity = 'course' | 'curriculum';
export interface CatalogueChange { changeId: string; entity: CatalogueEntity; entityId: string }

/** Any fixed number: names the lock that orders writers of the change log. */
const CHANGE_LOG_LOCK = 4_715_001;

// -------------------------------------------------------------- change log --

/**
 * Adds a change to the log. Call it at the end of the transaction that changed the row.
 * The lock is held until commit, so ids become visible in order and the replicator
 * can never step over a change that commits late.
 */
export async function logChange(tx: Queryable, entity: CatalogueEntity, entityId: string, version: number): Promise<void> {
  await tx.query(`SELECT pg_advisory_xact_lock($1)`, [CHANGE_LOG_LOCK]);
  await tx.query(`INSERT INTO catalogue_change (entity, entity_id, version) VALUES ($1, $2, $3)`, [entity, entityId, version]);
}

/** Raises the version of a changed course and logs the change. */
export async function logCourseUpdate(tx: Queryable, courseId: string): Promise<void> {
  const res = await tx.query(
    `UPDATE course SET version = version + 1, updated_at = now() WHERE course_id = $1 RETURNING version`,
    [courseId],
  );
  await logChange(tx, 'course', courseId, res.rows[0].version);
}

/** Changes after `position`, oldest first. */
export async function listChangesAfter(source: Queryable, position: string, limit: number): Promise<CatalogueChange[]> {
  const res = await source.query(
    `SELECT change_id, entity, entity_id FROM catalogue_change WHERE change_id > $1 ORDER BY change_id LIMIT $2`,
    [position, limit],
  );
  return res.rows.map((r) => ({ changeId: r.change_id, entity: r.entity, entityId: r.entity_id }));
}

// ---------------------------------------------------------------- position --

/** Last change of `source` already copied into this region ('0' = none). BIGINT, so kept as text. */
export async function readPosition(target: Queryable, source: RegionCode): Promise<string> {
  const res = await target.query(`SELECT last_change_id FROM replication_position WHERE source_region = $1`, [source]);
  return res.rows[0]?.last_change_id ?? '0';
}

/** Same, but locks the row so two replicators cannot copy the same change at once. */
export async function lockPosition(tx: Queryable, source: RegionCode): Promise<string> {
  await tx.query(`INSERT INTO replication_position (source_region) VALUES ($1) ON CONFLICT DO NOTHING`, [source]);
  const res = await tx.query(`SELECT last_change_id FROM replication_position WHERE source_region = $1 FOR UPDATE`, [source]);
  return res.rows[0].last_change_id;
}

export async function savePosition(tx: Queryable, source: RegionCode, changeId: string): Promise<void> {
  await tx.query(
    `UPDATE replication_position SET last_change_id = $2, updated_at = now() WHERE source_region = $1`,
    [source, changeId],
  );
}

// ------------------------------------------------------------------ course --

/**
 * A course with its lessons, materials, assignments and class times as JSON text,
 * or null if it does not exist. One statement, so the parts always fit together.
 * Empty lists are left out (strip_nulls); insertRows then inserts nothing for them.
 */
export async function readCourse(source: Queryable, courseId: string): Promise<string | null> {
  const res = await source.query(
    `WITH ids AS (SELECT lesson_id FROM course_lesson WHERE course_id = $1)
     SELECT jsonb_strip_nulls(jsonb_build_object(
       'course', to_jsonb(c),
       'lesson', (SELECT jsonb_agg(to_jsonb(l)) FROM lesson l WHERE l.lesson_id IN (SELECT lesson_id FROM ids)),
       'course_lesson', (SELECT jsonb_agg(to_jsonb(cl)) FROM course_lesson cl WHERE cl.course_id = $1),
       'material', (SELECT jsonb_agg(to_jsonb(m)) FROM material m WHERE m.material_id IN
                     (SELECT material_id FROM lesson_material WHERE lesson_id IN (SELECT lesson_id FROM ids))),
       'lesson_material', (SELECT jsonb_agg(to_jsonb(lm)) FROM lesson_material lm WHERE lm.lesson_id IN (SELECT lesson_id FROM ids)),
       'assignment', (SELECT jsonb_agg(to_jsonb(a)) FROM assignment a WHERE a.assignment_id IN
                       (SELECT assignment_id FROM lesson_assignment WHERE lesson_id IN (SELECT lesson_id FROM ids))),
       'lesson_assignment', (SELECT jsonb_agg(to_jsonb(la)) FROM lesson_assignment la WHERE la.lesson_id IN (SELECT lesson_id FROM ids)),
       'course_timetable', (SELECT jsonb_agg(to_jsonb(t)) FROM course_timetable t WHERE t.course_id = $1)
     ))::text AS copy
     FROM course c WHERE c.course_id = $1`,
    [courseId],
  );
  return res.rows[0]?.copy ?? null;
}

/**
 * Writes a course copied with readCourse. Does nothing if this region already has the
 * same or a newer version, so applying a change twice is harmless.
 */
export async function writeCourse(tx: Queryable, copy: string): Promise<void> {
  const applied = await tx.query(
    `INSERT INTO course SELECT * FROM jsonb_populate_record(NULL::course, $1::jsonb -> 'course')
     ON CONFLICT (course_id) DO UPDATE SET
       title = EXCLUDED.title, description = EXCLUDED.description, teacher_id = EXCLUDED.teacher_id,
       teacher_name = EXCLUDED.teacher_name, publishing_region = EXCLUDED.publishing_region,
       version = EXCLUDED.version, updated_at = EXCLUDED.updated_at
     WHERE course.version < EXCLUDED.version
     RETURNING course_id`,
    [copy],
  );
  if (!applied.rowCount) return;

  await insertRows(tx, 'lesson', copy, `ON CONFLICT (lesson_id) DO UPDATE SET title = EXCLUDED.title, version = EXCLUDED.version`);
  await insertRows(tx, 'material', copy, `ON CONFLICT (material_id) DO UPDATE SET
    format = EXCLUDED.format, language = EXCLUDED.language, size_bytes = EXCLUDED.size_bytes, storage_url = EXCLUDED.storage_url`);
  await insertRows(tx, 'assignment', copy, `ON CONFLICT (assignment_id) DO UPDATE SET
    instructions = EXCLUDED.instructions, deadline = EXCLUDED.deadline, max_score = EXCLUDED.max_score,
    checking_mode = EXCLUDED.checking_mode, answer_key = EXCLUDED.answer_key, version = EXCLUDED.version`);

  // Links and class times have no content of their own: replace them. A lesson taken out of a
  // course only loses its link; the row stays, because students' progress may refer to it.
  const courseId = applied.rows[0].course_id;
  const lessonIds = `SELECT r.lesson_id FROM jsonb_populate_recordset(NULL::lesson, $1::jsonb -> 'lesson') r`;
  await tx.query(`DELETE FROM lesson_material WHERE lesson_id IN (${lessonIds})`, [copy]);
  await tx.query(`DELETE FROM lesson_assignment WHERE lesson_id IN (${lessonIds})`, [copy]);
  await tx.query(`DELETE FROM course_lesson WHERE course_id = $1`, [courseId]);
  await tx.query(`DELETE FROM course_timetable WHERE course_id = $1`, [courseId]);
  for (const table of ['course_lesson', 'lesson_material', 'lesson_assignment', 'course_timetable']) {
    await insertRows(tx, table, copy);
  }
}

// -------------------------------------------------------------- curriculum --

/** A curriculum with its list of courses as JSON text, or null if it does not exist. */
export async function readCurriculum(source: Queryable, curriculumId: string): Promise<string | null> {
  const res = await source.query(
    `SELECT jsonb_strip_nulls(jsonb_build_object(
       'curriculum', to_jsonb(c),
       'curriculum_course', (SELECT jsonb_agg(to_jsonb(cc)) FROM curriculum_course cc WHERE cc.curriculum_id = $1)
     ))::text AS copy
     FROM curriculum c WHERE c.curriculum_id = $1`,
    [curriculumId],
  );
  return res.rows[0]?.copy ?? null;
}

/** True if every course of the copied curriculum is already in this region. */
export async function hasCoursesOf(tx: Queryable, copy: string): Promise<boolean> {
  const res = await tx.query(
    `SELECT NOT EXISTS (
       SELECT 1 FROM jsonb_populate_recordset(NULL::curriculum_course, $1::jsonb -> 'curriculum_course') r
       WHERE NOT EXISTS (SELECT 1 FROM course c WHERE c.course_id = r.course_id)) AS complete`,
    [copy],
  );
  return res.rows[0].complete;
}

/** Writes a curriculum copied with readCurriculum, unless this region has the same or a newer version. */
export async function writeCurriculum(tx: Queryable, copy: string): Promise<void> {
  const applied = await tx.query(
    `INSERT INTO curriculum SELECT * FROM jsonb_populate_record(NULL::curriculum, $1::jsonb -> 'curriculum')
     ON CONFLICT (curriculum_id) DO UPDATE SET
       grade = EXCLUDED.grade, version = EXCLUDED.version,
       publishing_region = EXCLUDED.publishing_region, updated_at = EXCLUDED.updated_at
     WHERE curriculum.version < EXCLUDED.version
     RETURNING curriculum_id`,
    [copy],
  );
  if (!applied.rowCount) return;
  await tx.query(`DELETE FROM curriculum_course WHERE curriculum_id = $1`, [applied.rows[0].curriculum_id]);
  await insertRows(tx, 'curriculum_course', copy);
}

/** Inserts the rows stored under `table` in the copy. Table names come from this file only. */
async function insertRows(tx: Queryable, table: string, copy: string, onConflict = ''): Promise<void> {
  await tx.query(
    `INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb -> '${table}') ${onConflict}`,
    [copy],
  );
}

// ------------------------------------------------------------------- check --

const CATALOGUE_TABLES = [
  'curriculum', 'curriculum_course', 'course', 'course_lesson', 'course_timetable', 'lesson',
  'lesson_material', 'lesson_assignment', 'material', 'assignment',
];

/** Short checksum of the whole catalogue in one region: equal checksums = identical copies. */
export async function catalogueChecksum(db: Queryable): Promise<string> {
  const parts = CATALOGUE_TABLES.map(
    (t) => `(SELECT md5(COALESCE(string_agg(x, '|' ORDER BY x), '')) FROM (SELECT (to_jsonb(t) - 'updated_at')::text AS x FROM ${t} t) s)`,
  );
  const res = await db.query(`SELECT left(md5(${parts.join(' || ')}), 8) AS checksum`);
  return res.rows[0].checksum;
}
