/**
 * Queries on homework (submission, assignment_submission, submission_result)
 * in ONE regional database - the home region of the student who submitted.
 *
 * submission is hash-partitioned by user_id; queries filter on s.user_id
 * whenever it is known so PostgreSQL only scans one partition.
 */
import { randomUUID } from 'node:crypto';
import type { RegionCode } from '../config.js';
import type { Queryable } from '../db/pools.js';
import type { ReviewFilter, SubmissionStatus, SubmissionView } from '../types.js';

export interface SubmissionRef {
  submissionId: string;
  userId: string;
  status: SubmissionStatus;
  resultId: string | null;
}

export async function lockOwnSubmission(tx: Queryable, userId: string, assignmentId: string): Promise<SubmissionRef | null> {
  const res = await tx.query(
    `SELECT s.submission_id, s.user_id, s.status, s.result_id
     FROM assignment_submission asub
     JOIN submission s ON s.submission_id = asub.submission_id AND s.user_id = asub.user_id
     WHERE asub.assignment_id = $1 AND asub.user_id = $2 AND s.user_id = $2
     FOR UPDATE OF s`,
    [assignmentId, userId],
  );
  return res.rows[0] ? toRef(res.rows[0]) : null;
}

export async function lockSubmissionById(tx: Queryable, submissionId: string): Promise<(SubmissionRef & { assignmentId: string }) | null> {
  const res = await tx.query(
    `SELECT s.submission_id, s.user_id, s.status, s.result_id, asub.assignment_id
     FROM submission s
     JOIN assignment_submission asub ON asub.submission_id = s.submission_id AND asub.user_id = s.user_id
     WHERE s.submission_id = $1
     FOR UPDATE OF s`,
    [submissionId],
  );
  return res.rows[0] ? { ...toRef(res.rows[0]), assignmentId: res.rows[0].assignment_id } : null;
}

function toRef(r: Record<string, any>): SubmissionRef {
  return { submissionId: r.submission_id, userId: r.user_id, status: r.status, resultId: r.result_id };
}

export async function insertSubmission(
  tx: Queryable,
  s: { userId: string; assignmentId: string; answer: string; status: 'draft' | 'submitted' },
): Promise<string> {
  const submissionId = randomUUID();
  await tx.query(
    `INSERT INTO submission (submission_id, answer, submitted_at, status, user_id)
     VALUES ($1, $2, CASE WHEN $3 = 'submitted' THEN now() END, $3, $4)`,
    [submissionId, s.answer, s.status, s.userId],
  );
  await tx.query(
    `INSERT INTO assignment_submission (assignment_id, submission_id, user_id) VALUES ($1, $2, $3)`,
    [s.assignmentId, submissionId, s.userId],
  );
  return submissionId;
}

export async function updateSubmission(
  tx: Queryable,
  ref: { submissionId: string; userId: string },
  answer: string,
  status: 'draft' | 'submitted',
): Promise<void> {
  await tx.query(
    `UPDATE submission SET answer = $3, status = $4, updated_at = now(),
       submitted_at = CASE WHEN $4 = 'submitted' THEN now() ELSE submitted_at END
     WHERE submission_id = $1 AND user_id = $2`,
    [ref.submissionId, ref.userId, answer, status],
  );
}

export async function saveResult(
  tx: Queryable,
  ref: SubmissionRef,
  r: { score: number; feedback: string | null; teacherId: string },
): Promise<void> {
  let resultId = ref.resultId;
  if (resultId) {
    await tx.query(
      `UPDATE submission_result SET score = $2, feedback = $3, teacher_id = $4, date = now() WHERE result_id = $1`,
      [resultId, r.score, r.feedback, r.teacherId],
    );
  } else {
    resultId = randomUUID();
    await tx.query(
      `INSERT INTO submission_result (result_id, score, feedback, teacher_id) VALUES ($1, $2, $3, $4)`,
      [resultId, r.score, r.feedback, r.teacherId],
    );
  }
  await tx.query(
    `UPDATE submission SET status = 'reviewed', result_id = $3, updated_at = now() WHERE submission_id = $1 AND user_id = $2`,
    [ref.submissionId, ref.userId, resultId],
  );
}

const SELECT_VIEW = `
  SELECT s.submission_id, asub.assignment_id, a.instructions, a.checking_mode, a.max_score,
         l.lesson_id, l.title AS lesson_title, c.course_id, c.title AS course_title,
         u.user_id AS student_id, u.name || ' ' || u.surname AS student_name, u.country AS student_country,
         s.answer, s.status, s.submitted_at, s.updated_at,
         r.score, r.feedback, r.teacher_id AS graded_by, r.date AS graded_at
  FROM submission s
  JOIN assignment_submission asub ON asub.submission_id = s.submission_id AND asub.user_id = s.user_id
  JOIN assignment a ON a.assignment_id = asub.assignment_id
  JOIN lesson_assignment la ON la.assignment_id = a.assignment_id
  JOIN lesson l ON l.lesson_id = la.lesson_id
  JOIN course_lesson cl ON cl.lesson_id = l.lesson_id
  JOIN course c ON c.course_id = cl.course_id
  JOIN app_user u ON u.user_id = s.user_id
  LEFT JOIN submission_result r ON r.result_id = s.result_id`;

