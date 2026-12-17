# Tigress Academy

| Folder | What |
|---|---|
| [`tigress-db/`](tigress-db/README.md) | PostgreSQL databases (global directory + one per region) and the data-access layer |
| [`backend/`](backend/README.md) | Express API; also serves the pages |
| `frontend/` | Pages: login, sign-up, student, teacher, homework, homework review (plain HTML/CSS/JS) |

## Quick start

```bash
cd tigress-db && npm install && cp .env.example .env   # edit PGUSER / PGPASSWORD in .env
npm run db:reset && npm run db:seed
cd ../backend && npm install && npm start               # http://localhost:3000
```

Seeded accounts use the password `Password123!`. Demo pair sharing the course English 8:
`john.smith@tigress.example` (student) and `emily.thompson@tigress.example` (teacher).

We chose scenarios that show the distributed database:

1. **Sign-up and login**: the account is created in, and found in, the right region.
2. **Homework**: a student in Asia submits, a teacher in Europe grades, and the grade is stored in Asia.
3. **Replication**: a teacher in Europe renames a lesson, and a student in Asia sees it a few seconds later.
