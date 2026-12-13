/**
 * Student page (design Figure 2). Loads GET /api/student/page and shows:
 *  - the student's information (name, grade, date of birth, country),
 *  - progress per course (lessons completed, homework submitted),
 *  - the homework list with the status of the student's own work,
 *  - the schedule of one day (GET /api/student/schedule?date=...), with arrows
 *    for the previous / next day. Times are shown in the student's time zone.
 *
 * Each homework row links to /student/homework/<assignmentId>, the page where
 * the student writes and submits the answer (built separately).
 */
import { api, countryName } from './api.js';
import { el, formatDate, handleLoadError, initials, setupHeader, subjectIcon } from './layout.js';

const alertBox = document.getElementById('alert');

/** Which tab a homework item belongs to. */
function bucketOf(hw) {
  if (hw.status === 'reviewed') return 'graded';
  if (hw.status === 'submitted') return 'submitted';
  return 'todo'; // not started or only a draft
}

function renderProfile(profile, enrolments) {
  // A student can have several enrolments; the active one with the highest grade is "their" grade.
  const active = enrolments.filter((e) => e.status === 'active');
  const grade = active.length ? Math.max(...active.map((e) => e.grade)) : null;

  document.getElementById('first-name').textContent = profile.name;
  document.getElementById('profile-avatar').textContent = initials(profile);
  document.getElementById('profile-name').textContent = `${profile.name} ${profile.surname}`;
  document.getElementById('profile-grade').textContent = grade ? `Grade ${grade}` : 'Not enrolled yet';
  document.getElementById('info-birth').textContent = profile.birthDate ? formatDate(profile.birthDate) : '—';
  document.getElementById('info-country').textContent = countryName(profile.country);
  document.getElementById('info-grade').textContent = grade ?? '—';
}

function renderProgress(courses) {
  const list = document.getElementById('progress');
  if (!courses.length) {
    list.replaceChildren(el('li', 'empty', 'You are not enrolled in any course yet.'));
    return;
  }
  list.replaceChildren(...courses.map((c) => {
    const li = el('li', 'progress-row');
    const name = el('div', 'progress-name');
    name.append(el('strong', '', c.title));
    const bar = el('div', 'bar');
    const fill = el('span');
    fill.style.width = `${c.totalLessons ? (100 * c.completedLessons) / c.totalLessons : 0}%`;
    bar.append(fill);
    name.append(bar);
    li.append(
      subjectIcon(c.title),
      name,
      el('span', 'num', `${c.completedLessons} / ${c.totalLessons}`),
      el('span', 'num strong', `${c.submittedAssignments} / ${c.totalAssignments}`),
    );
    return li;
  }));
}

/** The status badge and button text of one homework item. */
function statusOf(hw) {
  if (hw.status === 'reviewed') return { badge: `Graded ${hw.score} / ${hw.maxScore}`, cls: 'badge-green', action: 'View' };
  if (hw.status === 'submitted') return { badge: 'Waiting for grade', cls: 'badge-blue', action: 'View' };
  if (hw.deadline && new Date(hw.deadline) < new Date()) return { badge: 'Missed deadline', cls: 'badge-red', action: 'View' };
  if (hw.status === 'draft') return { badge: 'Draft', cls: 'badge-grey', action: 'Continue' };
  return { badge: 'Not started', cls: 'badge-grey', action: 'Start' };
}

function homeworkRow(hw) {
  const li = el('li', 'hw-row');
  const text = el('div', 'hw-text');
  text.append(el('strong', '', hw.courseTitle), el('small', '', hw.lessonTitle), el('p', '', hw.instructions));

  const due = el('div', 'hw-due');
  due.append(el('small', '', 'Due'), el('span', '', hw.deadline ? formatDate(hw.deadline) : 'No deadline'));

  const { badge, cls, action } = statusOf(hw);
  const link = el('a', action === 'View' ? 'btn-ghost' : 'btn-small', action);
  link.href = `/student/homework/${encodeURIComponent(hw.assignmentId)}`;

  li.append(subjectIcon(hw.courseTitle), text, due, el('span', `badge ${cls}`, badge), link);
  return li;
}

/** How many homework rows are shown before "Show all". */
const HOMEWORK_PREVIEW = 5;

