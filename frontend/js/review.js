/**
 * Homework review page of the teacher (design Figure 6).
 *  - GET  /api/teacher/reviews?filter=all          all submissions, from students of every region
 *  - GET  /api/teacher/reviews/<region>/<id>       one submission + earlier feedback to this student
 *  - POST /api/teacher/reviews/<region>/<id>/grade saves the grade and marks it as reviewed
 * Tabs, search and course filter work on the loaded list, so the tab counts are always right.
 * Address: /teacher/review, optionally ?course=<courseId>.
 */
import { api, countryName, showAlert } from './api.js';
import { el, formatDateTime, handleLoadError, setupHeader, subjectIcon, wordCount } from './layout.js';

const $ = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll('#tabs [role="tab"]')];

let items = [];       // every submission of the teacher's courses
let filter = 'submitted';
let current = null;   // the submission on screen
let position = 0;     // its place in the visible list (kept after it leaves the "To review" tab)

const initialsOf = (fullName) => fullName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const addressOf = (s) => `/api/teacher/reviews/${s.region}/${s.submissionId}`;

// -------------------------------------------------------------------- list --

/** Items that match the course and the search text (all tabs). */
function matching() {
  const text = $('search').value.trim().toLowerCase();
  const course = $('course').value;
  return items.filter((s) => (!course || s.courseId === course) && s.studentName.toLowerCase().includes(text));
}
const inTab = (list, tab) => (tab === 'all' ? list : list.filter((s) => s.status === tab));
const visible = () => inTab(matching(), filter);

function itemRow(s) {
  const button = el('button', 'review-item');
  button.type = 'button';
  button.setAttribute('aria-current', String(s.submissionId === current?.submissionId));
  const text = el('div');
  const graded = s.status === 'reviewed';
  text.append(
    el('strong', '', s.studentName),
    el('small', '', s.lessonTitle),
    el('small', graded ? '' : 'to-review', graded ? 'Reviewed' : 'To review'),
  );
  button.append(el('span', 'avatar', initialsOf(s.studentName)), text, el('span', 'num', graded ? `${s.score} / ${s.maxScore}` : '—'));
  button.addEventListener('click', () => open(s));
  const li = el('li');
  li.append(button);
  return li;
}

function renderList() {
  const all = matching();
  for (const tab of tabs) {
    tab.setAttribute('aria-selected', String(tab.dataset.filter === filter));
    tab.querySelector('span').textContent = `(${inTab(all, tab.dataset.filter).length})`;
  }
  const list = inTab(all, filter);
  $('submissions').replaceChildren(...list.map(itemRow));
  $('list-empty').hidden = list.length > 0;
  $('list-empty').textContent = filter === 'submitted' && !$('search').value ? 'Nothing to review. Well done!' : 'No submissions found.';
  renderPosition(list);
}

function renderPosition(list) {
  const index = list.findIndex((s) => s.submissionId === current?.submissionId);
  if (index >= 0) position = index;
  $('position').textContent = index >= 0 ? `${index + 1} of ${list.length}` : `${list.length} ${filter === 'submitted' ? 'left' : 'in total'}`;
  $('prev').disabled = position === 0 || !list.length;
  // A graded item has left the list, so the item now at `position` is the next one.
  $('next').disabled = index >= 0 ? index === list.length - 1 : position >= list.length;
}

// ------------------------------------------------------------------ detail --

const typedGrade = () => `${$('score').value}|${$('feedback').value}`;
let loadedGrade = '|'; // grade and feedback as loaded, to notice unsaved changes
const hasUnsavedText = () => current !== null && typedGrade() !== loadedGrade;

/** Loads a submission and shows it, unless the teacher keeps unsaved feedback. */
async function open(s) {
  if (hasUnsavedText() && !window.confirm('Your feedback is not saved. Open another submission anyway?')) return;
  const before = current;
  current = s;
  loadedGrade = typedGrade();
  try {
    const { submission, previous } = await api(addressOf(s));
    if (current !== s) return; // another one was clicked in the meantime
    replaceItem(submission);
    showAlert($('alert'), '');
    showAlert($('form-error'), '');
    showAlert($('form-success'), '');
    renderDetail(previous);
    renderList();
  } catch (err) {
    if (current === s) current = before;
    handleLoadError(err, $('alert'));
  }
}

/** The student replaced the answer meanwhile: shows the new one, keeps the typed grade and feedback. */
async function showNewVersion(s) {
  const typed = [$('score').value, $('feedback').value];
  const fresh = await api(addressOf(s)).catch(() => null);
  if (!fresh || current !== s) return;
  replaceItem(fresh.submission);
  renderDetail(fresh.previous);
  [$('score').value, $('feedback').value] = typed;
}

