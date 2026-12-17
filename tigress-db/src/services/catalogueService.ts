/**
 * Published course content of a teacher: list the lessons of a course and rename one.
 * Other course editing is not part of the prototype.
 */
import { AppError } from '../errors.js';
import { logCourseUpdate } from '../repositories/replicationRepository.js';
import type { CourseLesson, PublicUser } from '../types.js';
import { requireRole, requireUuid } from './access.js';
import { inRegionTransaction, readRegion } from './regionDb.js';

/**
 * Lessons of one of the teacher's courses, in course order (read from the home region).
 * @throws AppError FORBIDDEN | VALIDATION | NOT_FOUND | DB_UNAVAILABLE
 */
export async function listCourseLessons(actor: PublicUser, courseId: string): Promise<CourseLesson[]> {
  requireRole(actor, ['teacher'], 'see the lessons of a course');
  requireUuid(courseId, 'course');
  return readRegion(actor.homeRegion, async (db) => {
    const course = (await db.query(`SELECT teacher_id FROM course WHERE course_id = $1`, [courseId])).rows[0];
    if (!course) throw new AppError('NOT_FOUND', 'Course not found');
    if (course.teacher_id !== actor.userId) throw new AppError('FORBIDDEN', 'This is not one of your courses');
    const res = await db.query(
      `SELECT l.lesson_id, cl.position, l.title FROM course_lesson cl JOIN lesson l ON l.lesson_id = cl.lesson_id
       WHERE cl.course_id = $1 ORDER BY cl.position`,
      [courseId],
    );
    return res.rows.map((r) => ({ lessonId: r.lesson_id, position: r.position, title: r.title }));
  });
}

/**
 * Renames a lesson in its publishing region (= the home region of the course's teacher).
 * Other regions keep the old title until the replicator has copied the change.
 * @returns the title as saved
 * @throws AppError FORBIDDEN | VALIDATION | NOT_FOUND | DB_UNAVAILABLE
 */
export async function renameLesson(actor: PublicUser, lessonId: string, title: string): Promise<string> {
  requireRole(actor, ['teacher'], 'edit lessons');
  requireUuid(lessonId, 'lesson');
  const newTitle = title.trim();
  if (!newTitle || newTitle.length > 200) throw new AppError('VALIDATION', 'Lesson title must have 1 to 200 characters');

  await inRegionTransaction(actor.homeRegion, async (tx) => {
    // Locks the course: two edits at once get two different versions.
    const res = await tx.query(
      `SELECT c.course_id, c.teacher_id, c.publishing_region
       FROM course c JOIN course_lesson cl ON cl.course_id = c.course_id
       WHERE cl.lesson_id = $1 FOR UPDATE OF c`,
      [lessonId],
    );
    const course = res.rows[0];
    if (!course) throw new AppError('NOT_FOUND', 'Lesson not found');
    if (course.teacher_id !== actor.userId || course.publishing_region !== actor.homeRegion) {
      throw new AppError('FORBIDDEN', 'This lesson is not in one of your courses');
    }
    const changed = await tx.query(
      `UPDATE lesson SET title = $2, version = version + 1 WHERE lesson_id = $1 AND title <> $2`,
      [lessonId, newTitle],
    );
    if (changed.rowCount) await logCourseUpdate(tx, course.course_id); // same title: nothing to replicate
  });
  return newTitle;
}
