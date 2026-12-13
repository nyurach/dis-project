# Tigress Academy: distributed databases and data-access layer

PostgreSQL databases plus a TypeScript data-access layer (repositories + services) for the Tigress Academy prototype.
The backend (HTTP API) and frontend should call the functions exported from `src/index.ts`.

Implemented features: **sign-up, login, the student page, the teacher page, submitting homework (student) and
checking homework (teacher)**. Courses, curricula, learning materials and the AI-checking fields exist in the
schema and are filled with mock data, but there is no code for creating courses or grading with AI.

```
 frontend  ──►  backend (HTTP routes)  ──►  tigress-db services  ──►  repositories (SQL)  ──►  databases
                                            src/services/            src/repositories/

 tigress_directory   global routing DB: HMAC(e-mail) -> user id, home region   (no personal data)
 tigress_eu          Europe       (FI, DE, FR, ES, UA, ... and default for unmapped countries)
 tigress_asia        Asia         (AF, IN, PK, BD, ...)
 tigress_me          Middle East  (IQ, SY, LB, JO, ...)
```

## Setup

1. Install **PostgreSQL** (14 or newer) and **Node.js** (20 or newer).
2. In this folder:
   ```bash
   npm install
   cp .env.example .env      # Windows: copy .env.example .env
   ```
   Edit `.env` so `PGUSER` / `PGPASSWORD` match your PostgreSQL.
3. Create the databases and fill them with mock data:
   ```bash
   npm run db:reset          # (re)creates the 4 databases and applies sql/ files - deletes data!
   npm run db:seed           # see "Mock data" below
   npm run db:stats          # what is stored where
   ```

All seeded accounts have the password `Password123!`.

**Demo pair** (they share the course *English 8*, use them to show the homework flow end to end):

| Account | Who | State |
|---|---|---|
| `john.smith@tigress.example` | student, Afghanistan (asia), grade 8 | English 8: lesson 1 graded, lesson 2 handed in and waiting for the teacher, lessons 3–6 not started |
| `emily.thompson@tigress.example` | teacher, Germany (eu), teaches English 8 | reviews English 8 homework from students of all regions, John's included (cross-region) |

Other examples: `aino.nieminen.fi0@example.com` (student, eu), `mariam.karimi.af0@example.com` (student, asia),
`noor.saleh.iq0@example.com` (student, me), `admin.eu@tigress.example`, `it@tigress.example`.

| Command | What it does |
|---|---|
| `npm run db:setup` | Creates missing databases, applies new SQL files (keeps data) |
| `npm run db:reset` | Drops and recreates all project databases (**deletes data**) |
| `npm run db:seed` | Mock data (refuses if courses already exist) |
| `npm run db:stats` | Row counts per region and hash partition, global directory |
| `npm run demo` | Scenario: sign-up and login with region routing |
| `npm run demo:homework` | Scenario: student page, submit homework, teacher page, cross-region review and grading |
| `npm run typecheck` | TypeScript type check |

To look inside a region: `psql -d tigress_asia -c "SELECT name, surname, country FROM app_user LIMIT 10;"`

## Mock data

- **266 users**: 208 students + 52 teachers from 13 countries (FI, DE, FR, ES, UA, AF, IN, PK, BD, IQ, SY, LB, JO),
  1 administrator per region, 1 IT staff member, and the demo pair above. They are created with the real
  `registerUser`, so each one is stored in their home region
- **30 courses** (6 subjects × grades 5–9) with 6 lessons, ~24 materials and 6 assignments each, and
  **5 curricula** (one per grade). This catalogue is written straight into every region (`scripts/fixtures.ts`)
- **Weekly timetable** (`course_timetable`, also in every region): Monday–Friday, five classes a day per grade
  at 10:00, 11:00, 12:00, 14:00 and 16:00 (45 min) in the school time zone of the grade's region
  (eu: Europe/Berlin, asia: Asia/Kolkata, me: Asia/Amman)
- **~3,800 completed lessons, ~3,400 submissions, ~330 drafts, ~1,000 teacher grades**, spread over the
  3 regions and the 4 hash partitions of each. Submissions and teacher grades go through the real
  `submitHomework` and `gradeSubmission`. Tasks marked `ai` get a stored mock grade (data only)

## Scenarios and data flow

### 1. Sign-up and login (`authService.ts`)
- **Sign-up**: pick the home region from the country → reserve the e-mail in the directory (`pending`, the primary
  key guarantees global uniqueness) → insert the user in the home region; if that fails, delete the reservation
  (compensation, since one transaction cannot span two databases) → mark `active`. Stale `pending` entries from
  crashes are repaired by `cleanupStaleReservations()` (the backend should call it every few minutes).
- **Login**: directory lookup → load and verify the user in the home region → check the chosen role → create a
  session in the home region. The token looks like `asia.<random>`, so later requests go straight to the
  right region. If the directory is down, all regions are asked in parallel.

### 2. Student page (`studentService.ts`): reads only the home region
`getStudentPage(student)` returns the profile, enrolments, progress per course (lessons done, homework handed in,
average %) and every homework task with the student's own status, score and feedback. Personal records live
in the home region and so does a full copy of the catalogue, so the page never needs another database.

