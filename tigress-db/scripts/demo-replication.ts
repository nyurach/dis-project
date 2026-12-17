/**
 * Scenario: lazy replication of the catalogue between regions.
 *
 *   npm run demo:replication     (stop the backend first: it replicates too, every 5 seconds)
 *
 * The teacher renames a lesson in Europe; the student in Asia sees the old title until the
 * replicator runs. At the end the original title is restored.
 */
import {
  closeAllPools, getCatalogueChecksums, getStudentPage, getTeacherPage, login, regionPool, REGIONS,
  renameLesson, replicateCatalogue, type PublicUser,
} from '../src/index.js';
import { PASSWORD, step } from './demo-helpers.js';

const COURSE = 'English 8';

async function showCopies(lessonId: string): Promise<void> {
  const rows: Record<string, unknown> = {};
  const checksums = await getCatalogueChecksums();
  for (const { code } of REGIONS) {
    const res = await regionPool(code).query(
      `SELECT l.title, c.version FROM lesson l JOIN course_lesson cl USING (lesson_id) JOIN course c USING (course_id) WHERE l.lesson_id = $1`,
      [lessonId],
    );
    rows[code] = { 'lesson title': res.rows[0]?.title, 'course version': res.rows[0]?.version, 'catalogue checksum': checksums[code] };
  }
  console.table(rows);
}

const titlesFor = async (student: PublicUser) =>
  (await getStudentPage(student)).homework.filter((h) => h.courseTitle === COURSE).map((h) => h.lessonTitle).join(' | ');

async function main() {
  const teacher = (await login({ email: 'emily.thompson@tigress.example', password: PASSWORD, role: 'teacher' })).user;
  const student = (await login({ email: 'john.smith@tigress.example', password: PASSWORD, role: 'student' })).user;
  await replicateCatalogue(); // start with equal copies

  step(1, `${COURSE} is published in "${teacher.homeRegion}"; every region has a copy`);
  const course = (await getTeacherPage(teacher)).courses.find((c) => c.title === COURSE)!;
  const lesson = (await regionPool(teacher.homeRegion).query(
    `SELECT lesson_id, title FROM lesson JOIN course_lesson USING (lesson_id) WHERE course_id = $1 ORDER BY position DESC LIMIT 1`,
    [course.courseId],
  )).rows[0] as { lesson_id: string; title: string };
  await showCopies(lesson.lesson_id);

  try {
    step(2, `${teacher.name} (${teacher.homeRegion}) renames the lesson: written to "${teacher.homeRegion}" only, plus its change log`);
    await renameLesson(teacher, lesson.lesson_id, `${lesson.title} (updated)`);
    await showCopies(lesson.lesson_id);
    console.log(`${student.name} (${student.homeRegion}) still sees: ${await titlesFor(student)}`);

    step(3, 'The replicator copies the change to the other regions');
    const report = await replicateCatalogue();
    console.log(`${report.copied} change(s) copied`, report.problems);
    await showCopies(lesson.lesson_id);
    console.log(`${student.name} (${student.homeRegion}) now sees: ${await titlesFor(student)}`);

    step(4, 'Running the replicator again copies nothing');
    console.log(`${(await replicateCatalogue()).copied} change(s) copied`);
  } finally {
    await renameLesson(teacher, lesson.lesson_id, lesson.title);
    await replicateCatalogue();
    console.log('\nOriginal lesson title restored in all regions.');
  }
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => closeAllPools());
