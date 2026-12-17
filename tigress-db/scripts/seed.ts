/**
 * Fills all databases with mock data.
 *
 *   1. users        260 students/teachers from 13 countries + admins + IT staff,
 *                   registered through the REAL registerUser service -> home regions
 *   2. courses      30 courses (6 subjects x grades 5-9), 6 lessons each, published in the
 *                   teacher's region and copied to the others by the REAL replicator
 *   3. curricula    one per grade; weekly class times (timetable) of every course; also
 *                   published in one region and replicated
 *   4. students     enrolments and completed lessons (home region); homework handed in through
 *                   the REAL submitHomework service; some drafts; tasks marked 'ai' get a mock
 *                   automatic grade (data only, there is no AI grader in this prototype)
 *   5. teachers     grade submissions from all regions through the REAL review services
 *
 * Demo pair for showing the homework flow end to end (both share the course "English 8"):
 *   john.smith@tigress.example      student, Afghanistan (asia), grade 8. In English 8 lesson 1 is
 *                                   graded, lesson 2 is handed in and waits for the teacher, lessons
 *                                   3-6 are not started yet (ready to submit in a demo).
 *   emily.thompson@tigress.example  teacher, Germany (eu), teaches English 8: she reviews homework
 *                                   from students of all regions, including John's.
 *
 * Usage:  npm run db:reset && npm run db:seed   [-- --per-country=20]
 * Random choices use a fixed seed, so every run produces the same kind of data.
 * All accounts have the password "Password123!".
 */
import { randomUUID } from 'node:crypto';
import {
  AppError, closeAllPools, findUserByEmailInternal, gradeSubmission, listSubmissionsForReview, regionPool, REGIONS,
  registerUser, replicateCatalogue, submitHomework, type PublicUser, type RegisterInput, type RoleName,
} from '../src/index.js';
import {
  completeLessons, enrolStudent, insertCourse, insertCurriculum, insertTimetable, type CreatedCourse, type LessonSpec, type TimetableSlot,
} from './fixtures.js';
import { COUNTRIES, FILLER, GRADES, SUBJECTS, TEACHER_FEEDBACK } from './seed-data.js';
import { printStats } from './stats.js';

const PASSWORD = 'Password123!';
const perCountryArg = process.argv.find((a) => a.startsWith('--per-country='));
const PER_COUNTRY = perCountryArg ? Number(perCountryArg.split('=')[1]) : 20;

/** Demo accounts (see the header comment). They share the course DEMO_SUBJECT DEMO_GRADE. */
const DEMO_STUDENT: RegisterInput = {
  email: 'john.smith@tigress.example', password: PASSWORD, role: 'student', name: 'John', surname: 'Smith',
  country: 'AF', birthDate: '2011-03-15', gender: 'male', preferredLanguage: 'en', timezone: 'Asia/Kabul',
};
const DEMO_TEACHER: RegisterInput = {
  email: 'emily.thompson@tigress.example', password: PASSWORD, role: 'teacher', name: 'Emily', surname: 'Thompson',
  country: 'DE', birthDate: '1986-06-02', gender: 'female', preferredLanguage: 'en', timezone: 'Europe/Berlin',
};
const DEMO_GRADE = 8;
const DEMO_SUBJECT = 'English';
/** Lessons of the demo course that John has completed (and handed in homework for). */
const DEMO_LESSONS_DONE = 2;

/** School time zone of each region: class times of a grade are set in its curriculum's region. */
const SCHOOL_TIMEZONE: Record<string, string> = { eu: 'Europe/Berlin', asia: 'Asia/Kolkata', me: 'Asia/Amman' };
/** Daily class start times (45 min each), as in design Figure 2. */
const CLASS_TIMES = ['10:00', '11:00', '12:00', '14:00', '16:00'];

// ---------------------------------------------------------- deterministic random --

/** mulberry32: tiny seeded PRNG so the generated data is the same on every machine. */
function prng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = prng(2026);
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];

