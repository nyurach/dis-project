/**
 * Login page: sends role, e-mail, password and "keep me signed in" to
 * POST /api/auth/login. On success the server sets the session cookie and we go to /home.
 */
import { api, setupPasswordToggles, showAlert } from './api.js';

const form = document.getElementById('login-form');
const alertBox = document.getElementById('alert');
setupPasswordToggles();

document.getElementById('forgot').addEventListener('click', (e) => {
  e.preventDefault();
  alertBox.className = 'alert alert-info';
  showAlert(alertBox, 'Password reset is not part of this prototype.');
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  alertBox.className = 'alert alert-error';
  const data = new FormData(form);
  const email = String(data.get('email')).trim();
  const password = String(data.get('password'));
  if (!email || !password) return showAlert(alertBox, 'Please enter your e-mail and password.');

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  showAlert(alertBox, '');
  try {
    await api('/api/auth/login', {
      email,
      password,
      role: data.get('role'),
      keepSignedIn: data.get('keepSignedIn') === 'on',
    });
    window.location.href = '/home';
  } catch (err) {
    showAlert(alertBox, err.message);
    button.disabled = false;
  }
});
