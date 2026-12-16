import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from './api.js';

const date = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'no deadline');
const isOpen = (h) => !h.status || h.status === 'draft';
const isLate = (h) => h.deadline && new Date(h.deadline) < new Date();

// A list of assignments; each row links to its own page.
function HomeworkList({ items }) {
  if (!items.length) return <p className="muted">Nothing here.</p>;
  return (
    <ul>
      {items.map((h) => (
        <li key={h.assignmentId}>
          <Link to={`/assignments/${h.assignmentId}`}>{h.lessonTitle}</Link>
          <div className="muted">
            {h.courseTitle}, due {date(h.deadline)}
            {h.status === 'reviewed' && `, grade ${h.score} / ${h.maxScore}`}
          </div>
        </li>
      ))}
    </ul>
  );
}

// Student home: course cards and the five nearest open assignments.
export function StudentHome({ home }) {
  const [submissions, setSubmissions] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const next = home.homework.filter((h) => isOpen(h) && !isLate(h)).slice(0, 5);

  useEffect(() => {
    api('/submissions')
      .then((items) => setSubmissions(items))
      .catch((err) => setHistoryError(err.message))
      .finally(() => setHistoryLoading(false));
  }, []);

  return (
    <>
      <h1>Hello, {home.profile.name}</h1>
      <h2>Due next</h2>
      <HomeworkList items={next} />
      <h2>Past submissions</h2>
      {historyError && <p className="error">Could not load submissions: {historyError}</p>}
      {historyLoading && <p className="muted">Loading submissions…</p>}
      {!historyLoading && !historyError && submissions.length === 0 && <p className="muted">No homework submitted yet.</p>}
      {submissions.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Assignment</th><th>Course</th><th>Submitted</th><th>Status</th><th>Grade</th><th>Your answer</th></tr>
            </thead>
            <tbody>
              {submissions.map((submission) => (
                <tr key={submission.submissionId}>
                  <td><Link to={`/assignments/${submission.assignmentId}`}>{submission.lessonTitle}</Link></td>
                  <td>{submission.courseTitle}</td>
                  <td>{submission.submittedAt ? new Date(submission.submittedAt).toLocaleString() : '—'}</td>
                  <td>{submission.status === 'reviewed' ? 'Reviewed' : 'Waiting for review'}</td>
                  <td>{submission.score === null ? '—' : `${submission.score} / ${submission.maxScore}`}</td>
                  <td><details><summary>View answer</summary><p className="submission-answer">{submission.answer}</p></details></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>My courses</h2>
      <div className="cards">
        {home.courses.map((c) => (
          <Link className="card" key={c.courseId} to={`/courses/${c.courseId}`}>
            <strong>{c.title}</strong>
            <span>{c.teacherName}</span>
            <progress value={c.completedLessons} max={c.totalLessons} />
            <span>{c.completedLessons} of {c.totalLessons} lessons done</span>
          </Link>
        ))}
      </div>
    </>
  );
}

// One course: its assignments, split into open and handed in.
export function CoursePage({ home }) {
  const { courseId } = useParams();
  const course = home.courses.find((c) => c.courseId === courseId);
  if (!course) return <p>Course not found.</p>;
  const items = home.homework.filter((h) => h.courseId === courseId);
  return (
    <>
      <h1>{course.title}</h1>
      <h2>To do</h2>
      <HomeworkList items={items.filter(isOpen)} />
      <h2>Handed in</h2>
      <HomeworkList items={items.filter((h) => !isOpen(h))} />
    </>
  );
}

// One assignment: the question, the answer box, and the grade when ready.
export function AssignmentPage({ home, reload }) {
  const { assignmentId } = useParams();
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const item = home.homework.find((h) => h.assignmentId === assignmentId);
  if (!item) return <p>Assignment not found.</p>;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/assignments/${assignmentId}/submit`, { answer });
      setAnswer('');
      await reload();
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <>
      <Link to={`/courses/${item.courseId}`}>Back to {item.courseTitle}</Link>
      <h1>{item.lessonTitle}</h1>
      <p>{item.instructions}</p>
      <p className="muted">Due {date(item.deadline)}, {item.maxScore} points</p>
      {item.status === 'submitted' && <p className="done">Submitted, waiting for your teacher. Sending again replaces your answer.</p>}
      {item.status === 'reviewed' && <p className="done">Grade: {item.score} / {item.maxScore}. {item.feedback}</p>}
      {item.status !== 'reviewed' && !isLate(item) && (
        <form onSubmit={submit}>
          <label>Your answer <textarea dir="auto" rows="8" value={answer} onChange={(e) => setAnswer(e.target.value)} required /></label>
          {error && <p className="error">{error}</p>}
          <button disabled={busy}>Submit Homework</button>
        </form>
      )}
    </>
  );
}
