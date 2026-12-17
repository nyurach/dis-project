/**
 * Homework scenario: students submit (Figure 5), teachers review (Figure 6).
 *
 * Where the data lives:
 *   - a submission is stored in the STUDENT's home region (personal data);
 *   - the assignment it answers is catalogue data; every region has a full copy.
 *
 * Student operations therefore touch only the student's region.
 * A teacher, however, has students in many regions, so the review list is a
 * SCATTER-GATHER query: it asks every regional DB in parallel and merges the
 * results. If a region is down, the teacher still sees the others and is told
 * which region is missing. Grading writes into the student's region (the list
 * item carries its `region`).
 *
 * Concurrency (design section 8): the submission row is locked FOR UPDATE while
 * it is changed, so a double click / offline re-sync cannot create two
 * submissions and a grade cannot interleave with a resubmission.
 */
import type { RegionCode } from '../config.js';
import { allRegionCodes, regionPool } from '../db/pools.js';
import { AppError } from '../errors.js';
import { findAssignmentContext, type AssignmentContext } from '../repositories/catalogueRepository.js';
import { hasLessonAccess } from '../repositories/studentRepository.js';
import * as subs from '../repositories/submissionRepository.js';
import type { Queryable } from '../db/pools.js';
import type { HomeworkDetails, MultiRegionResult, PublicUser, ReviewFilter, SubmissionView } from '../types.js';
import { requireRegion, requireRole, requireUuid } from './access.js';
import { inRegionTransaction, readRegion } from './regionDb.js';

const MAX_ANSWER_LENGTH = 20_000;

// ----------------------------------------------------------------- student --

/**
 * One homework task for the student: the assignment plus their own submission
 * (null = nothing written yet). Reads the student's home region only.
 * @throws AppError FORBIDDEN | VALIDATION | NOT_FOUND | NOT_ENROLLED | DB_UNAVAILABLE
 */
export async function getHomework(actor: PublicUser, assignmentId: string): Promise<HomeworkDetails> {
  requireRole(actor, ['student'], 'open homework');
  requireUuid(assignmentId, 'assignment');
  return readRegion(actor.homeRegion, async (db) => {
    const ctx = await loadAccessibleAssignment(db, actor, assignmentId);
    return {
      assignment: ctx.assignment,
      lessonTitle: ctx.lessonTitle,
      courseTitle: ctx.courseTitle,
      teacherName: ctx.teacherName,
      submission: await subs.findOwnSubmissionView(db, actor.homeRegion, actor.userId, assignmentId),
    };
  });
}

/**
 * Submits homework (Figure 5). A draft becomes 'submitted'; a submitted but not
 * yet graded answer may be replaced. The submission then waits for the teacher.
 *
 * @returns the stored submission
 * @throws AppError FORBIDDEN | VALIDATION | NOT_FOUND | NOT_ENROLLED | DEADLINE_PASSED |
 *         CONFLICT (already graded) | DB_UNAVAILABLE
 */
export async function submitHomework(actor: PublicUser, assignmentId: string, answer: string): Promise<SubmissionView> {
  requireRole(actor, ['student'], 'submit homework');
  validateAnswer(assignmentId, answer);
  const region = actor.homeRegion;

  await inRegionTransaction(region, async (tx) => {
    const ctx = await loadAccessibleAssignment(tx, actor, assignmentId);
    const { deadline } = ctx.assignment;
    if (deadline && new Date(deadline).getTime() < Date.now()) {
      throw new AppError('DEADLINE_PASSED', `The deadline was ${deadline}`);
    }

    const existing = await subs.lockOwnSubmission(tx, actor.userId, assignmentId);
    if (existing?.status === 'reviewed') throw new AppError('CONFLICT', 'This homework has already been graded');
    if (existing) {
      await subs.updateSubmission(tx, existing, answer, 'submitted');
    } else {
      await subs.insertSubmission(tx, { userId: actor.userId, assignmentId, answer, status: 'submitted' });
    }
  });
  return (await getMySubmission(actor, assignmentId))!;
}

/**
 * The student's own submission and result for an assignment (Figure 5), or null.
 * @throws AppError FORBIDDEN | VALIDATION | DB_UNAVAILABLE
 */
export async function getMySubmission(actor: PublicUser, assignmentId: string): Promise<SubmissionView | null> {
  requireRole(actor, ['student'], 'view own homework');
  requireUuid(assignmentId, 'assignment');
  return readRegion(actor.homeRegion, (db) => subs.findOwnSubmissionView(db, actor.homeRegion, actor.userId, assignmentId));
}

// ----------------------------------------------------------------- teacher --

/**
 * Teacher review list (Figure 6): submissions to the teacher's courses from
 * students in ALL regions, newest first. Regions are queried in parallel; an
 * unreachable region is reported in `unavailableRegions` instead of failing.
 *
 * @param options.filter 'to_review' (default) | 'reviewed' | 'all'
 * @param options.search text matched against student name / course title
 * @param options.limit  max items per region (default 200)
 */
