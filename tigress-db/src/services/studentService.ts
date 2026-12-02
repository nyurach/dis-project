/**
 * Student page (design Figure 2): profile, enrolled curricula, progress per
 * course and the list of homework with the student's own status and grades.
 *
 * Everything is read from the student's HOME region only: their personal records
 * live there and that region also holds a full copy of the catalogue, so the page
 * never needs another database.
 */
import { AppError } from '../errors.js';
import * as students from '../repositories/studentRepository.js';
import { findUserById } from '../repositories/userRepository.js';
import type { PublicUser, StudentPage } from '../types.js';
import { requireRole } from './access.js';
import { readRegion } from './regionDb.js';

/**
 * Data for the student page.
 * @throws AppError FORBIDDEN (not a student) | NOT_FOUND | DB_UNAVAILABLE
 */
export async function getStudentPage(actor: PublicUser): Promise<StudentPage> {
  requireRole(actor, ['student'], 'open the student page');
  return readRegion(actor.homeRegion, async (db) => {
    const profile = await findUserById(db, actor.userId);
    if (!profile) throw new AppError('NOT_FOUND', 'User not found');
    return {
      profile,
      enrolments: await students.listEnrolments(db, actor.userId),
      courses: await students.courseProgress(db, actor.userId),
      homework: await students.listHomework(db, actor.userId),
    };
  });
}
