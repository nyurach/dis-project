/**
 * Sign-up page.
 *  - Loads the country list from GET /api/auth/countries.
 *  - Sends the form to POST /api/auth/signup. The server creates the account in
 *    the user's home region and logs them in, so we go straight to /home.
 * Time zone and language are taken from the browser.
 */
import { api, countryName, setupPasswordToggles, showAlert } from './api.js';

const form = document.getElementById('signup-form');
const alertBox = document.getElementById('alert');
const countrySelect = document.getElementById('country');
setupPasswordToggles();

/** Fills the country list, sorted by the country's name in the browser's language. */
async function loadCountries() {
  const countries = await api('/api/auth/countries');
  const sorted = countries
    .map((c) => ({ code: c.code, name: countryName(c.code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const c of sorted) countrySelect.add(new Option(c.name, c.code));

  // Pre-select the country of the browser's locale, if we serve it.
  const guess = new Intl.Locale(navigator.language).maximize().region;
  if (guess && sorted.some((c) => c.code === guess)) countrySelect.value = guess;
}

/** Client-side checks so the user gets quick feedback; the server checks again. */
function validate(data) {
  if (!data.name || !data.surname) return 'Please enter your first name and surname.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return 'Please enter a valid e-mail address.';
  if (data.password.length < 8) return 'The password must be at least 8 characters long.';
  if (!data.country) return 'Please choose your country.';
  if (data.birthDate && new Date(data.birthDate) > new Date()) return 'The date of birth cannot be in the future.';
  return null;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(form);
  const data = {
    role: f.get('role'),
    name: String(f.get('name')).trim(),
    surname: String(f.get('surname')).trim(),
    email: String(f.get('email')).trim(),
    password: String(f.get('password')),
    country: f.get('country'),
    birthDate: f.get('birthDate') || undefined,
    gender: f.get('gender') || undefined,
    preferredLanguage: navigator.language.slice(0, 2),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
  const problem = validate(data);
  if (problem) return showAlert(alertBox, problem);

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  showAlert(alertBox, '');
  try {
    await api('/api/auth/signup', data);
    window.location.href = '/home';
  } catch (err) {
    showAlert(alertBox, err.message);
    button.disabled = false;
  }
});

loadCountries().catch((err) => showAlert(alertBox, `Could not load the country list: ${err.message}`));