/** Puts the fresh version of a submission into the list and on screen. */
function replaceItem(submission) {
  items = items.map((i) => (i.submissionId === submission.submissionId ? submission : i));
  current = submission;
}

function historyRow(s) {
  const li = el('li');
  const top = el('div');
  top.append(el('strong', '', s.lessonTitle), el('strong', '', `${s.score} / ${s.maxScore}`));
  li.append(top, el('p', '', s.feedback ?? 'No written feedback.'), el('small', 'muted', formatDateTime(s.gradedAt)));
  return li;
}

function renderDetail(previous) {
  const s = current;
  $('task').hidden = false;
  $('course-icon').replaceChildren(subjectIcon(s.courseTitle));
  $('course-title').textContent = s.courseTitle;
  $('lesson-title').textContent = s.lessonTitle;
  $('instructions').textContent = s.instructions;

  $('detail-empty').hidden = true;
  $('detail-body').hidden = false;
  $('student-avatar').textContent = initialsOf(s.studentName);
  $('student-name').textContent = s.studentName;
  $('student-country').textContent = countryName(s.studentCountry);
  $('submitted-at').textContent = formatDateTime(s.submittedAt);
  $('answer').textContent = s.answer;
  $('word-count').textContent = wordCount(s.answer ?? '');
  $('history').replaceChildren(...previous.map(historyRow));
  $('history-empty').hidden = previous.length > 0;

  $('grading').hidden = false;
  $('score').max = s.maxScore;
  $('max-score').textContent = `/ ${s.maxScore}`;
  fillForm();
}

function fillForm() {
  $('score').value = current.score ?? '';
  $('feedback').value = current.feedback ?? '';
  loadedGrade = typedGrade();
  $('save').textContent = current.status === 'reviewed' ? 'Update grade' : 'Save and mark as reviewed';
}

// ------------------------------------------------------------------ events --

$('grade-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const s = current;
  const score = $('score').valueAsNumber;
  showAlert($('form-success'), '');
  if (Number.isNaN(score) || score < 0 || score > s.maxScore) {
    return showAlert($('form-error'), `Please enter a grade from 0 to ${s.maxScore}.`);
  }
  showAlert($('form-error'), '');
  $('save').disabled = true;
  try {
    const graded = await api(`${addressOf(s)}/grade`, { score, feedback: $('feedback').value, answerVersion: s.updatedAt });
    const stillOpen = current === s;
    items = items.map((i) => (i.submissionId === graded.submissionId ? graded : i));
    if (stillOpen) {
      current = graded;
      fillForm();
      showAlert($('form-success'), `Saved. ${s.studentName} can now see the grade.`);
    }
    renderList();
  } catch (err) {
    if (err.status === 401) return handleLoadError(err, $('alert'));
    if (err.code === 'CONFLICT' && current === s) await showNewVersion(s);
    showAlert($('form-error'), err.message);
  } finally {
    $('save').disabled = false;
  }
});

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    filter = tab.dataset.filter;
    position = 0;
    renderList();
  });
}
$('search').addEventListener('input', renderList);
$('course').addEventListener('change', renderList);
$('prev').addEventListener('click', () => { const s = visible()[position - 1]; if (s) open(s); });
$('next').addEventListener('click', () => {
  const list = visible();
  const s = list[list.some((i) => i.submissionId === current.submissionId) ? position + 1 : position];
  if (s) open(s);
});
window.addEventListener('beforeunload', (e) => { if (hasUnsavedText()) e.preventDefault(); });

/** Course filter, shown only when the teacher has homework in more than one course. */
function setupCourses() {
  const courses = new Map(items.map((s) => [s.courseId, s.courseTitle]));
  $('course').replaceChildren(new Option('All courses', ''), ...[...courses].map(([id, title]) => new Option(title, id)));
  $('course-box').hidden = courses.size < 2;
  const wanted = new URLSearchParams(window.location.search).get('course');
  if (courses.has(wanted)) $('course').value = wanted;
}

try {
  const [{ user }, data] = await Promise.all([api('/api/auth/me'), api('/api/teacher/reviews?filter=all')]);
  setupHeader(user);
  items = data.items;
  $('partial').hidden = data.unavailableRegions.length === 0;
  setupCourses();
  renderList();
  const first = visible()[0];
  if (first) await open(first);
} catch (err) {
  handleLoadError(err, $('alert'));
}
