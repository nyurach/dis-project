/**
 * "Page not ready / not found" page. The server shows it for every address
 * without a page. The text depends on the address:
 *  - pages that are planned but not built yet explain what they will do;
 *  - anything else is a plain "page not found".
 */

const ICONS = {
  ai: '<rect x="4" y="8" width="16" height="12" rx="4"/><path d="M12 8V5M12 4h.01M9 13v1M15 13v1M10 17h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8.5 11h5"/>',
};

/** Planned pages: [address check, content]. The first match wins. */
const PLANNED = [
  [(p) => p === '/student/ai-tutor', {
    icon: 'ai',
    title: 'AI Tutor is not available yet',
    text: 'The AI Tutor will help you study at your own pace. It is not part of this version of Tigress Academy.',
    list: [
      'Ask questions and get explanations of difficult topics',
      'Get step-by-step help with your exercises',
      'Attach files or pictures to explain your question',
    ],
  }],
];

const NOT_FOUND = {
  icon: 'search',
  title: 'Page not found',
  text: 'We could not find the page you are looking for. The address may be wrong, or the page may have been moved.',
};

const path = window.location.pathname.replace(/\/+$/, '') || '/';
const match = PLANNED.find(([test]) => test(path));
const page = match ? match[1] : NOT_FOUND;

document.getElementById('notice-icon').innerHTML =
  `<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[page.icon]}</svg>`;
document.getElementById('notice-pill').textContent = match ? 'Coming soon' : 'Error 404';
document.getElementById('notice-title').textContent = page.title;
document.getElementById('notice-text').textContent = page.text;
if (page.list) {
  const list = document.getElementById('notice-list');
  list.replaceChildren(...page.list.map((item) => Object.assign(document.createElement('li'), { textContent: item })));
  list.hidden = false;
}

const back = document.getElementById('go-back');
if (window.history.length > 1) back.addEventListener('click', () => window.history.back());
else back.hidden = true;
