/**
 * Tigress Academy backend: JSON API under /api plus the static frontend.
 *
 *   npm start            http://localhost:3000
 *
 * Pages: /login, /signup, /student, /student/homework/:id, /teacher, /teacher/review. The frontend files are plain
 * HTML/CSS/JS in ../frontend, so there is no build step.
 */
import './env.js'; // must stay first: loads the DB settings before tigress-db reads them
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { closeAllPools, startReplicator } from '../../tigress-db/src/index.js';
import { currentUser, errorHandler } from './http.js';
import { authRouter } from './routes/auth.js';
import { coursesRouter } from './routes/courses.js';
import { homeworkRouter } from './routes/homework.js';
import { pagesRouter } from './routes/pages.js';

const PORT = Number(process.env.PORT ?? 3000);
/** Pause between two runs of the catalogue replicator. */
const REPLICATION_INTERVAL_MS = Number(process.env.REPLICATION_INTERVAL_MS ?? 5000);
const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// ------------------------------------------------------------------- API --
app.use('/api/auth', authRouter);
app.use('/api', pagesRouter);
app.use('/api', homeworkRouter);
app.use('/api', coursesRouter);
app.use('/api', (_req, res) => {
  res.status(404).json({ code: 'NOT_FOUND', message: 'Unknown API endpoint' });
});

// ----------------------------------------------------------------- pages --
const page = (file: string) => path.join(FRONTEND, file);

/** Login and sign-up are for visitors; someone already logged in goes to /home. */
app.get(['/login', '/signup'], async (req, res) => {
  if (await currentUser(req)) return res.redirect('/home');
  res.sendFile(page(`${req.path.slice(1)}.html`));
});

/** After login everyone goes to /home, which sends them to the page of their role. */
app.get('/home', async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.redirect('/login');
  res.redirect(user.role === 'teacher' ? '/teacher' : '/student');
});

/** Pages of one role: [address, role, file]. Visitors go to /login, the other role to its own page. */
const ROLE_PAGES = [
  ['/student', 'student', 'student.html'],
  ['/student/homework/:assignmentId', 'student', 'homework.html'],
  ['/teacher', 'teacher', 'teacher.html'],
  ['/teacher/review', 'teacher', 'review.html'],
] as const;
for (const [address, role, file] of ROLE_PAGES) {
  app.get(address, async (req, res) => {
    const user = await currentUser(req);
    if (!user) return res.redirect('/login');
    if (user.role !== role) return res.redirect('/home');
    res.sendFile(page(file));
  });
}

app.get('/', (_req, res) => res.redirect('/home'));
app.use(express.static(FRONTEND, { index: false }));

/**
 * Every other address: a 404 page. For the AI Tutor (planned, not part of the
 * prototype) it explains what the page will do.
 */
app.use((_req, res) => {
  res.status(404).sendFile(page('not-found.html'));
});

app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`Tigress Academy running at http://localhost:${PORT}`);
});

/** Copies published course content between the regions in the background. */
const stopReplicator = startReplicator(REPLICATION_INTERVAL_MS);

/** Ctrl+C: stop accepting requests and replicating, then close the database pools. */
process.on('SIGINT', () => {
  server.close(() => void stopReplicator().then(closeAllPools).finally(() => process.exit(0)));
});
