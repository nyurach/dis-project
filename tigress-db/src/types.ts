/** Shared types used by the data-access layer */
import type { RegionCode } from './config.js';

export type RoleName = 'student' | 'teacher' | 'administrator' | 'it_staff';

/** Roles that can sign up themselves on the registration page. */
export const SELF_REGISTER_ROLES: readonly RoleName[] = ['student', 'teacher'];

/** Data entered on the sign-up page */
export interface RegisterInput {
  email: string;
  password: string;
  role: RoleName;
  name: string;
  surname: string;
  country: string;
  birthDate?: string;         // 'YYYY-MM-DD'
  gender?: string;
  preferredLanguage?: string; // e.g. 'en', 'fa'
  timezone?: string;          // IANA, e.g. 'Asia/Kabul'
  phoneNumber?: string;
}

/** Data entered on the login page */
export interface LoginInput {
  email: string;
  password: string;
  role?: RoleName;
  keepSignedIn?: boolean;
}

export interface PublicUser {
  userId: string;
  role: RoleName;
  name: string;
  surname: string;
  email: string;
  country: string;
  homeRegion: RegionCode;
  birthDate: string | null;
  gender: string | null;
  preferredLanguage: string;
  timezone: string;
  phoneNumber: string | null;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export interface LoginResult {
  user: PublicUser;
  /** "<region>.<random>" */
  sessionToken: string;
  expiresAt: Date;
}

export type CheckingMode = 'ai' | 'teacher';

/** A homework task (catalogue data, the same in every region) */
export interface Assignment {
  assignmentId: string;
  instructions: string;
  /** ISO time, or null for no deadline */
  deadline: string | null;
  maxScore: number;
  /** stored in the schema; in this prototype every submission is graded by the teacher */
  checkingMode: CheckingMode;
}

/** Progress in one course, as shown on the student page */
export interface CourseProgress {
  courseId: string;
  title: string;
  teacherName: string;
  totalLessons: number;
  completedLessons: number;
  totalAssignments: number;
  submittedAssignments: number;
  averagePercent: number | null;
}

/** One task on the student page with the state of the student's own submission */
export interface HomeworkItem extends Assignment {
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  /** null = not started */
  submissionId: string | null;
  status: SubmissionStatus | null;
  submittedAt: Date | null;
  score: number | null;
  feedback: string | null;
}

/** Everything the student page shows; read from the student's home region only */
export interface StudentPage {
  profile: PublicUser;
  enrolments: {
    curriculumId: string;
    grade: number;
    status: 'active' | 'completed' | 'withdrawn';
    enrolledAt: Date;
  }[];
  courses: CourseProgress[];
  homework: HomeworkItem[];
}

/** One class in the student's schedule (design Figure 2) */
export interface ScheduleItem {
  courseId: string;
  courseTitle: string;
  teacherName: string;
  startsAt: Date;
  endsAt: Date;
  /** the student's next lesson in this course; null when all lessons are completed */
  lessonId: string | null;
  lessonTitle: string | null;
  /** number of the lesson in the course (1, 2, ...) */
  lessonPosition: number | null;
}

/** The student's classes on one day */
export interface StudentSchedule {
  /** 'YYYY-MM-DD' in the student's time zone */
  date: string;
  timezone: string;
  classes: ScheduleItem[];
}

/** A course on the teacher page */
export interface TeacherCourse {
  courseId: string;
  title: string;
  description: string | null;
  lessonCount: number;
  assignmentCount: number;
  /** submissions waiting for a grade, summed over all reachable regions */
  toReview: number;
}

/** A lesson in the teacher's list of lessons */
export interface CourseLesson {
  lessonId: string;
  position: number;
  title: string;
}

/** Everything the teacher page shows */
export interface TeacherPage {
  profile: PublicUser;
  courses: TeacherCourse[];
  /** total over all courses */
  toReview: number;
  /** regions that could not be asked; their submissions are missing from the counts */
  unavailableRegions: RegionCode[];
}

export type SubmissionStatus = 'draft' | 'submitted' | 'reviewed';

/** One submission with its result */
export interface SubmissionView {
  submissionId: string;
  region: RegionCode;
  assignmentId: string;
  instructions: string;
  checkingMode: CheckingMode;
  maxScore: number;
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  studentId: string;
  studentName: string;
  studentCountry: string;
  answer: string | null;
  status: SubmissionStatus;
  submittedAt: Date | null;
  updatedAt: Date;
  /** null until graded */
  score: number | null;
  percent: number | null;
  feedback: string | null;
  /** teacher who graded it (null in mock data graded automatically) */
  gradedByTeacherId: string | null;
  gradedAt: Date | null;
}

/** One homework task as the student sees it (design Figure 5) */
export interface HomeworkDetails {
  assignment: Assignment;
  lessonTitle: string;
  courseTitle: string;
  teacherName: string;
  /** the student's own submission; null = nothing written yet */
  submission: SubmissionView | null;
}

export type ReviewFilter = 'to_review' | 'reviewed' | 'all';

/** Result of a query that asks every region */
export interface MultiRegionResult<T> {
  items: T[];
  /** Regions that could not be reached; their items are missing from `items`. */
  unavailableRegions: RegionCode[];
}
