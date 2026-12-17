/**
 * The teacher's published courses: see the lessons, rename one.
 *
 *   GET  /api/teacher/courses/:courseId/lessons    lessons of one of the teacher's courses
 *   POST /api/teacher/lessons/:lessonId            change the lesson's title
 *
 * A new title is saved in the region where the course was published. The replicator
 * (see server.ts) copies it to the other regions a few seconds later.
 */
import { Router } from 'express';
import { AppError, listCourseLessons, renameLesson } from '../../../tigress-db/src/index.js';
import { requireUser } from '../http.js';

export const coursesRouter = Router();

/** Output: `{ lessons: [{ lessonId, position, title }] }`. Errors: 400, 401, 403 (not the teacher's course), 404, 503. */
coursesRouter.get('/teacher/courses/:courseId/lessons', requireUser, async (req, res) => {
  res.json({ lessons: await listCourseLessons(res.locals.user, String(req.params.courseId)) });
});

/** Input: `{ title }`. Output: `{ lessonId, title }` as saved. Errors: 400, 401, 403, 404, 503. */
coursesRouter.post('/teacher/lessons/:lessonId', requireUser, async (req, res) => {
  const title = req.body?.title;
  if (typeof title !== 'string') throw new AppError('VALIDATION', 'Lesson title must be text');
  const lessonId = String(req.params.lessonId);
  res.json({ lessonId, title: await renameLesson(res.locals.user, lessonId, title) });
});
