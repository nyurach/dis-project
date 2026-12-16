import { useState } from 'react';
import { api } from './api.js';

// TEMPORARY login form for testing; replace with the team's login page.
export default function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    try {
      const { sessionToken } = await api('/dev-login', { email, password });
      sessionStorage.setItem('token', sessionToken);
      onLogin();
    } catch (err) { setError(err.message); }
  }

  return (
    <main>
      <h1>Tigress Academy</h1>
      <form onSubmit={submit}>
        <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="error">{error}</p>}
        <button>Log in</button>
      </form>
    </main>
  );
}