`getStudentSchedule(student, date?)` returns the student's classes on one day (design Figure 2, "Your schedule"),
also from the home region. Only the weekly pattern is stored; the classes of a day are generated from it in SQL
(`generate_series` over the days, converted from the course's time zone), so the schedule never runs out. The
day is counted in the student's own time zone, and each class shows the student's next lesson in that course.

### 3. Submitting homework (`homeworkService.ts`)
`submitHomework(student, assignmentId, answer)` runs in one transaction in the student's home region:
check enrolment and deadline, lock the student's existing submission (`FOR UPDATE`) so double clicks can't
create two, then insert it or update it (a draft, or an answer not graded yet). The row goes into one of the 4
hash partitions of `submission` (by `user_id`). `getMySubmission` returns it with its grade.

### 4. Teacher page and checking homework (`teacherService.ts`, `homeworkService.ts`)
- `getTeacherPage(teacher)` returns the profile and the teacher's courses (home region) with how many
  submissions wait for a grade.
- `listSubmissionsForReview(teacher, { filter, search })` returns the submissions themselves.
- Both are **scatter-gather** queries: the teacher's students live in all regions, so every region is asked
  in parallel and the results merged. An unreachable region is listed in `unavailableRegions` instead of
  failing the page.
- `getSubmissionForReview(teacher, item.region, id)` opens one submission with the student's earlier graded work.
- `gradeSubmission(teacher, item.region, id, { score, feedback })` locks the submission and writes the grade
  into the **student's** region. Regrading is allowed; the student can no longer change a graded answer.

## Using it from the backend

```ts
import {
  login, getUserBySessionToken, getStudentPage, submitHomework, listSubmissionsForReview, gradeSubmission,
  AppError, HTTP_STATUS,
} from '../tigress-db/src/index.js';

// Login page
const { sessionToken, user } = await login({ email, password, role: 'student', keepSignedIn: true });

// Every later request: resolve the token to the logged-in user ("actor")
const actor = await getUserBySessionToken(tokenFromCookie);   // null -> 401

// Services take the actor first and check its role themselves
const studentPage = await getStudentPage(actor);              // or getTeacherPage(actor)
const result = await submitHomework(actor, assignmentId, answerText);
const { items, unavailableRegions } = await listSubmissionsForReview(actor, { filter: 'to_review', search: 'Noor' });
await gradeSubmission(actor, items[0].region, items[0].submissionId, { score: 17, feedback: 'Good work' });

// Error handling: every expected error is an AppError with a stable code
try { /* ... */ } catch (err) {
  if (err instanceof AppError) res.status(HTTP_STATUS[err.code]).json({ code: err.code, message: err.message });
  else throw err;
}
```

| Function | Who | What |
|---|---|---|
| `registerUser`, `login`, `getUserBySessionToken`, `logout` | anyone | sign-up, login, sessions |
| `getStudentPage`, `getStudentSchedule` | student | student page, classes of one day |
| `submitHomework`, `getMySubmission` | student | hand in homework, see the result |
| `getTeacherPage` | teacher | teacher page |
| `listSubmissionsForReview`, `getSubmissionForReview`, `gradeSubmission` | teacher | check homework from all regions |
| `cleanupStaleReservations` | system | repair half-finished sign-ups |

Error codes → HTTP: `VALIDATION` 400, `INVALID_CREDENTIALS` 401, `WRONG_ROLE`/`FORBIDDEN`/`NOT_ENROLLED` 403,
`NOT_FOUND` 404, `EMAIL_TAKEN`/`CONFLICT`/`DEADLINE_PASSED` 409, `DB_UNAVAILABLE` 503.

## Project structure

```
sql/directory/                 schema of the global  DB
sql/regional/001_schema.sql    users, student records
sql/regional/002_roles.sql     role reference data
sql/regional/003_timetable.sql weekly class times of courses (catalogue, for the schedule)
src/config.ts                  regions, country -> region map, connection settings
src/db/                        connection pools, transactions, region router
src/auth/                      password hashing (scrypt), e-mail lookup key (HMAC), session tokens
src/repositories/              SQL only: directory, users, sessions, catalogue (read-only), student page, submissions
src/services/                  auth, student page, teacher page, homework: rules, roles, transactions, cross-region logic
src/index.ts                   public API for the backend
scripts/                       setup, seed (+ fixtures.ts: catalogue rows into every region), stats, demos
```

## Third-party libraries
- [node-postgres (`pg`)](https://node-postgres.com/), PostgreSQL client, MIT
- [dotenv](https://github.com/motdotla/dotenv), loads `.env`, BSD-2-Clause
- [tsx](https://github.com/privatenumber/tsx), runs TypeScript directly, MIT
- [TypeScript](https://www.typescriptlang.org/), Apache-2.0

Password hashing (scrypt), HMAC and random tokens use Node's built-in `crypto` module. The seeded
random generator in `scripts/seed.ts` is the public-domain *mulberry32* algorithm.
