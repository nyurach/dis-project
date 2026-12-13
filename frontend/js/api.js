/**
 * Small helpers shared by all pages.
 */

/**
 * Calls the backend JSON API.
 * @param {string} path    e.g. '/api/auth/login'
 * @param {object} [body]  sent as JSON (makes it a POST)
 * @returns {Promise<any>} the parsed response (null for 204)
 * @throws {Error & {code?: string, status?: number}} with the server's message and error code
 */
export async function api(path, body) {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message ?? `Request failed (${res.status})`);
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Shows `message` in the alert box (or hides it when message is empty). */
export function showAlert(box, message) {
  box.textContent = message ?? '';
  box.hidden = !message;
}

/** Shows / hides a password field when its eye button is clicked. */
export function setupPasswordToggles() {
  for (const btn of document.querySelectorAll('[data-toggle-password]')) {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  }
}

/** Human readable country name for a 2-letter code, e.g. 'FI' -> 'Finland'. */
export const countryName = (() => {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return (code) => names.of(code) ?? code;
})();
