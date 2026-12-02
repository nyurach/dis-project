/**
 * Teacher page: profile, the teacher's courses and how many submissions are
 * waiting for a grade.
 *
 * Profile and courses come from the teacher's HOME region (every region has a
 * full copy of the catalogue). The students, however, live in all regions, so
 * the "to review" counts are a SCATTER-GATHER query: every regional database is
 * asked in parallel and the counts are added up. An unreachable region is listed
 * in `unavailableRegions` instead of failing the page.
 */
import type { RegionCode } from '../config.js';
import { allRegionCodes, regionPool } from '../db/pools.js';
import { AppError } from '../errors.js';
import { listCoursesByTeacher } from '../repositories/catalogueRepository.js';
import { countToReviewByCourse } from '../repositories/submissionRepository.js';
import { findUserById } from '../repositories/userRepository.js';
import type { PublicUser, TeacherPage } from '../types.js';
import { requireRole } from './access.js';
import { readRegion } from './regionDb.js';

/**
 * Data for the teacher page.
 * @throws AppError FORBIDDEN (not a teacher) | NOT_FOUND | DB_UNAVAILABLE (home region down)
 */
export async function getTeacherPage(actor: PublicUser): Promise<TeacherPage> {
  requireRole(actor, ['teacher'], 'open the teacher page');
  const { profile, courses } = await readRegion(actor.homeRegion, async (db) => {
    const profile = await findUserById(db, actor.userId);
    if (!profile) throw new AppError('NOT_FOUND', 'User not found');
    return { profile, courses: await listCoursesByTeacher(db, actor.userId) };
  });

  const regions = allRegionCodes();
  const settled = await Promise.allSettled(regions.map((r) => countToReviewByCourse(regionPool(r), actor.userId)));
  const toReview = new Map<string, number>();
  const unavailableRegions: RegionCode[] = [];
  settled.forEach((res, i) => {
    if (res.status === 'rejected') {
      unavailableRegions.push(regions[i]);
      return;
    }
    for (const [courseId, n] of res.value) toReview.set(courseId, (toReview.get(courseId) ?? 0) + n);
  });

  const withCounts = courses.map((c) => ({ ...c, toReview: toReview.get(c.courseId) ?? 0 }));
  return {
    profile,
    courses: withCounts,
    toReview: withCounts.reduce((n, c) => n + c.toReview, 0),
    unavailableRegions,
  };
}