function renderHomework(homework) {
  const tabs = [...document.querySelectorAll('#hw-tabs [role="tab"]')];
  const list = document.getElementById('homework');
  const empty = document.getElementById('hw-empty');
  const more = document.getElementById('hw-more');
  let filter = 'todo';
  let expanded = false;

  for (const tab of tabs) {
    const n = tab.dataset.filter === 'all' ? homework.length : homework.filter((h) => bucketOf(h) === tab.dataset.filter).length;
    tab.querySelector('span').textContent = `(${n})`;
  }

  const show = () => {
    for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.filter === filter));
    const items = filter === 'all' ? homework : homework.filter((h) => bucketOf(h) === filter);
    const visible = expanded ? items : items.slice(0, HOMEWORK_PREVIEW);
    list.replaceChildren(...visible.map(homeworkRow));
    empty.hidden = items.length > 0;
    more.hidden = items.length <= HOMEWORK_PREVIEW;
    more.textContent = expanded ? 'Show less' : `Show all (${items.length})`;
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      filter = tab.dataset.filter;
      expanded = false;
      show();
    });
  }
  more.addEventListener('click', () => {
    expanded = !expanded;
    show();
  });
  show();
}

// ---------------------------------------------------------------- schedule --

let today = null;     // 'YYYY-MM-DD' in the student's time zone (from the first answer)
let shownDate = null; // the day on screen

/** '2026-12-14' + n days -> 'YYYY-MM-DD' (calendar arithmetic, no time zones involved). */
function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 'Today, Dec 14, 2026' / 'Mon, Dec 15, 2026' */
function dayLabel(date) {
  const text = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC', weekday: date === today ? undefined : 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
  return date === today ? `Today, ${text}` : text;
}

/** What the right side of a class row shows, as in design Figure 2. */
function classState(c, date) {
  const now = Date.now();
  const start = new Date(c.startsAt).getTime();
  const end = new Date(c.endsAt).getTime();
  if (now >= start && now < end) return { kind: 'live' };
  if (now >= end) return { kind: 'done', text: 'Finished' };
  const minutes = Math.round((start - now) / 60000);
  if (minutes <= 60) return { kind: 'soon', text: `Starts in ${minutes} min` };
  return { kind: 'later', text: date === today ? 'Later today' : 'Upcoming' };
}

function classRow(c, date, timezone) {
  const time = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' });
  const state = classState(c, date);
  const li = el('li', `class-row${state.kind === 'live' ? ' live' : ''}${state.kind === 'done' ? ' done' : ''}`);

  const text = el('div', 'hw-text');
  text.append(
    el('strong', '', c.courseTitle),
    el('small', '', c.lessonTitle ? `${c.lessonPosition}. ${c.lessonTitle}` : 'Revision: all lessons completed'),
  );

  let right;
  if (state.kind === 'live') {
    // Live classes are not part of this prototype: the button is shown as in the design but disabled.
    right = el('button', 'btn-small');
    right.type = 'button';
    right.disabled = true;
    right.title = 'Coming soon';
    right.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3"/></svg>Join class';
  } else {
    right = el('span', 'badge badge-grey', state.text);
  }

  li.append(el('span', 'class-time', `${time(c.startsAt)} – ${time(c.endsAt)}`), el('span', 'dot'),
    subjectIcon(c.courseTitle), text, el('span', 'teacher', c.teacherName), right);
  return li;
}

async function loadSchedule(date) {
  const list = document.getElementById('schedule');
  const empty = document.getElementById('schedule-empty');
  try {
    const data = await api(`/api/student/schedule${date ? `?date=${date}` : ''}`);
    today ??= data.date;
    shownDate = data.date;
    document.getElementById('schedule-date').textContent = dayLabel(data.date);
    list.replaceChildren(...data.classes.map((c) => classRow(c, data.date, data.timezone)));
    empty.textContent = 'No classes on this day.';
    empty.hidden = data.classes.length > 0;
  } catch (err) {
    list.replaceChildren();
    empty.textContent = `Could not load the schedule: ${err.message}`;
    empty.hidden = false;
  }
}

document.getElementById('prev-day').addEventListener('click', () => shownDate && loadSchedule(addDays(shownDate, -1)));
document.getElementById('next-day').addEventListener('click', () => shownDate && loadSchedule(addDays(shownDate, 1)));

try {
  const data = await api('/api/student/page');
  setupHeader(data.profile);
  renderProfile(data.profile, data.enrolments);
  renderProgress(data.courses);
  renderHomework(data.homework);
  await loadSchedule();
} catch (err) {
  handleLoadError(err, alertBox);
}
