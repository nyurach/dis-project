/**
 * Teacher page. Loads GET /api/teacher/page and shows:
 *  - the teacher's information,
 *  - how many submissions wait for a grade (students from all regions),
 *  - the teacher's courses with lessons, homework tasks and "to review" counts;
 *    "Lessons" opens the list of lessons, where a lesson can be renamed.
 *
 * "Review homework" links to /teacher/review (optionally ?course=<courseId>),
 * the review page from design Figure 6.
 */
import { api, countryName } from './api.js';
import { el, handleLoadError, initials, setupHeader, subjectIcon } from './layout.js';

const alertBox = document.getElementById('alert');

function renderProfile(profile, courses) {
  document.getElementById('first-name').textContent = profile.name;
  document.getElementById('profile-avatar').textContent = initials(profile);
  document.getElementById('profile-name').textContent = `${profile.name} ${profile.surname}`;
  document.getElementById('info-email').textContent = profile.email;
  document.getElementById('info-country').textContent = countryName(profile.country);
  document.getElementById('info-courses').textContent = courses.length;
}

function renderSummary(data) {
  document.getElementById('to-review').textContent = data.toReview;
  document.getElementById('stat-lessons').textContent = data.courses.reduce((n, c) => n + c.lessonCount, 0);
  document.getElementById('stat-assignments').textContent = data.courses.reduce((n, c) => n + c.assignmentCount, 0);
  // Some regions did not answer: their submissions are missing from the counts.
  document.getElementById('partial').hidden = data.unavailableRegions.length === 0;
}

/** One lesson: its title with a "Rename" button, which turns into a small form. */
function lessonRow(lesson) {
  const li = el('li', 'lesson-row');

  function showTitle(message) {
    const title = el('span', 'lesson-title', `${lesson.position}. ${lesson.title}`);
    const rename = el('button', 'btn-ghost', 'Rename');
    rename.type = 'button';
    rename.setAttribute('aria-label', `Rename lesson ${lesson.title}`);
    rename.addEventListener('click', showForm);
    const note = el('span', 'lesson-note', message ?? '');
    note.setAttribute('role', 'status');
    li.replaceChildren(title, note, rename);
    return rename;
  }

  function showForm() {
    const form = el('form', 'lesson-form');
    const box = el('div', 'input');
    const input = el('input');
    input.value = lesson.title;
    input.maxLength = 200;
    input.required = true;
    input.setAttribute('aria-label', 'Lesson name');
    box.append(input);
    const save = el('button', 'btn-small', 'Save');
    const cancel = el('button', 'btn-ghost', 'Cancel');
    cancel.type = 'button';
    const error = el('p', 'lesson-error');
    error.setAttribute('role', 'alert');
    form.append(box, save, cancel, error);

    const close = (message) => showTitle(message).focus();
    cancel.addEventListener('click', () => close());
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        const saved = await api(`/api/teacher/lessons/${lesson.lessonId}`, { title: input.value });
        lesson.title = saved.title;
        close('Saved. Your students will see the new name shortly.');
      } catch (err) {
        error.textContent = err.message;
        save.disabled = false;
      }
    });
    li.replaceChildren(form);
    input.select();
  }

  showTitle();
  return li;
}

/** Opens / closes the list of lessons under a course. Loaded again each time it opens. */
async function toggleLessons(course, button, list) {
  const open = list.hidden;
  list.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (!open) return;
  list.replaceChildren(el('li', 'empty', 'Loading…'));
  try {
    const { lessons } = await api(`/api/teacher/courses/${course.courseId}/lessons`);
    list.replaceChildren(...(lessons.length ? lessons.map(lessonRow) : [el('li', 'empty', 'This course has no lessons yet.')]));
  } catch (err) {
    list.replaceChildren(el('li', 'empty', `Could not load the lessons: ${err.message}`));
  }
}

function courseRow(c) {
  const li = el('li', 'course-row');
  const text = el('div', 'hw-text');
  text.append(el('strong', '', c.title));
  if (c.description) text.append(el('p', '', c.description));

  const facts = el('div', 'course-facts');
  facts.append(
    el('span', '', `${c.lessonCount} lessons`),
    el('span', '', `${c.assignmentCount} homework tasks`),
  );

  const badge = c.toReview
    ? el('span', 'badge badge-blue', `${c.toReview} to review`)
    : el('span', 'badge badge-green', 'All reviewed');

  const link = el('a', c.toReview ? 'btn-small' : 'btn-ghost', 'Review');
  link.href = `/teacher/review?course=${encodeURIComponent(c.courseId)}`;

  const lessons = el('ol', 'lesson-list');
  lessons.id = `lessons-${c.courseId}`;
  lessons.hidden = true;
  const toggle = el('button', 'btn-ghost', 'Lessons');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', lessons.id);
  toggle.addEventListener('click', () => toggleLessons(c, toggle, lessons));
  const actions = el('div', 'course-actions');
  actions.append(toggle, link);

  li.append(subjectIcon(c.title), text, facts, badge, actions, lessons);
  return li;
}

function renderCourses(courses) {
  const list = document.getElementById('courses');
  list.replaceChildren(...(courses.length
    ? courses.map(courseRow)
    : [el('li', 'empty', 'You have no courses yet.')]));
}

try {
  const data = await api('/api/teacher/page');
  setupHeader(data.profile);
  renderProfile(data.profile, data.courses);
  renderSummary(data);
  renderCourses(data.courses);
} catch (err) {
  handleLoadError(err, alertBox);
}
