import {
  closeAllPools, getMySubmission, getStudentPage, getSubmissionForReview, getTeacherPage, gradeSubmission,
  listMySubmissions, listSubmissionsForReview, regionPool, submitHomework, type PublicUser, type RegionCode, type StudentPage,
} from '../src/index.js';
import { loginSeeded, step } from './demo-helpers.js';

/** First open (not started, deadline in the future) homework on the student page. */
const openTask = (page: StudentPage) =>
  page.homework.find((h) => h.status === null && (!h.deadline || new Date(h.deadline) > new Date()));

async function main() {
  step(1, 'Student logs in (account stored in the Middle East database)');
  let student: PublicUser | null = null;
  let page: StudentPage | null = null;
  for (let i = 0; i < 20 && !(page && openTask(page)); i++) {
    student = await loginSeeded('me', `u.country = 'IQ' AND u.email LIKE $2`, [`%iq${i}@example.com`], 'student').catch(() => null);
    page = student ? await getStudentPage(student) : null;
  }
  if (!student || !page) throw new Error('No suitable seeded student found. Did you run "npm run db:seed"?');
  console.log(`${student.name} ${student.surname}, ${student.country}, home region: ${student.homeRegion}, grade ${page.enrolments[0].grade}`);

  step(2, 'Student page (Figure 2): progress per course, read from the "me" database only');
  console.table(page.courses.map((c) => ({
    course: c.title, teacher: c.teacherName, lessons: `${c.completedLessons}/${c.totalLessons}`,
    homework: `${c.submittedAssignments}/${c.totalAssignments}`, 'avg %': c.averagePercent ?? '-',
  })));
  const counts = { open: 0, draft: 0, submitted: 0, reviewed: 0 };
  for (const h of page.homework) counts[h.status ?? 'open']++;
  console.log('Homework:', counts);

  const task = openTask(page)!;
  step(3, `Student submits homework (Figure 5) for "${task.courseTitle} / ${task.lessonTitle}"`);
  console.log(`Task: ${task.instructions}`);
  const sent = await submitHomework(student, task.assignmentId, 'Here is my example from home: my family uses this every day.');
  console.log(`-> status "${sent.status}", stored in region "${sent.region}", submission ${sent.submissionId}`);
  const history = await listMySubmissions(student);
  const saved = history.find((submission) => submission.submissionId === sent.submissionId);
  if (!saved || saved.answer !== sent.answer) throw new Error('Submitted homework was not saved and readable from the database');
  console.log(`-> database read-back confirmed: ${saved.submissionId}`);

  // Who teaches the course?
  const { teacher_id, publishing_region } = (await regionPool(student.homeRegion).query(
    `SELECT teacher_id, publishing_region FROM course WHERE course_id = $1`, [task.courseId],
  )).rows[0] as { teacher_id: string; publishing_region: RegionCode };

  step(4, `The course teacher logs in (account stored in the "${publishing_region}" database) and opens the teacher page`);
  const teacher = await loginSeeded(publishing_region, 'u.user_id = $2', [teacher_id], 'teacher');
  const tPage = await getTeacherPage(teacher);
  console.log(`${teacher.name} ${teacher.surname}: ${tPage.toReview} submissions waiting, counted in every regional database`);
  console.table(tPage.courses.map((c) => ({ course: c.title, lessons: c.lessonCount, tasks: c.assignmentCount, 'to review': c.toReview })));

  step(5, 'Review page (Figure 6): submissions gathered from all regions in parallel');
  const list = await listSubmissionsForReview(teacher, { filter: 'to_review' });
  const perRegion: Record<string, number> = {};
  for (const item of list.items) perRegion[item.region] = (perRegion[item.region] ?? 0) + 1;
  console.table(perRegion);
  if (list.unavailableRegions.length) console.log(`Unavailable regions: ${list.unavailableRegions.join(', ')}`);

  step(6, 'Teacher opens the student\'s work and grades it (written to the student\'s region)');
  const item = list.items.find((i) => i.submissionId === sent.submissionId)!;
  const detail = await getSubmissionForReview(teacher, item.region, item.submissionId);
  console.log(`Answer: "${detail.submission.answer}"  | earlier graded work by this student: ${detail.previous.length}`);
  const score = Math.round(item.maxScore * 0.8);
  const graded = await gradeSubmission(teacher, item.region, item.submissionId, { score, feedback: 'Good example! Explain why it works.' });
  console.log(`-> ${graded.status}: ${graded.score}/${graded.maxScore} (${graded.percent}%)`);

  step(7, 'Student sees the grade');
  const result = await getMySubmission(student, task.assignmentId);
  console.log(`${result?.courseTitle} / ${result?.lessonTitle}: ${result?.score}/${result?.maxScore}, feedback: "${result?.feedback}"`);
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => closeAllPools());
