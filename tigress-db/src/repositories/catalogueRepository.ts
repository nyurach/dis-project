import type { Queryable } from '../db/pools.js';
import type { Assignment, TeacherCourse } from '../types.js';

export function toAssignment(a: Record<string, any>): Assignment {
  return {
    assignmentId: a.assignment_id,
    instructions: a.instructions,
    deadline: a.deadline ? new Date(a.deadline).toISOString() : null,
    maxScore: Number(a.max_score),
    checkingMode: a.checking_mode,
  };
}

export interface AssignmentContext {
  assignment: Assignment;
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  teacherId: string;
  teacherName: string;
}

export async function findAssignmentContext(db: Queryable, assignmentId: string): Promise<AssignmentContext | null> {
  const res = await db.query(
    `SELECT a.*, l.lesson_id, l.title AS lesson_title, c.course_id, c.title AS course_title, c.teacher_id, c.teacher_name
     FROM assignment a
     JOIN lesson_assignment la ON la.assignment_id = a.assignment_id
     JOIN lesson l ON l.lesson_id = la.lesson_id
     JOIN course_lesson cl ON cl.lesson_id = l.lesson_id
     JOIN course c ON c.course_id = cl.course_id
     WHERE a.assignment_id = $1
     LIMIT 1`,
    [assignmentId],
  );
  const r = res.rows[0];
  return r
    ? {
        assignment: toAssignment(r), lessonId: r.lesson_id, lessonTitle: r.lesson_title,
        courseId: r.course_id, courseTitle: r.course_title, teacherId: r.teacher_id,
        teacherName: r.teacher_name,
      }
    : null;
}

export async function listCoursesByTeacher(db: Queryable, teacherId: string): Promise<Omit<TeacherCourse, 'toReview'>[]> {
  const res = await db.query(
    `SELECT c.course_id, c.title, c.description,
       (SELECT COUNT(*) FROM course_lesson cl WHERE cl.course_id = c.course_id)::int AS lessons,
       (SELECT COUNT(*) FROM course_lesson cl JOIN lesson_assignment la ON la.lesson_id = cl.lesson_id
        WHERE cl.course_id = c.course_id)::int AS assignments
     FROM course c WHERE c.teacher_id = $1 ORDER BY c.title`,
    [teacherId],
  );
  return res.rows.map((r) => ({
    courseId: r.course_id, title: r.title, description: r.description,
    lessonCount: r.lessons, assignmentCount: r.assignments,
  }));
}