export async function listSubmissionsForReview(
  actor: PublicUser,
  options: { filter?: ReviewFilter; search?: string; limit?: number } = {},
): Promise<MultiRegionResult<SubmissionView>> {
  requireRole(actor, ['teacher'], 'review homework');
  const filter = options.filter ?? 'to_review';
  if (!['to_review', 'reviewed', 'all'].includes(filter)) throw new AppError('VALIDATION', 'Unknown filter');
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 1000);

  const regions = allRegionCodes();
  const settled = await Promise.allSettled(
    regions.map((region) => subs.listForTeacher(regionPool(region), region, actor.userId, filter, options.search, limit)),
  );

  const items: SubmissionView[] = [];
  const unavailableRegions: RegionCode[] = [];
  settled.forEach((res, i) => {
    if (res.status === 'fulfilled') items.push(...res.value);
    else unavailableRegions.push(regions[i]);
  });
  items.sort((a, b) => (b.submittedAt?.getTime() ?? 0) - (a.submittedAt?.getTime() ?? 0));
  return { items, unavailableRegions };
}

/**
 * One submission for grading, with the student's earlier graded work in this
 * teacher's courses ("previous feedback").
 *
 * @param region the submission's region (from the review list item)
 * @throws AppError FORBIDDEN | VALIDATION | NOT_FOUND | DB_UNAVAILABLE
 */
export async function getSubmissionForReview(
  actor: PublicUser,
  region: string,
  submissionId: string,
): Promise<{ submission: SubmissionView; previous: SubmissionView[] }> {
  requireRole(actor, ['teacher'], 'review homework');
  const r = requireRegion(region);
  requireUuid(submissionId, 'submission');
  return readRegion(r, async (db) => {
    const submission = await subs.findSubmissionView(db, r, submissionId);
    if (!submission || submission.status === 'draft') throw new AppError('NOT_FOUND', 'Submission not found');
    const ctx = await findAssignmentContext(db, submission.assignmentId);
    if (ctx?.teacherId !== actor.userId) throw new AppError('FORBIDDEN', 'This submission is not for one of your courses');
    const previous = await subs.listStudentHistoryForTeacher(db, r, actor.userId, submission.studentId, submissionId);
    return { submission, previous };
  });
}

/**
 * Grades a submission (or changes an earlier grade) and marks it reviewed.
 * The write goes to the student's home region given by `region`.
 *
 * @param grade.answerVersion `updatedAt` of the submission the teacher was reading. If the
 *        student has replaced the answer since then, nothing is saved (CONFLICT), so a
 *        grade never lands on an answer the teacher has not seen.
 * @returns the graded submission
 * @throws AppError FORBIDDEN | VALIDATION | NOT_FOUND | CONFLICT (draft or changed answer) | DB_UNAVAILABLE
 */
export async function gradeSubmission(
  actor: PublicUser,
  region: string,
  submissionId: string,
  grade: { score: number; feedback?: string; answerVersion?: string },
): Promise<SubmissionView> {
  requireRole(actor, ['teacher'], 'grade homework');
  const r = requireRegion(region);
  requireUuid(submissionId, 'submission');
  if (typeof grade?.score !== 'number' || !Number.isFinite(grade.score) || grade.score < 0) {
    throw new AppError('VALIDATION', 'Score must be a number >= 0');
  }

  await inRegionTransaction(r, async (tx) => {
    const ref = await subs.lockSubmissionById(tx, submissionId);
    if (!ref) throw new AppError('NOT_FOUND', 'Submission not found');
    const ctx = await findAssignmentContext(tx, ref.assignmentId);
    if (!ctx || ctx.teacherId !== actor.userId) {
      throw new AppError('FORBIDDEN', 'This submission is not for one of your courses');
    }
    if (ref.status === 'draft') throw new AppError('CONFLICT', 'A draft cannot be graded');
    if (grade.answerVersion !== undefined && new Date(grade.answerVersion).getTime() !== ref.updatedAt.getTime()) {
      throw new AppError('CONFLICT', 'This submission has changed since you opened it. Please read the new version first');
    }
    if (grade.score > ctx.assignment.maxScore) {
      throw new AppError('VALIDATION', `Score cannot be higher than ${ctx.assignment.maxScore}`);
    }
    await subs.saveResult(tx, ref, { score: grade.score, feedback: grade.feedback?.trim() || null, teacherId: actor.userId });
  });
  return readRegion(r, async (db) => (await subs.findSubmissionView(db, r, submissionId))!);
}

// ----------------------------------------------------------------- helpers --

/** Loads the assignment from the region's catalogue copy and checks the student is enrolled. */
async function loadAccessibleAssignment(tx: Queryable, actor: PublicUser, assignmentId: string): Promise<AssignmentContext> {
  const ctx = await findAssignmentContext(tx, assignmentId);
  if (!ctx) throw new AppError('NOT_FOUND', 'Assignment not found');
  if (!(await hasLessonAccess(tx, actor.userId, ctx.lessonId))) {
    throw new AppError('NOT_ENROLLED', 'You are not enrolled in a course with this assignment');
  }
  return ctx;
}

function validateAnswer(assignmentId: string, answer: string): void {
  requireUuid(assignmentId, 'assignment');
  if (typeof answer !== 'string') throw new AppError('VALIDATION', 'Answer must be text');
  if (!answer.trim()) throw new AppError('VALIDATION', 'Answer cannot be empty');
  if (answer.length > MAX_ANSWER_LENGTH) throw new AppError('VALIDATION', `Answer is longer than ${MAX_ANSWER_LENGTH} characters`);
}
