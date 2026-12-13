# Tigress Academy

| Folder | What |
|---|---|
| [`tigress-db/`](tigress-db/README.md) | PostgreSQL databases (global directory + one per region) and the data-access layer |
| [`backend/`](backend/README.md) | Express API; also serves the pages |
| `frontend/` | Pages: login, sign-up, home (plain HTML/CSS/JS) |

## Quick start

```bash
cd tigress-db && npm install && cp .env.example .env   # edit PGUSER / PGPASSWORD in .env
npm run db:reset && npm run db:seed
cd ../backend && npm install && npm start               # http://localhost:3000
```

Seeded accounts use the password `Password123!`, e.g. `noor.saleh.iq0@example.com` (student).
