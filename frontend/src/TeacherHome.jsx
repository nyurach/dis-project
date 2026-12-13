import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from './api.js';

const Missing = ({ regions }) =>
  regions.length > 0 && <p className="error">Some work is missing. These regions cannot be reached: {regions.join(', ')}</p>;

// Teacher home: course cards with the number of submissions waiting.
export function TeacherHome({ home }) {
  return (
    <>
      <h1>Hello, {home.profile.name}</h1>
      <Missing regions={home.unavailableRegions} />
      <p>{home.toReview} submissions are waiting for a grade.</p>
      <div className="cards">
        {home.courses.map((c) => (
          <Link className="card" key={c.courseId} to={`/reviews?search=${encodeURIComponent(c.title)}`}>
            <strong>{c.title}</strong>
            <span>{c.toReview} to review</span>
          </Link>
        ))}
      </div>
    </>
  );
}

// Submissions from all regions. Filter and search are kept in the URL.
export function ReviewList() {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') ?? 'to_review';
  const search = params.get('search') ?? '';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true; // ignore answers to an older search
    api(`/reviews?${new URLSearchParams({ filter, search })}`)
      .then((d) => { if (current) { setData(d); setError(''); } })
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [filter, search]);

  const update = (key, value) => setParams({ filter, search, [key]: value }, { replace: true });

  return (
    <>
      <h1>Review Homework</h1>
      <label>Search by student or course <input value={search} onChange={(e) => update('search', e.target.value)} /></label>
      <label>Show
        <select value={filter} onChange={(e) => update('filter', e.target.value)}>
          <option value="to_review">Waiting for a grade</option>
          <option value="reviewed">Graded</option>
          <option value="all">All</option>
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      {data && <Missing regions={data.unavailableRegions} />}
      {data && !data.items.length && <p>No submissions match.</p>}
      <ul>
        {data?.items.map((s) => (
          <li key={s.submissionId}>
            <Link to={`/reviews/${s.region}/${s.submissionId}`}>{s.studentName}</Link>
            <div className="muted">{s.courseTitle}, {s.lessonTitle}{s.score !== null && `, grade ${s.score} / ${s.maxScore}`}</div>
          </li>
        ))}
      </ul>
    </>
  );
}

// One submission: the answer, the student's earlier grades and the grading form.
export function ReviewPage({ reload }) {
  const { region, id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/reviews/${region}/${id}`)
      .then((d) => { setData(d); setScore(d.submission.score ?? ''); setFeedback(d.submission.feedback ?? ''); })
      .catch((e) => setError(e.message));
  }, [region, id]);

  async function grade(e) {
    e.preventDefault();
    try {
      await api(`/reviews/${region}/${id}/grade`, { score: Number(score), feedback });
      await reload();
      navigate('/reviews');
    } catch (err) { setError(err.message); }
  }

  if (!data) return error ? <p className="error">{error}</p> : <p>Loading…</p>;
  const s = data.submission;
  return (
    <>
      <Link to="/reviews">Back to the list</Link>
      <h1>{s.studentName}</h1>
      <p className="muted">{s.courseTitle}, {s.lessonTitle}</p>
      <p>{s.instructions}</p>
      <blockquote dir="auto">{s.answer}</blockquote>
      <form onSubmit={grade}>
        <label>Score (0 to {s.maxScore}) <input type="number" min="0" max={s.maxScore} step="0.5" value={score} onChange={(e) => setScore(e.target.value)} required /></label>
        <label>Feedback <textarea dir="auto" rows="4" value={feedback} onChange={(e) => setFeedback(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        <button>Save grade</button>
      </form>
      <h2>Earlier graded work</h2>
      <ul>
        {data.previous.map((p) => (
          <li key={p.submissionId}>{p.lessonTitle}: {p.score} / {p.maxScore}<div className="muted">{p.feedback}</div></li>
        ))}
      </ul>
    </>
  );
}
