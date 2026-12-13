import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router';
import { api } from './api.js';
import Login from './Login.jsx';
import { StudentHome, CoursePage, AssignmentPage } from './StudentHome.jsx';
import { TeacherHome, ReviewList, ReviewPage } from './TeacherHome.jsx';

// Loads the home data once and shows the pages that match the user's role.
export default function App() {
  const [home, setHome] = useState(null);
  const [error, setError] = useState('');
  const [loggedIn, setLoggedIn] = useState(() => Boolean(sessionStorage.getItem('token')));

  const logout = () => {
    sessionStorage.removeItem('token');
    window.location.assign('/');
  };
  const load = useCallback(() => {
    setError('');
    return api('/home').then(setHome).catch((e) => (e.status === 401 ? logout() : setError(e.message)));
  }, []);
  useEffect(() => { if (loggedIn) load(); }, [loggedIn, load]);

  if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />;
  const teacher = home?.profile.role === 'teacher';

  return (
    <BrowserRouter>
      <nav>
        <strong>Tigress Academy</strong>
        <NavLink to="/" end>Home</NavLink>
        {teacher && <NavLink to="/reviews">Review Homework</NavLink>}
        <button className="plain" onClick={logout}>Log out</button>
      </nav>
      <main>
        {error && <p className="error">{error} <button onClick={load}>Reload</button></p>}
        {!home ? (!error && <p>Loading your page…</p>) : (
          <Routes>
            <Route path="/" element={teacher ? <TeacherHome home={home} /> : <StudentHome home={home} />} />
            {!teacher && <Route path="/courses/:courseId" element={<CoursePage home={home} />} />}
            {!teacher && <Route path="/assignments/:assignmentId" element={<AssignmentPage home={home} reload={load} />} />}
            {teacher && <Route path="/reviews" element={<ReviewList />} />}
            {teacher && <Route path="/reviews/:region/:id" element={<ReviewPage reload={load} />} />}
            <Route path="*" element={<p>Page not found. <Link to="/">Go to Home</Link></p>} />
          </Routes>
        )}
      </main>
    </BrowserRouter>
  );
}
