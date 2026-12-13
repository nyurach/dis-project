/**
 * Queries for the student page, run in ONE regional database: the student's home
 * region. The student's own records (enrolment, lesson_progress, submissions)
 * live there, and the catalogue tables in the joins are that region's full copy,
 * so none of these queries leaves the region.
 */
import type { Queryable } from '../db/pools.js';
import type { CourseProgress, HomeworkItem, ScheduleItem, StudentPage } from '../types.js';
import { toAssignment } from './catalogueRepository.js';

export async function hasLessonAccess(db: Queryable, userId: string, lessonId: string): Promise<boolean> {
  const res = await db.query(
    `SELECT 1 FROM enrolment e
     JOIN curriculum_course cc ON cc.curriculum_id = e.curriculum_id
     JOIN course_lesson cl ON cl.course_id = cc.course_id
     WHERE e.user_id = $1 AND e.status = 'active' AND cl.lesson_id = $2 LIMIT 1`,
    [userId, lessonId],
  );
  return res.rowCount === 1;
}

export async function listEnrolments(db: Queryable, userId: string): Promise<StudentPage['enrolments']> {
  const res = await db.query(
    `SELECT e.curriculum_id, c.grade, e.status, e.enrolled_at
     FROM enrolment e JOIN curriculum c ON c.curriculum_id = e.curriculum_id
     WHERE e.user_id = $1 ORDER BY c.grade`,
    [userId],
  );
  return res.rows.map((r) => ({ curriculumId: r.curriculum_id, grade: r.grade, status: r.status, enrolledAt: r.enrolled_at }));
}

export async function courseProgress(db: Queryable, userId: string): Promise<CourseProgress[]> {
  const res = await db.query(
    `WITH my_courses AS (
       SELECT DISTINCT cc.course_id FROM enrolment e
       JOIN curriculum_course cc ON cc.curriculum_id = e.curriculum_id
       WHERE e.user_id = $1 AND e.status = 'active'
     ),
     my_assignments AS (
       SELECT cl.course_id, a.assignment_id, a.max_score
       FROM my_courses mc
       JOIN course_lesson cl ON cl.course_id = mc.course_id
       JOIN lesson_assignment la ON la.lesson_id = cl.lesson_id
       JOIN assignment a ON a.assignment_id = la.assignment_id
     ),
     my_submissions AS (
       SELECT ma.course_id, s.status, r.score, ma.max_score
       FROM my_assignments ma
       JOIN assignment_submission asub ON asub.assignment_id = ma.assignment_id AND asub.user_id = $1
       JOIN submission s ON s.submission_id = asub.submission_id AND s.user_id = $1
       LEFT JOIN submission_result r ON r.result_id = s.result_id
     )
     SELECT c.course_id, c.title, c.teacher_name,
       (SELECT COUNT(*) FROM course_lesson cl WHERE cl.course_id = c.course_id)::int AS total_lessons,
       (SELECT COUNT(*) FROM course_lesson cl
          JOIN lesson_progress lp ON lp.lesson_id = cl.lesson_id AND lp.user_id = $1
        WHERE cl.course_id = c.course_id)::int AS completed_lessons,
       (SELECT COUNT(*) FROM my_assignments ma WHERE ma.course_id = c.course_id)::int AS total_assignments,
       (SELECT COUNT(*) FROM my_submissions ms WHERE ms.course_id = c.course_id AND ms.status <> 'draft')::int AS submitted,
       (SELECT ROUND(AVG(ms.score / ms.max_score * 100), 1) FROM my_submissions ms
        WHERE ms.course_id = c.course_id AND ms.score IS NOT NULL) AS average_percent
     FROM my_courses mc JOIN course c ON c.course_id = mc.course_id
     ORDER BY c.title`,
    [userId],
  );
  return res.rows.map((r) => ({
    courseId: r.course_id,
    title: r.title,
    teacherName: r.teacher_name,
    totalLessons: r.total_lessons,
    completedLessons: r.completed_lessons,
    totalAssignments: r.total_assignments,
    submittedAssignments: r.submitted,
    averagePercent: r.average_percent === null ? null : Number(r.average_percent),
  }));
}

