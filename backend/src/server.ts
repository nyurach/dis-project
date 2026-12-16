// Backend for the shared home page.
import express, { type Request, type Response, type NextFunction } from 'express';
import {
  login, getUserBySessionToken, getStudentPage, getTeacherPage,
  submitHomework, listMySubmissions, listSubmissionsForReview, getSubmissionForReview, gradeSubmission,
  type ReviewFilter,
  AppError, HTTP_STATUS,
} from '../../tigress-db/src/index.js';

const app = express();
app.use(express.json());

// TEMPORARY login for testing; remove when the real login route is ready.
app.post('/api/dev-login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw new AppError('VALIDATION', 'email and password are required');
  }
  const { sessionToken, user } = await login({ email, password });
  res.json({ sessionToken, role: user.role });
});

// Finds the logged-in user from the "Authorization: Bearer <token>" header.
async function currentUser(req: Request) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  return token ? getUserBySessionToken(token) : null;
}

// Home page data. The services read from the user's home region;
// the teacher's "to review" counts are collected from all regions.
app.get('/api/home', async (req, res) => {
  const user = await currentUser(req);
  if (!user) {
    res.status(401).json({ message: 'Please log in' });
    return;
  }
  if (user.role === 'student') res.json(await getStudentPage(user));
  else if (user.role === 'teacher') res.json(await getTeacherPage(user));
  else res.status(403).json({ message: 'No home page for this role' });
});

// ---------------- Assignments ----------------
// The services check the user's role and pick the right regional database.

// Like currentUser, but answers 401 by itself when nobody is logged in.
async function requireUser(req: Request, res: Response) {
  const user = await currentUser(req);
  if (!user) res.status(401).json({ message: 'Please log in' });
  return user;
}

// Student: submit homework (saved in the student's home region).
app.post('/api/assignments/:id/submit', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  // Input: JSON { answer: string }. Output: the saved submission and its current grade, if any.
  res.json(await submitHomework(user, req.params.id, req.body?.answer));
});

// Student: read their submitted and reviewed homework from their home region.
app.get('/api/submissions', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  // Input: authenticated student session. Output: that student's saved submissions, newest first.
  res.json(await listMySubmissions(user));
});

// Teacher: submissions from all regions. ?filter=to_review|reviewed|all&search=text
app.get('/api/reviews', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const { filter, search } = req.query;
  res.json(await listSubmissionsForReview(user, {
    filter: filter as ReviewFilter | undefined, // the service validates the value
    search: typeof search === 'string' ? search : undefined,
  }));
});

// Teacher: open one submission (:region is where the student's data lives).
app.get('/api/reviews/:region/:id', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  res.json(await getSubmissionForReview(user, req.params.region, req.params.id));
});

// Teacher: grade it. Body: { "score": 8, "feedback": "..." }
app.post('/api/reviews/:region/:id/grade', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const { score, feedback } = req.body ?? {};
  if (feedback !== undefined && typeof feedback !== 'string') {
    throw new AppError('VALIDATION', 'Feedback must be text');
  }
  res.json(await gradeSubmission(user, req.params.region, req.params.id, { score, feedback }));
});

// Turns AppError into the matching HTTP status.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    res.status(HTTP_STATUS[err.code]).json({ code: err.code, message: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ message: 'Internal server error' });
});

app.listen(3000, () => console.log('Backend running on http://localhost:3000'));