/** Runs `fn` over `items` with at most `limit` running at the same time. */
async function inBatches<T>(items: T[], limit: number, fn: (item: T, index: number) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += limit) {
    await Promise.all(items.slice(i, i + limit).map((item, j) => fn(item, i + j)));
  }
}

const ascii = (s: string) => s.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// --------------------------------------------------------------------- 1. users --

function buildPeople(): RegisterInput[] {
  const people: RegisterInput[] = [];
  for (const [country, [timezone, language, firstNames, surnames]] of Object.entries(COUNTRIES)) {
    for (let i = 0; i < PER_COUNTRY; i++) {
      const name = firstNames[i % firstNames.length];
      const surname = surnames[(i * 7 + 3) % surnames.length];
      const role: RoleName = i % 5 === 4 ? 'teacher' : 'student';
      const year = role === 'teacher' ? 1975 + (i % 20) : 2008 + (i % 10);
      people.push({
        email: `${ascii(name)}.${ascii(surname)}.${country.toLowerCase()}${i}@example.com`,
        password: PASSWORD, role, name, surname, country,
        birthDate: `${year}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
        gender: i % 2 ? 'male' : 'female',
        preferredLanguage: language,
        timezone,
      });
    }
  }
  // Staff accounts: one administrator per region and one IT staff member.
  const staff: [string, RoleName, string, string, string][] = [
    ['admin.eu@tigress.example', 'administrator', 'Emma', 'Admin', 'FI'],
    ['admin.asia@tigress.example', 'administrator', 'Ravi', 'Admin', 'IN'],
    ['admin.me@tigress.example', 'administrator', 'Layla', 'Admin', 'JO'],
    ['it@tigress.example', 'it_staff', 'Ilkka', 'Support', 'FI'],
  ];
  for (const [email, role, name, surname, country] of staff) {
    people.push({ email, password: PASSWORD, role, name, surname, country, preferredLanguage: 'en' });
  }
  people.push(DEMO_STUDENT, DEMO_TEACHER);
  return people;
}

async function seedUsers(): Promise<PublicUser[]> {
  const people = buildPeople();
  const users: PublicUser[] = new Array(people.length);
  await inBatches(people, 8, async (p, i) => {
    try {
      users[i] = await registerUser(p, { allowedRoles: ['student', 'teacher', 'administrator', 'it_staff'] });
    } catch (err) {
      if (!(err instanceof AppError && err.code === 'EMAIL_TAKEN')) throw err;
      users[i] = (await findUserByEmailInternal(p.email))!; // created by an earlier run
    }
  });
  return users;
}

// ------------------------------------------------------------------- 2. courses --

function buildCourseLessons(subject: string, grade: number, region: string, language: string): LessonSpec[] {
  return SUBJECTS[subject].map(([topic, keyPoints], n) => {
    const base = `https://storage.tigress.example/${region}/${slug(subject)}-${grade}/lesson-${n + 1}`;
    const deadline = new Date(Date.now() + (21 + 7 * n) * 86400_000);
    const ai = n % 2 === 0;
    return {
      title: `${topic}`,
      materials: [
        { format: 'pdf', language: 'en', sizeBytes: randInt(300, 4000) * 1024, storageUrl: `${base}/notes.en.pdf` },
        ...(language !== 'en'
          ? [{ format: 'pdf' as const, language, sizeBytes: randInt(300, 4000) * 1024, storageUrl: `${base}/notes.${language}.pdf` }]
          : []),
        { format: 'mp3', language: 'en', sizeBytes: randInt(5, 40) * 1024 * 1024, storageUrl: `${base}/audio.mp3` },
        { format: 'mp4', language: 'en', sizeBytes: randInt(60, 600) * 1024 * 1024, storageUrl: `${base}/video.mp4` },
      ],
      assignments: [
        ai
          ? {
              instructions: `${topic}: explain the topic in your own words and use the key terms from the lesson.`,
              maxScore: 10, checkingMode: 'ai', answerKey: keyPoints, deadline,
            }
          : {
              instructions: `${topic}: write a short text (5-10 sentences) with one example from your own life.`,
              maxScore: 20, checkingMode: 'teacher', deadline,
            },
      ],
    };
  });
}

async function seedCourses(teachers: PublicUser[], demoTeacher: PublicUser): Promise<Map<number, CreatedCourse[]>> {
  const byGrade = new Map<number, CreatedCourse[]>(GRADES.map((g) => [g, []]));
  const plan = GRADES.flatMap((grade) => Object.keys(SUBJECTS).map((subject) => ({ grade, subject })));
  await inBatches(plan, 6, async ({ grade, subject }, k) => {
    // Spreads courses over teachers of all regions; the demo course goes to the demo teacher.
    const teacher = grade === DEMO_GRADE && subject === DEMO_SUBJECT ? demoTeacher : teachers[(k * 7) % teachers.length];
    const course = await insertCourse(teacher, {
      title: `${subject} ${grade}`,
      description: `${subject} for grade ${grade}. Taught by ${teacher.name} ${teacher.surname}.`,
      lessons: buildCourseLessons(subject, grade, teacher.homeRegion, teacher.preferredLanguage),
    });
    byGrade.get(grade)!.push(course);
  });
  // Batches finish in any order: sort so the timetable below is the same on every run.
  for (const list of byGrade.values()) list.sort((a, b) => a.title.localeCompare(b.title));
  return byGrade;
}

/**
 * Weekly class times: Monday to Friday, five of the grade's six courses each day
 * (a different one is free each day), at CLASS_TIMES in the school time zone.
 */
async function seedTimetables(coursesByGrade: Map<number, CreatedCourse[]>, timezoneByGrade: Map<number, string>): Promise<number> {
  let slots = 0;
  for (const [grade, courses] of coursesByGrade) {
    const perCourse = new Map(courses.map((c) => [c, [] as TimetableSlot[]]));
    for (let weekday = 1; weekday <= 5; weekday++) {
      const today = courses.filter((_, s) => (s + weekday) % courses.length !== 0);
      today.forEach((c, slot) => perCourse.get(c)!.push({ weekday, startTime: CLASS_TIMES[slot % CLASS_TIMES.length], durationMinutes: 45 }));
    }
    for (const [course, list] of perCourse) {
      await insertTimetable(course, timezoneByGrade.get(grade)!, list);
      slots += list.length;
    }
  }
  return slots;
}

/** Copies the published catalogue to the other regions; later steps need it everywhere. */
async function replicateAll(): Promise<number> {
  const { copied, problems } = await replicateCatalogue();
  if (problems.length) throw new Error(`Replication incomplete: ${JSON.stringify(problems)}`);
  return copied;
}

// ------------------------------------------------------- 4. student activity --

/** Builds an answer that contains each key point with probability `quality`. */
function buildAnswer(topic: string, keyPoints: string[], quality: number): string {
  const used = keyPoints.filter(() => rand() < quality);
  const parts = [`About ${topic.toLowerCase()}:`, pick(FILLER)];
  if (used.length) parts.push(`Important words are ${used.join(', ')}.`);
  parts.push(pick(FILLER));
  return parts.join(' ');
}

/** Mock automatic grade: share of key points found in the answer. */
function mockAutoGrade(answer: string, keyPoints: string[], maxScore: number): { score: number; feedback: string } {
  const found = keyPoints.filter((k) => answer.toLowerCase().includes(k.toLowerCase()));
  const missed = keyPoints.filter((k) => !found.includes(k));
  const score = Math.round((found.length / keyPoints.length) * maxScore * 2) / 2;
  return { score, feedback: missed.length ? `Automatic check: also mention ${missed.join(', ')}.` : 'Automatic check: all key points found.' };
}

/** Writes a grade without a teacher (mock data for 'ai' tasks) into the student's region. */
async function saveMockAutoGrade(student: PublicUser, submissionId: string, grade: { score: number; feedback: string }) {
  const db = regionPool(student.homeRegion);
  const resultId = randomUUID();
  await db.query(`INSERT INTO submission_result (result_id, score, feedback) VALUES ($1, $2, $3)`, [resultId, grade.score, grade.feedback]);
  await db.query(
    `UPDATE submission SET status = 'reviewed', result_id = $3 WHERE submission_id = $1 AND user_id = $2`,
    [submissionId, student.userId, resultId],
  );
}

/** Writes a not-yet-submitted draft (mock data) into the student's region. */
async function saveMockDraft(student: PublicUser, assignmentId: string, answer: string) {
  const db = regionPool(student.homeRegion);
  const submissionId = randomUUID();
  await db.query(
    `INSERT INTO submission (submission_id, answer, status, user_id) VALUES ($1, $2, 'draft', $3)`,
    [submissionId, answer, student.userId],
  );
  await db.query(
    `INSERT INTO assignment_submission (assignment_id, submission_id, user_id) VALUES ($1, $2, $3)`,
    [assignmentId, submissionId, student.userId],
  );
}

type Totals = { submitted: number; drafts: number; completed: number };

/**
 * One student in one course: completes the first `done` lessons and hands in their
 * homework (each with probability `submitRate`); sometimes starts a draft for the next one.
 */
async function studyCourse(
  student: PublicUser, course: CreatedCourse, done: number, diligence: number, totals: Totals,
  { submitRate = 0.9, draftRate = 0.3 } = {},
): Promise<void> {
  await completeLessons(student, course.lessons.slice(0, done).map((l) => l.lessonId));
  totals.completed += done;
  for (let n = 0; n < course.lessons.length; n++) {
    const lesson = course.lessons[n];
    const keyPoints = SUBJECTS[course.title.replace(/ \d+$/, '')][n][1];
    if (n < done) {
      for (const a of lesson.assignments) {
        if (rand() < submitRate) {
          const answer = buildAnswer(lesson.title, keyPoints, diligence);
          const sent = await submitHomework(student, a.assignmentId, answer);
          if (a.checkingMode === 'ai') await saveMockAutoGrade(student, sent.submissionId, mockAutoGrade(answer, keyPoints, a.maxScore));
          totals.submitted++;
        }
      }
    } else if (n === done && rand() < draftRate) {
      // Homework started for the next lesson but not sent yet (e.g. written offline).
      await saveMockDraft(student, lesson.assignments[0].assignmentId, `Draft: ${pick(FILLER)}`);
      totals.drafts++;
    }
  }
}

async function seedStudentActivity(
  students: PublicUser[],
  curriculumByGrade: Map<number, string>,
  coursesByGrade: Map<number, CreatedCourse[]>,
): Promise<Totals> {
  const totals: Totals = { submitted: 0, drafts: 0, completed: 0 };
  await inBatches(students, 8, async (student, i) => {
    const grade = GRADES[i % GRADES.length];
    await enrolStudent(student, curriculumByGrade.get(grade)!);
    const diligence = 0.3 + rand() * 0.7; // how good this student's answers are
    for (const course of coursesByGrade.get(grade)!) {
      await studyCourse(student, course, randInt(0, course.lessons.length), diligence, totals);
    }
  });
  return totals;
}

/**
 * The demo student: grade 8 like the others, but a fixed state in the demo course:
 * lesson 1 (automatic check) graded, lesson 2 (teacher check) waiting for the demo
 * teacher, the rest not started. Other courses get normal random activity.
 */
async function seedDemoStudent(student: PublicUser, curriculumId: string, courses: CreatedCourse[], totals: Totals): Promise<void> {
  await enrolStudent(student, curriculumId);
  for (const course of courses) {
    if (course.title === `${DEMO_SUBJECT} ${DEMO_GRADE}`) {
      await studyCourse(student, course, DEMO_LESSONS_DONE, 0.9, totals, { submitRate: 1, draftRate: 0 });
    } else {
      await studyCourse(student, course, randInt(1, course.lessons.length - 1), 0.8, totals);
    }
  }
}

// -------------------------------------------------------------- 5. reviewing --

async function seedTeacherReviews(teachers: PublicUser[], keepWaitingFor: string): Promise<number> {
  let graded = 0;
  for (const teacher of teachers) {
    const { items } = await listSubmissionsForReview(teacher, { filter: 'to_review', limit: 1000 });
    for (const item of items) {
      if (item.studentId === keepWaitingFor) continue; // the demo student's work stays "to review"
      if (rand() < 0.7) {
        const score = Math.round(item.maxScore * (0.4 + rand() * 0.6));
        await gradeSubmission(teacher, item.region, item.submissionId, { score, feedback: pick(TEACHER_FEEDBACK) });
        graded++;
      }
    }
  }
  return graded;
}

// ---------------------------------------------------------------------- main --

async function main() {
  for (const r of REGIONS) {
    const res = await regionPool(r.code).query('SELECT COUNT(*)::int AS n FROM course');
    if (res.rows[0].n > 0) {
      console.log(`Region ${r.code} already has courses. Run "npm run db:reset" first to seed from scratch.`);
      return;
    }
  }

  console.time('seed');
  console.log('1/5 registering users (routed to their home regions)...');
  const users = await seedUsers();
  const demoStudent = users.find((u) => u.email === DEMO_STUDENT.email)!;
  const demoTeacher = users.find((u) => u.email === DEMO_TEACHER.email)!;
  const isDemo = (u: PublicUser) => u === demoStudent || u === demoTeacher;
  const teachers = users.filter((u) => u.role === 'teacher' && !isDemo(u));
  const students = users.filter((u) => u.role === 'student' && !isDemo(u));
  const admins = users.filter((u) => u.role === 'administrator');
  console.log(`    ${students.length} students, ${teachers.length} teachers, ${admins.length} admins`);

  console.log('2/5 courses of teachers from all regions, published in the teacher\'s region...');
  const coursesByGrade = await seedCourses(teachers, demoTeacher);
  console.log(`    ${[...coursesByGrade.values()].flat().length} courses, ${await replicateAll()} changes replicated`);

  console.log('3/5 one curriculum per grade and the weekly timetable...');
  const curriculumByGrade = new Map<number, string>();
  const timezoneByGrade = new Map<number, string>();
  for (const [i, grade] of GRADES.entries()) {
    const region = REGIONS[i % REGIONS.length].code;
    curriculumByGrade.set(grade, await insertCurriculum(grade, coursesByGrade.get(grade)!.map((x) => x.courseId), region));
    timezoneByGrade.set(grade, SCHOOL_TIMEZONE[region]);
  }
  console.log(`    ${await seedTimetables(coursesByGrade, timezoneByGrade)} weekly classes, ${await replicateAll()} changes replicated`);

  console.log('4/5 students enrol, study and hand in homework...');
  const activity = await seedStudentActivity(students, curriculumByGrade, coursesByGrade);
  await seedDemoStudent(demoStudent, curriculumByGrade.get(DEMO_GRADE)!, coursesByGrade.get(DEMO_GRADE)!, activity);
  console.log(`    ${activity.completed} lessons completed, ${activity.submitted} submissions, ${activity.drafts} drafts`);

  console.log('5/5 teachers review submissions from all regions...');
  console.log(`    ${await seedTeacherReviews([...teachers, demoTeacher], demoStudent.userId)} submissions graded by teachers`);
  console.timeEnd('seed');

  await printStats();
  const example = (country: string, role: RoleName) => users.find((u) => u.country === country && u.role === role)!;
  console.log('\nExample logins (password for all accounts: Password123!)');
  console.table([
    demoStudent, demoTeacher,
    example('FI', 'student'), example('AF', 'student'), example('IQ', 'student'),
    example('IN', 'teacher'), admins[0], users.find((u) => u.role === 'it_staff')!,
  ].map((u) => ({ email: u.email, role: u.role, region: u.homeRegion })));
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => closeAllPools());
