/**
 * Homework: the student submits (design Figure 5), the teacher checks (Figure 6).
 *
 *   GET  /api/student/homework/:assignmentId       the task and the student's own submission
 *   POST /api/student/homework/:assignmentId       hand in an answer (or replace one not graded yet)
 *   GET  /api/teacher/reviews?filter=&search=      submissions from students of all regions
 *   GET  /api/teacher/reviews/:region/:id          one submission + earlier feedback to this student
 *   POST /api/teacher/reviews/:region/:id/grade    save the grade, mark as reviewed
 *
 * `region` says which regional database stores the submission (the student's home
 * region); it comes with every item of the review list. Roles and input are checked
 * by the tigress-db services; their AppErrors become `{ code, message }` responses.
 */
import { Router } from 'express';
import {
  AppError, getHomework, getSubmissionForReview, gradeSubmission, listSubmissionsForReview, submitHomework,
  type ReviewFilter,
} from '../../../tigress-db/src/index.js';
import { requireUser } from '../http.js';

export const homeworkRouter = Router();

/** Most submissions returned per region in the review list. */
const REVIEW_LIMIT = 1000;

// ----------------------------------------------------------------- student --

/**
 * Output: `{ assignment, lessonTitle, courseTitle, teacherName, submission }`
 * (`submission` is null when nothing was written yet).
 * Errors: 400 VALIDATION, 401, 403 FORBIDDEN / NOT_ENROLLED, 404 NOT_FOUND, 503.
 */
homeworkRouter.get('/student/homework/:assignmentId', requireUser, async (req, res) => {
  res.json(await getHomework(res.locals.user, String(req.params.assignmentId)));
});

/**
 * Input: `{ answer }`. Output: the stored submission (status 'submitted').
 * Errors: as above, plus 409 DEADLINE_PASSED / CONFLICT (already graded).
 */
homeworkRouter.post('/student/homework/:assignmentId', requireUser, async (req, res) => {
  res.json(await submitHomework(res.locals.user, String(req.params.assignmentId), req.body?.answer));
});

// ----------------------------------------------------------------- teacher --

/**
 * Query: filter = to_review (default) | reviewed | all; search = student name or course.
 * Output: `{ items, unavailableRegions }`. Errors: 400 VALIDATION, 401, 403.
 */
homeworkRouter.get('/teacher/reviews', requireUser, async (req, res) => {
  const { filter, search } = req.query;
  res.json(await listSubmissionsForReview(res.locals.user, {
    filter: filter as ReviewFilter | undefined, // the service rejects unknown values
    search: typeof search === 'string' ? search : undefined,
    limit: REVIEW_LIMIT,
  }));
});

/** Output: `{ submission, previous }`. Errors: 400, 401, 403 (not the teacher's course), 404, 503. */
homeworkRouter.get('/teacher/reviews/:region/:id', requireUser, async (req, res) => {
  res.json(await getSubmissionForReview(res.locals.user, String(req.params.region), String(req.params.id)));
});

/**
 * Input: `{ score, feedback?, answerVersion? }`; answerVersion is the `updatedAt` of the
 * submission the teacher has on screen. Output: the graded submission.
 * Errors: 400, 401, 403, 404, 409 CONFLICT (the student changed the answer meanwhile), 503.
 */
homeworkRouter.post('/teacher/reviews/:region/:id/grade', requireUser, async (req, res) => {
  const { score, feedback, answerVersion } = req.body ?? {};
  if (feedback !== undefined && typeof feedback !== 'string') throw new AppError('VALIDATION', 'Feedback must be text');
  if (answerVersion !== undefined && typeof answerVersion !== 'string') throw new AppError('VALIDATION', 'Invalid answerVersion');
  res.json(await gradeSubmission(
    res.locals.user, String(req.params.region), String(req.params.id), { score, feedback, answerVersion },
  ));
});