function toView(region: RegionCode, r: Record<string, any>): SubmissionView {
  const maxScore = Number(r.max_score);
  const score = r.score === null ? null : Number(r.score);
  return {
    submissionId: r.submission_id,
    region,
    assignmentId: r.assignment_id,
    instructions: r.instructions,
    checkingMode: r.checking_mode,
    maxScore,
    lessonId: r.lesson_id,
    lessonTitle: r.lesson_title,
    courseId: r.course_id,
    courseTitle: r.course_title,
    studentId: r.student_id,
    studentName: r.student_name,
    studentCountry: r.student_country.trim(),
    answer: r.answer,
    status: r.status,
    submittedAt: r.submitted_at,
    updatedAt: r.updated_at,
    score,
    percent: score === null ? null : Math.round((score / maxScore) * 1000) / 10,
    feedback: r.feedback,
    gradedByTeacherId: r.graded_by,
    gradedAt: r.graded_at,
  };
}

export async function findOwnSubmissionView(
  db: Queryable, region: RegionCode, userId: string, assignmentId: string,
): Promise<SubmissionView | null> {
  const res = await db.query(`${SELECT_VIEW} WHERE s.user_id = $1 AND asub.assignment_id = $2`, [userId, assignmentId]);
  return res.rows[0] ? toView(region, res.rows[0]) : null;
}

export async function listOwnSubmissions(
  db: Queryable, region: RegionCode, userId: string, limit: number,
): Promise<SubmissionView[]> {
  const res = await db.query(
    `SELECT * FROM (
      SELECT DISTINCT ON (own_submission.submission_id) own_submission.*
       FROM (${SELECT_VIEW}) AS own_submission
       WHERE own_submission.student_id = $1 AND own_submission.status <> 'draft'
       ORDER BY own_submission.submission_id, own_submission.course_id
     ) AS own_submissions
     ORDER BY submitted_at DESC
     LIMIT $2`,
    [userId, limit],
  );
  return res.rows.map((r) => toView(region, r));
}

export async function findSubmissionView(db: Queryable, region: RegionCode, submissionId: string): Promise<SubmissionView | null> {
  const res = await db.query(`${SELECT_VIEW} WHERE s.submission_id = $1`, [submissionId]);
  return res.rows[0] ? toView(region, res.rows[0]) : null;
}

export async function listForTeacher(
  db: Queryable,
  region: RegionCode,
  teacherId: string,
  filter: ReviewFilter,
  search: string | undefined,
  limit: number,
): Promise<SubmissionView[]> {
  const statusCond =
    filter === 'to_review' ? `s.status = 'submitted'` : filter === 'reviewed' ? `s.status = 'reviewed'` : `s.status <> 'draft'`;
  const res = await db.query(
    `${SELECT_VIEW}
     WHERE c.teacher_id = $1 AND ${statusCond}
       AND ($2::text IS NULL OR (u.name || ' ' || u.surname) ILIKE $2 OR c.title ILIKE $2)
     ORDER BY s.submitted_at DESC
     LIMIT $3`,
    [teacherId, search?.trim() ? `%${search.trim()}%` : null, limit],
  );
  return res.rows.map((r) => toView(region, r));
}

export async function listStudentHistoryForTeacher(
  db: Queryable, region: RegionCode, teacherId: string, studentId: string, excludeSubmissionId: string,
): Promise<SubmissionView[]> {
  const res = await db.query(
    `${SELECT_VIEW}
     WHERE s.user_id = $2 AND c.teacher_id = $1 AND s.status = 'reviewed' AND s.submission_id <> $3
     ORDER BY r.date DESC`,
    [teacherId, studentId, excludeSubmissionId],
  );
  return res.rows.map((r) => toView(region, r));
}

export async function countToReviewByCourse(db: Queryable, teacherId: string): Promise<Map<string, number>> {
  const res = await db.query<{ course_id: string; n: number }>(
    `SELECT c.course_id, COUNT(*)::int AS n
     FROM submission s
     JOIN assignment_submission asub ON asub.submission_id = s.submission_id AND asub.user_id = s.user_id
     JOIN lesson_assignment la ON la.assignment_id = asub.assignment_id
     JOIN course_lesson cl ON cl.lesson_id = la.lesson_id
     JOIN course c ON c.course_id = cl.course_id
     WHERE c.teacher_id = $1 AND s.status = 'submitted'
     GROUP BY c.course_id`,
    [teacherId],
  );
  return new Map(res.rows.map((r) => [r.course_id, r.n]));
}
