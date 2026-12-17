/**
 * One homework task of the student (design Figure 5).
 *  - GET  /api/student/homework/<assignmentId>  loads the task and the student's submission
 *  - POST to the same address with { answer }   hands the answer in
 * The answer can be changed until the teacher has graded it or the deadline has passed.
 */
import { api, showAlert } from './api.js';
import { formatDateTime, handleLoadError, setupHeader, subjectIcon, wordCount } from './layout.js';

const $ = (id) => document.getElementById(id);
const alertBox = $('alert');
const form = $('answer-form');
const answerInput = $('answer');
const url = `/api/student/homework/${window.location.pathname.split('/').filter(Boolean).pop()}`;

let homework;    // last answer of the server
let savedAnswer = ''; // text in the database, to notice unsaved changes

/** The badge and the explanation for the current state. */
function describe({ submission: s, assignment }, late) {
  if (s?.status === 'reviewed') return ['Graded', 'badge-green', 'This homework has been graded and can no longer be changed.'];
  if (s?.status === 'submitted') {
    return ['Waiting for grade', 'badge-blue', late
      ? 'The deadline has passed. Your teacher will check your answer.'
      : 'You can change your answer until your teacher grades it or the deadline passes.'];
  }
  if (late) return ['Missed deadline', 'badge-red', 'The deadline has passed, so this homework can no longer be handed in.'];
  const hint = assignment.deadline ? 'Hand in your answer before the deadline.' : 'This homework has no deadline.';
  return [s ? 'Draft' : 'Not started', 'badge-grey', hint];
}

/** Switches between reading the answer and writing it. */
function setEditing(editing) {
  const s = homework.submission;
  const submitted = s?.status === 'submitted';
  form.hidden = !editing;
  $('cancel').hidden = !submitted;
  $('submit').textContent = submitted ? 'Submit new answer' : 'Submit homework';
  $('answer-text').hidden = editing;
  $('edit').hidden = editing || !submitted || isLate();
  if (editing) answerInput.value = savedAnswer;
  $('word-count').textContent = wordCount(savedAnswer);
}

function isLate() {
  const { deadline } = homework.assignment;
  return deadline !== null && new Date(deadline) < new Date();
}

function render() {
  const { assignment: a, submission: s } = homework;
  savedAnswer = s?.answer ?? '';
  const late = isLate();

  $('course-icon').replaceChildren(subjectIcon(homework.courseTitle));
  $('course-title').textContent = homework.courseTitle;
  $('teacher-name').textContent = homework.teacherName;
  $('lesson-title').textContent = homework.lessonTitle;
  $('instructions').textContent = a.instructions;
  $('deadline').textContent = a.deadline ? formatDateTime(a.deadline) : 'No deadline';
  $('max-score').textContent = a.maxScore;

  const [label, cls, hint] = describe(homework, late);
  $('status-badge').textContent = label;
  $('status-badge').className = `badge ${cls}`;
  $('state-hint').textContent = hint;
  $('submitted-at').textContent = s?.submittedAt ? `Submitted: ${formatDateTime(s.submittedAt)}` : '';
  $('answer-text').textContent = savedAnswer || 'No answer was handed in.';

  const graded = s?.status === 'reviewed';
  $('result').hidden = !graded;
  if (graded) {
    $('ring').style.setProperty('--percent', s.percent);
    $('score').textContent = `${s.score} / ${s.maxScore}`;
    $('percent').textContent = `${s.percent}%`;
    $('feedback').textContent = s.feedback ?? 'No written feedback.';
    $('graded-at').textContent = `Graded: ${formatDateTime(s.gradedAt)}`;
  }

  setEditing(!late && (!s || s.status === 'draft'));
  $('content').hidden = false;
}

const hasUnsavedText = () => !form.hidden && answerInput.value !== savedAnswer;

answerInput.addEventListener('input', () => { $('word-count').textContent = wordCount(answerInput.value); });
$('edit').addEventListener('click', () => {
  showAlert($('success'), '');
  setEditing(true);
  answerInput.focus();
});
$('cancel').addEventListener('click', () => setEditing(false));
window.addEventListener('beforeunload', (e) => { if (hasUnsavedText()) e.preventDefault(); });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const answer = answerInput.value;
  if (!answer.trim()) return showAlert(alertBox, 'Please write your answer first.');
  $('submit').disabled = true;
  showAlert(alertBox, '');
  try {
    homework.submission = await api(url, { answer });
    render();
    showAlert($('success'), 'Your homework has been handed in. Your teacher will check it.');
  } catch (err) {
    // The typed text stays in the form, so nothing is lost.
    showAlert(alertBox, err.code === 'DEADLINE_PASSED' ? 'The deadline has passed, so this homework can no longer be handed in.' : err.message);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } finally {
    $('submit').disabled = false;
  }
});

try {
  const [{ user }, data] = await Promise.all([api('/api/auth/me'), api(url)]);
  setupHeader(user);
  homework = data;
  render();
} catch (err) {
  handleLoadError(err, alertBox);
}
