import { randomUUID } from 'node:crypto';
import {
  regionPool, withTransaction, type CheckingMode, type PublicUser, type RegionCode,
} from '../src/index.js';
import { logChange, logCourseUpdate } from '../src/repositories/replicationRepository.js';

export interface MaterialSpec { format: 'pdf' | 'mp3' | 'mp4' | 'text'; language: string; sizeBytes: number; storageUrl: string }
export interface AssignmentSpec {
  instructions: string;
  maxScore: number;
  checkingMode: CheckingMode;
  deadline?: Date | string | null;
  answerKey?: string[];
}
export interface LessonSpec { title: string; materials?: MaterialSpec[]; assignments?: AssignmentSpec[] }
export interface CourseSpec { title: string; description?: string; lessons: LessonSpec[] }

export interface CreatedCourse {
  courseId: string;
  title: string;
  teacherId: string;
  publishingRegion: RegionCode;
  lessons: { lessonId: string; title: string; assignments: { assignmentId: string; instructions: string; checkingMode: CheckingMode; maxScore: number }[] }[];
}

// Catalogue rows are written into the PUBLISHING region only, together with an entry in its
// change log. The other regions get them from replicateCatalogue(), like any later change.

/** Publishes a course in the home region of its teacher. */
export async function insertCourse(teacher: PublicUser, spec: CourseSpec): Promise<CreatedCourse> {
  const course: CreatedCourse = {
    courseId: randomUUID(),
    title: spec.title,
    teacherId: teacher.userId,
    publishingRegion: teacher.homeRegion,
    lessons: spec.lessons.map((l) => ({
      lessonId: randomUUID(),
      title: l.title,
      assignments: (l.assignments ?? []).map((a) => ({
        assignmentId: randomUUID(), instructions: a.instructions, checkingMode: a.checkingMode, maxScore: a.maxScore,
      })),
    })),
  };
  const materialIds = spec.lessons.map((l) => (l.materials ?? []).map(() => randomUUID()));

  await withTransaction(regionPool(teacher.homeRegion), async (tx) => {
    await tx.query(
      `INSERT INTO course (course_id, title, description, teacher_id, teacher_name, publishing_region)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [course.courseId, spec.title, spec.description ?? null, teacher.userId, `${teacher.name} ${teacher.surname}`, teacher.homeRegion],
    );
    for (const [n, l] of spec.lessons.entries()) {
      const { lessonId, assignments } = course.lessons[n];
      await tx.query(`INSERT INTO lesson (lesson_id, title) VALUES ($1, $2)`, [lessonId, l.title]);
      await tx.query(`INSERT INTO course_lesson (course_id, lesson_id, position) VALUES ($1, $2, $3)`, [course.courseId, lessonId, n + 1]);
      for (const [k, m] of (l.materials ?? []).entries()) {
        await tx.query(
          `INSERT INTO material (material_id, format, language, size_bytes, storage_url) VALUES ($1, $2, $3, $4, $5)`,
          [materialIds[n][k], m.format, m.language, m.sizeBytes, m.storageUrl],
        );
        await tx.query(`INSERT INTO lesson_material (lesson_id, material_id) VALUES ($1, $2)`, [lessonId, materialIds[n][k]]);
      }
      for (const [k, a] of (l.assignments ?? []).entries()) {
        await tx.query(
          `INSERT INTO assignment (assignment_id, instructions, deadline, max_score, checking_mode, answer_key)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [assignments[k].assignmentId, a.instructions, a.deadline ?? null, a.maxScore, a.checkingMode, a.answerKey ?? null],
        );
        await tx.query(`INSERT INTO lesson_assignment (lesson_id, assignment_id) VALUES ($1, $2)`, [lessonId, assignments[k].assignmentId]);
      }
    }
    await logChange(tx, 'course', course.courseId, 1);
  });
  return course;
}

/** Publishes a curriculum. Its courses must already have been copied to `publishingRegion`. */
export async function insertCurriculum(grade: number, courseIds: string[], publishingRegion: RegionCode): Promise<string> {
  const curriculumId = randomUUID();
  await withTransaction(regionPool(publishingRegion), async (tx) => {
    await tx.query(`INSERT INTO curriculum (curriculum_id, grade, publishing_region) VALUES ($1, $2, $3)`, [curriculumId, grade, publishingRegion]);
    await tx.query(
      `INSERT INTO curriculum_course (curriculum_id, course_id) SELECT $1, unnest($2::uuid[])`,
      [curriculumId, courseIds],
    );
    await logChange(tx, 'curriculum', curriculumId, 1);
  });
  return curriculumId;
}

export async function enrolStudent(student: PublicUser, curriculumId: string): Promise<void> {
  await regionPool(student.homeRegion).query(
    `INSERT INTO enrolment (curriculum_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [curriculumId, student.userId],
  );
}

export async function completeLessons(student: PublicUser, lessonIds: string[]): Promise<void> {
  if (!lessonIds.length) return;
  await regionPool(student.homeRegion).query(
    `INSERT INTO lesson_progress (user_id, lesson_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
    [student.userId, lessonIds],
  );
}

/** One weekly class of a course: ISO weekday (1 = Monday), local start time 'HH:MM'. */
export interface TimetableSlot { weekday: number; startTime: string; durationMinutes: number }

/** Adds the weekly class times to a course in its publishing region (a new version of the course). */
export async function insertTimetable(course: CreatedCourse, timezone: string, slots: TimetableSlot[]): Promise<void> {
  if (!slots.length) return;
  await withTransaction(regionPool(course.publishingRegion), async (tx) => {
    for (const s of slots) {
      await tx.query(
        `INSERT INTO course_timetable (course_id, weekday, start_time, duration_minutes, timezone) VALUES ($1, $2, $3, $4, $5)`,
        [course.courseId, s.weekday, s.startTime, s.durationMinutes, timezone],
      );
    }
    await logCourseUpdate(tx, course.courseId);
  });
}
