/**
 * Data for the student and teacher pages (design section 3.2, Figure 2).
 *
 *   GET /api/student/page   profile, enrolments, progress per course, homework list
 *   GET /api/student/schedule?date=YYYY-MM-DD   the student's classes on that day (default: today)
 *   GET /api/teacher/page   profile, the teacher's courses, how much homework waits for a grade
 *
 * All need a logged-in user with the matching role (403 FORBIDDEN otherwise).
 */
import { Router } from 'express';
import { getStudentPage, getStudentSchedule, getTeacherPage } from '../../../tigress-db/src/index.js';
import { requireUser, toClientUser } from '../http.js';

export const pagesRouter = Router();

/**
 * Student page. Everything comes from the student's home region.
 * Output: `{ profile, enrolments, courses, homework }`. Errors: 401, 403, 503 DB_UNAVAILABLE.
 */
pagesRouter.get('/student/page', requireUser, async (_req, res) => {
  const data = await getStudentPage(res.locals.user);
  res.json({ ...data, profile: toClientUser(data.profile) });
});

/**
 * Student schedule for one day (design Figure 2, "Your schedule"). The day is counted
 * in the student's time zone. Output: `{ date, timezone, classes: [{ courseId, courseTitle,
 * teacherName, startsAt, endsAt, lessonId, lessonTitle, lessonPosition }] }`.
 * Errors: 400 VALIDATION (bad date), 401, 403, 503 DB_UNAVAILABLE.
 */
pagesRouter.get('/student/schedule', requireUser, async (req, res) => {
  const date = typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined;
  res.json(await getStudentSchedule(res.locals.user, date));
});

/**
 * Teacher page. The "to review" counts are summed over all regions; regions that
 * did not answer are listed in `unavailableRegions`.
 * Output: `{ profile, courses, toReview, unavailableRegions }`. Errors: 401, 403, 503 DB_UNAVAILABLE.
 */
pagesRouter.get('/teacher/page', requireUser, async (_req, res) => {
  const data = await getTeacherPage(res.locals.user);
  res.json({ ...data, profile: toClientUser(data.profile) });
});