export async function listHomework(db: Queryable, userId: string): Promise<HomeworkItem[]> {
  const res = await db.query(
    `SELECT DISTINCT ON (a.deadline, c.title, cl.position, a.assignment_id)
       a.assignment_id, a.instructions, a.deadline, a.max_score, a.checking_mode,
       c.course_id, c.title AS course_title, l.lesson_id, l.title AS lesson_title,
       s.submission_id, s.status, s.submitted_at, r.score, r.feedback
     FROM enrolment e
     JOIN curriculum_course cc ON cc.curriculum_id = e.curriculum_id
     JOIN course c ON c.course_id = cc.course_id
     JOIN course_lesson cl ON cl.course_id = c.course_id
     JOIN lesson l ON l.lesson_id = cl.lesson_id
     JOIN lesson_assignment la ON la.lesson_id = l.lesson_id
     JOIN assignment a ON a.assignment_id = la.assignment_id
     LEFT JOIN assignment_submission asub ON asub.assignment_id = a.assignment_id AND asub.user_id = $1
     LEFT JOIN submission s ON s.submission_id = asub.submission_id AND s.user_id = $1
     LEFT JOIN submission_result r ON r.result_id = s.result_id
     WHERE e.user_id = $1 AND e.status = 'active'
     ORDER BY a.deadline NULLS LAST, c.title, cl.position, a.assignment_id`,
    [userId],
  );
  return res.rows.map((r) => ({
    ...toAssignment(r),
    courseId: r.course_id,
    courseTitle: r.course_title,
    lessonId: r.lesson_id,
    lessonTitle: r.lesson_title,
    submissionId: r.submission_id,
    status: r.status,
    submittedAt: r.submitted_at,
    score: r.score === null ? null : Number(r.score),
    feedback: r.feedback,
  }));
}

/**
 * The student's classes on one day (design Figure 2, "Your schedule").
 *
 * The day is `date` in the student's time zone. Classes come from the weekly
 * course_timetable of the courses the student is enrolled in: for every
 * timetable row the matching days are generated (in the course's own time zone,
 * one day extra on each side because the two time zones may differ), turned into
 * real points in time, and only those that start inside the student's day are kept.
 * Each class shows the student's next lesson in that course (first one not completed).
 */
export async function listSchedule(db: Queryable, userId: string, date: string, timezone: string): Promise<ScheduleItem[]> {
  const res = await db.query(
    `WITH day AS (
       SELECT ($2::date)::timestamp AT TIME ZONE $3 AS starts,
              ($2::date + 1)::timestamp AT TIME ZONE $3 AS ends
     ),
     my_courses AS (
       SELECT DISTINCT cc.course_id FROM enrolment e
       JOIN curriculum_course cc ON cc.curriculum_id = e.curriculum_id
       WHERE e.user_id = $1 AND e.status = 'active'
     ),
     classes AS (
       SELECT t.course_id, t.duration_minutes,
              (d.local_day::date + t.start_time) AT TIME ZONE t.timezone AS starts_at
       FROM course_timetable t
       JOIN my_courses mc ON mc.course_id = t.course_id
       CROSS JOIN day
       CROSS JOIN LATERAL generate_series(
         (day.starts AT TIME ZONE t.timezone)::date - 1,
         (day.ends AT TIME ZONE t.timezone)::date + 1,
         interval '1 day') AS d(local_day)
       WHERE EXTRACT(ISODOW FROM d.local_day) = t.weekday
     )
     SELECT c.course_id, c.title, c.teacher_name, cl.starts_at,
            cl.starts_at + make_interval(mins => cl.duration_minutes) AS ends_at,
            nl.lesson_id, nl.title AS lesson_title, nl.position
     FROM classes cl
     CROSS JOIN day
     JOIN course c ON c.course_id = cl.course_id
     LEFT JOIN LATERAL (
       SELECT l.lesson_id, l.title, x.position
       FROM course_lesson x JOIN lesson l ON l.lesson_id = x.lesson_id
       WHERE x.course_id = c.course_id
         AND NOT EXISTS (SELECT 1 FROM lesson_progress lp WHERE lp.user_id = $1 AND lp.lesson_id = x.lesson_id)
       ORDER BY x.position LIMIT 1
     ) nl ON true
     WHERE cl.starts_at >= day.starts AND cl.starts_at < day.ends
     ORDER BY cl.starts_at, c.title`,
    [userId, date, timezone],
  );
  return res.rows.map((r) => ({
    courseId: r.course_id,
    courseTitle: r.title,
    teacherName: r.teacher_name,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    lessonId: r.lesson_id,
    lessonTitle: r.lesson_title,
    lessonPosition: r.position,
  }));
}
