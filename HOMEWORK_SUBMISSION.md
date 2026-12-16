# Student Homework Submission Feature (Scenario 1: Writing & Reading Data)

This document describes the student homework submission feature implemented for the Tigress Academy distributed database prototype.

## Scope

Students can:
1. **Submit homework** (write data) to their home-region PostgreSQL database.
2. **View their past submissions** (read data) with status, submission date, and grade.

## Technologies Used

- TypeScript
- Node.js (Express)
- PostgreSQL 17
- SQL (with hash partitioning for submissions)
- React + Vite (frontend)

## Architecture Overview
Frontend (StudentHome.jsx)
│
▼
Backend HTTP API (Express)
POST /api/assignments/:id/submit -> submitHomework()
GET /api/homework/submissions -> listMySubmissions()
│
▼
tigress-db services (homeworkService.ts)
│
▼
Repositories (submissionRepository.ts) -> PostgreSQL (student's home region)


- Each student's submissions live in their **home-region database** (`tigress_eu`, `tigress_asia`, or `tigress_me`).
- Personal records are owner-scoped: a student can only read/write their own submissions.

## Backend Changes

### 1. POST — Submit Homework
- Route: `POST /api/assignments/:id/submit`
- Calls `submitHomework(actor, assignmentId, answer)` in `tigress-db`.
- Runs in one transaction in the student's home region:
  - checks enrolment and deadline,
  - locks the student's existing submission (`FOR UPDATE`) to prevent duplicates,
  - inserts or updates the submission row (hash partitioned by `user_id`).

### 2. GET — Past Submissions
- Route: `GET /api/homework/submissions` (authenticated, student role only)
- Calls `listMySubmissions(actor)` from `tigress-db`.
- Implemented in `submissionRepository.ts` as an owner-scoped query:
  - filters by the authenticated student's ID,
  - excludes drafts,
  - orders newest first,
  - uses `DISTINCT ON` to return the latest state per assignment/submission (with SQL alias fix).
- Returns saved submission records: status, submitted date, grade/score, feedback.

## Frontend Changes

### `frontend/src/StudentHome.jsx`
- Homework submission form (existing write surface) to submit answers.
- Compact **past-submissions table** showing:
  - Status (e.g. submitted / reviewed)
  - Date
  - Grade

### `frontend/src/styles.css`
- Styling for the submissions history table.

## Database Verification

- `npm run db:setup` and `npm run db:seed` were run in `tigress-db`.
- Seeded accounts (e.g. `aino.nieminen.fi0@example.com` / `Password123!`) exist in `tigress_eu`.
- `npm run demo:homework` verifies the full flow:
  - student submits homework,
  - record is saved in PostgreSQL (hash-partitioned submission table),
  - read-back confirms ID and answer were stored,
  - teacher review and grading continue to work.

Example output from `demo:homework`:
status "submitted", stored in region "me", submission 7e25e499-ff71-4d37-a78c-cc3e63736959
database read-back confirmed: 7e25e499-ff71-4d37-a78c-cc3e63736959


## Input / Output Contracts

### POST `/api/assignments/:id/submit`
**Input (JSON body):**
```json
{
  "answer": "string"
}

Output (JSON):
{
  "submissionId": "uuid",
  "status": "submitted | draft",
  "submittedAt": "timestamp"
}

GET /api/homework/submissions
Input: Authenticated session (cookie/token). No body.
Output (JSON):
{
  "submissions": [
    {
      "submissionId": "uuid",
      "assignmentId": "string",
      "status": "submitted | reviewed",
      "submittedAt": "timestamp",
      "score": 8,
      "feedback": "string"
    }
  ]
}

(Input/output comments are also added directly in the submission code files.)

Verification Checklist
☑ Backend POST route wired to submitHomework
☑ Backend GET route for student's past submissions (authenticated, owner-scoped)
☑ Repository query excludes drafts, newest first, home-region DB
☑ Frontend homework form + past-submissions table (status, date, grade)
☑ Database save/read verified (npm run demo:homework)
☑ Input/output comments in submission code
☑ npm run typecheck passes
☑ npm run build passes