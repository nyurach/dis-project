# Tigress Academy: backend and pages

Express server with a JSON API under `/api`. It also serves the frontend (plain HTML/CSS/JS in `../frontend`,
no build step). All database work goes through `../tigress-db` (see its README).

```
 browser (frontend/*.html + js)  ──fetch──►  backend/src/routes/*  ──►  tigress-db services  ──►  regional databases
```

## Run

The databases must exist and be seeded first (once, in `tigress-db/`: `npm install`, `npm run db:reset`, `npm run db:seed`).

```bash
cd backend
npm install
npm start            # http://localhost:3000   (npm run dev = restart on file changes)
```

Database settings are read from `tigress-db/.env`. An optional `backend/.env` can set `PORT`.

Try it with the demo pair (password `Password123!`), who share the course English 8:
`john.smith@tigress.example` (student, Afghanistan) and `emily.thompson@tigress.example` (teacher, Germany).
John has English 8 homework that waits for Emily's grade, and homework he has not started yet.

## Pages

| URL | File | What it does |
|---|---|---|
| `/login` | `frontend/login.html`, `js/login.js` | Login (design Figure 1): role, e-mail, password, keep me signed in |
| `/signup` | `frontend/signup.html`, `js/signup.js` | Sign-up; the account is created in the region of the chosen country |
| `/student` | `frontend/student.html`, `js/student.js` | Student page (design Figure 2): information, AI Tutor (button opens a "coming soon" page), progress per course, homework list with filter tabs, schedule of one day with previous / next day |
| `/teacher` | `frontend/teacher.html`, `js/teacher.js` | Teacher page: information, homework waiting for a grade (all regions), the teacher's courses |
| `/home` | | Only a redirect: to `/student` or `/teacher` by role, or to `/login` |
| any other address | `frontend/not-found.html`, `js/not-found.js` | 404 page. For the planned pages (`/student/homework/...`, `/teacher/review`, `/student/ai-tutor`) it says what they will do ("coming soon"); otherwise "page not found" |

`/login` and `/signup` redirect to `/home` when already logged in. `/student` and `/teacher` redirect to `/login`
without a session, and to the user's own page when the role does not match.
"Forgot password" and "Continue with Google" are shown as in the design but are not part of the prototype.

**Links to the pages that are built separately** (until they exist they show the "coming soon" page;
when you add the real page, register its route in `server.ts` before the 404 handler):
- every homework row on the student page links to `/student/homework/<assignmentId>` (submit homework);
- "Review homework" on the teacher page links to `/teacher/review`, each course's "Review" button to
  `/teacher/review?course=<courseId>` (check homework, design Figure 6).


## API

| Method and path | Body | Response |
|---|---|---|
| `GET /api/auth/countries` | | `[{ code: 'FI', region: 'eu', regionName: 'Europe' }, ...]` |
| `POST /api/auth/signup` | `{ role, name, surname, email, password, country, birthDate?, gender?, preferredLanguage?, timezone? }` | `201 { user }` + session cookie |
| `POST /api/auth/login` | `{ role, email, password, keepSignedIn }` | `{ user }` + session cookie |
| `POST /api/auth/logout` | | `204`, cookie removed |
| `GET /api/auth/me` | | `{ user }` or `401` |
| `GET /api/student/page` | | `{ profile, enrolments, courses, homework }` (student only, else `403`) |
| `GET /api/student/schedule?date=YYYY-MM-DD` | | `{ date, timezone, classes: [{ courseTitle, teacherName, startsAt, endsAt, lessonTitle, lessonPosition, ... }] }` (student only; default date: today in the student's time zone) |
| `GET /api/teacher/page` | | `{ profile, courses, toReview, unavailableRegions }` (teacher only, else `403`) |

`user` and `profile` = `{ userId, role, name, surname, email, country, homeRegion, birthDate, preferredLanguage, timezone }`.

Errors are always `{ code, message }`, with the status from tigress-db's `HTTP_STATUS`, e.g.
`400 VALIDATION`, `401 INVALID_CREDENTIALS`, `403 WRONG_ROLE`, `409 EMAIL_TAKEN`, `503 DB_UNAVAILABLE`,
and `401 NOT_LOGGED_IN` when a protected route has no valid session.

### Sessions
The session token (`<region>.<random>`) is stored in the HttpOnly cookie `tigress_session`, so page scripts
cannot read it. With "keep me signed in" the cookie lasts 30 days, otherwise until the browser closes
(the session itself expires after 12 h). Because the token starts with the region, every later request
goes straight to the user's regional database without asking the directory.

## Adding your routes (homework, ...)

1. Create `src/routes/<feature>.ts` with an Express `Router`.
2. Protect routes with `requireUser` from `src/http.ts`. The logged-in user is then in `res.locals.user`,
   and you pass it as the first argument to the tigress-db services:
   ```ts
   router.post('/homework/:assignmentId', requireUser, async (req, res) => {
     res.json(await submitHomework(res.locals.user, req.params.assignmentId, String(req.body.answer ?? '')));
   });
   ```
3. Mount it in `src/server.ts` next to `app.use('/api', pagesRouter)`.
4. Thrown `AppError`s are turned into `{ code, message }` responses automatically (Express 5 catches errors
   in async routes), so routes don't need try/catch.
5. For a new page, add the HTML file to `frontend/` and a route in `server.ts` like the `/student` one.
   Reuse `frontend/js/api.js` (`api()` for requests, `showAlert()` for errors), `js/layout.js` (header with
   name and logout, subject icons, dates) and `css/styles.css` (cards, badges, buttons).

## Structure

```
backend/src/server.ts       app setup, page routes, static files
backend/src/env.ts          loads tigress-db/.env (first import)
backend/src/http.ts         session cookie, requireUser middleware, error handler
backend/src/routes/auth.ts  sign-up / login / logout / me / countries
backend/src/routes/pages.ts student page, schedule and teacher page data
frontend/css/styles.css     shared styles
frontend/js/api.js          fetch helper, alerts, password toggle, country names
frontend/js/layout.js       header (name, logout), subject icons, dates for the student / teacher pages
```
