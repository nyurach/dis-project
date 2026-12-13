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
import type { PublicUser, StudentPage, StudentSchedule } from '../types.js';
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

/** Today's date ('YYYY-MM-DD') in the given time zone. */
function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** The user's time zone if it is a valid IANA name, otherwise UTC. */
function safeTimezone(timezone: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
    return timezone;
  } catch {
    return 'UTC';
  }
}

/**
 * The student's classes on one day (design Figure 2, "Your schedule"), read
 * from the home region. Days are counted in the student's own time zone.
 * @param date 'YYYY-MM-DD'; default: today
 * @throws AppError FORBIDDEN (not a student) | VALIDATION (bad date) | DB_UNAVAILABLE
 */
export async function getStudentSchedule(actor: PublicUser, date?: string): Promise<StudentSchedule> {
  requireRole(actor, ['student'], 'open the schedule');
  const timezone = safeTimezone(actor.timezone);
  const day = date ?? todayIn(timezone);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))
      || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) {
    throw new AppError('VALIDATION', 'The date must look like 2026-04-16');
  }
  const classes = await readRegion(actor.homeRegion, (db) => students.listSchedule(db, actor.userId, day, timezone));
  return { date: day, timezone, classes };
}
