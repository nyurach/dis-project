/**
 * Home page after login (placeholder until the student / teacher pages exist).
 * Shows who is logged in (GET /api/auth/me) and offers logout.
 */
import { api, countryName } from './api.js';

const REGION_NAMES = { eu: 'Europe', asia: 'Asia', me: 'Middle East' };

try {
  const { user } = await api('/api/auth/me');
  document.getElementById('greeting').textContent = `Welcome, ${user.name}!`;
  document.getElementById('role').textContent = user.role === 'teacher' ? 'Teacher' : 'Student';
  document.getElementById('email').textContent = user.email;
  document.getElementById('country').textContent = countryName(user.country);
  document.getElementById('region').textContent = `${REGION_NAMES[user.homeRegion] ?? user.homeRegion} database (tigress_${user.homeRegion})`;
  document.getElementById('timezone').textContent = user.timezone;
} catch {
  window.location.href = '/login'; // session expired or logged out in another tab
}

document.getElementById('logout').addEventListener('click', async () => {
  await api('/api/auth/logout', {}).catch(() => {});
  window.location.href = '/login';
});
