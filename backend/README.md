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

Try it with a seeded account: `noor.saleh.iq0@example.com` / `Password123!` (student, Middle East).

## Pages

| URL | File | What it does |
|---|---|---|
| `/login` | `frontend/login.html`, `js/login.js` | Login (design Figure 1): role, e-mail, password, keep me signed in |
| `/signup` | `frontend/signup.html`, `js/signup.js` | Sign-up; shows live which regional database will store the account |
| `/home` | `frontend/home.html`, `js/home.js` | After login: who is logged in, where they are stored, logout. Placeholder for the student / teacher pages |

`/login` and `/signup` redirect to `/home` when already logged in; `/home` redirects to `/login` when not.
"Forgot password" and "Continue with Google" are shown as in the design but are not part of the prototype.

## API

| Method and path | Body | Response |
|---|---|---|
| `GET /api/auth/countries` | | `[{ code: 'FI', region: 'eu', regionName: 'Europe' }, ...]` |
| `POST /api/auth/signup` | `{ role, name, surname, email, password, country, birthDate?, gender?, preferredLanguage?, timezone? }` | `201 { user }` + session cookie |
| `POST /api/auth/login` | `{ role, email, password, keepSignedIn }` | `{ user }` + session cookie |
| `POST /api/auth/logout` | | `204`, cookie removed |
| `GET /api/auth/me` | | `{ user }` or `401` |

`user` = `{ userId, role, name, surname, email, country, homeRegion, preferredLanguage, timezone }`.

Errors are always `{ code, message }`, with the status from tigress-db's `HTTP_STATUS`, e.g.
`400 VALIDATION`, `401 INVALID_CREDENTIALS`, `403 WRONG_ROLE`, `409 EMAIL_TAKEN`, `503 DB_UNAVAILABLE`,
and `401 NOT_LOGGED_IN` when a protected route has no valid session.

### Sessions
The session token (`<region>.<random>`) is stored in the HttpOnly cookie `tigress_session`, so page scripts
cannot read it. With "keep me signed in" the cookie lasts 30 days, otherwise until the browser closes
(the session itself expires after 12 h). Because the token starts with the region, every later request
goes straight to the user's regional database without asking the directory.

## Adding your routes (student page, homework, ...)

1. Create `src/routes/<feature>.ts` with an Express `Router`.
2. Protect routes with `requireUser` from `src/http.ts`. The logged-in user is then in `res.locals.user`,
   and you pass it as the first argument to the tigress-db services:
   ```ts
   router.get('/page', requireUser, async (_req, res) => {
     res.json(await getStudentPage(res.locals.user));
   });
   ```
3. Mount it in `src/server.ts` next to `app.use('/api/auth', authRouter)`.
4. Thrown `AppError`s are turned into `{ code, message }` responses automatically (Express 5 catches errors
   in async routes), so routes don't need try/catch.
5. For a new page, add the HTML file to `frontend/` and a route in `server.ts` like the `/home` one.
   Reuse `frontend/js/api.js` (`api()` for requests, `showAlert()` for errors) and `css/styles.css`.

## Structure

```
backend/src/server.ts       app setup, page routes, static files
backend/src/env.ts          loads tigress-db/.env (first import)
backend/src/http.ts         session cookie, requireUser middleware, error handler
backend/src/routes/auth.ts  sign-up / login / logout / me / countries
frontend/css/styles.css     shared styles
frontend/js/api.js          fetch helper, alerts, password toggle, country names
```
