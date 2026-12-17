/**
 * Pieces shared by the student and teacher pages: the header with the user's
 * name and a menu with logout, subject icons and date formatting.
 */
import { api } from './api.js';

/** "John Smith" -> "JS" */
export function initials(user) {
  return `${user.name[0] ?? ''}${user.surname[0] ?? ''}`.toUpperCase();
}

/** Fills the header with the user's avatar and name. */
export function setupHeader(user) {
  document.getElementById('user-avatar').textContent = initials(user);
  document.getElementById('user-name').textContent = `${user.name} ${user.surname}`;
}

// User menu in the header (arrow next to the name): opens a small menu with "Log out".
const menuBtn = document.getElementById('user-menu-btn');
const menu = document.getElementById('user-menu');

function setMenuOpen(open) {
  menu.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
}
menuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  setMenuOpen(menu.hidden);
});
document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target)) setMenuOpen(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu && !menu.hidden) setMenuOpen(false); });

// Logout works even if the page data failed to load.
document.getElementById('logout')?.addEventListener('click', async () => {
  await api('/api/auth/logout', {}).catch(() => {});
  window.location.href = '/login';
});

/** Called when the page data cannot be loaded. */
export function handleLoadError(err, alertBox) {
  if (err.status === 401) {
    window.location.href = '/login'; // session expired or logged out in another tab
    return;
  }
  alertBox.textContent = `Could not load the page: ${err.message}`;
  alertBox.hidden = false;
}

// Simple line icons (24x24), one per subject, as in design Figure 2.
const ICONS = {
  mathematics: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M14 11h2M8 15h2M14 15h2"/>',
  science: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
  english: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6v14"/>',
  history: '<path d="M4 21h16M5 21V10M19 21V10M9 21V10M15 21V10M3 10l9-6 9 6z"/>',
  geography: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18"/>',
  'computer science': '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M9 9l-2 1.5L9 12M15 9l2 1.5-2 1.5"/>',
  default: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
};
const SUBJECT_CLASS = {
  mathematics: 'subj-yellow', science: 'subj-green', english: 'subj-purple',
  history: 'subj-orange', geography: 'subj-blue', 'computer science': 'subj-pink',
};

/** "Mathematics 8" -> "mathematics" (course titles end with the grade). */
function subjectOf(courseTitle) {
  return courseTitle.replace(/\s*\d+$/, '').toLowerCase();
}

/** A coloured square with the subject's icon. */
export function subjectIcon(courseTitle) {
  const subject = subjectOf(courseTitle);
  const span = document.createElement('span');
  span.className = `subj-icon ${SUBJECT_CLASS[subject] ?? 'subj-green'}`;
  span.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[subject] ?? ICONS.default}</svg>`;
  return span;
}

/** "2027-01-02T20:34:49Z" -> "Jan 2, 2027" (in the browser's time zone). */
export function formatDate(value) {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "2027-01-02T20:34:49Z" -> "Jan 2, 2027, 10:34 PM" (in the browser's time zone). */
export function formatDateTime(value) {
  return new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Number of words in a text, as a label: "112 words". */
export function wordCount(text) {
  const n = text.trim() ? text.trim().split(/\s+/).length : 0;
  return `${n} ${n === 1 ? 'word' : 'words'}`;
}

/** Creates an element with a class and text content. */
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
