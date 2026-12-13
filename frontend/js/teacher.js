/**
 * Teacher page. Loads GET /api/teacher/page and shows:
 *  - the teacher's information,
 *  - how many submissions wait for a grade (students from all regions),
 *  - the teacher's courses with lessons, homework tasks and "to review" counts.
 *
 * "Review homework" links to /teacher/review (optionally ?course=<courseId>),
 * the review page from design Figure 6 (built separately).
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

  li.append(subjectIcon(c.title), text, facts, badge, link);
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
