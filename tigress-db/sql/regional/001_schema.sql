-- =============================================================================
-- Regional database schema (applied to EVERY regional DB: eu, asia, me).
--
-- Follows the conceptual schema in the design document (Figure 9). Tables fall
-- into two groups that are distributed differently (design section 6):
--
--   PERSONAL DATA  - horizontally fragmented by home region: a row exists only
--                    in the region of the user it belongs to.
--                    app_user, user_session, enrolment, lesson_progress,
--                    submission, assignment_submission, submission_result
--
--   CATALOGUE      - fully replicated: every region holds a copy of the same rows
--                    (same ids), so students and teachers read it from their home
--                    region. publishing_region / version record where a course was
--                    published; editing courses is not part of this prototype (the
--                    data comes from `npm run db:seed`).
--                    curriculum, course, lesson, material, assignment + link tables
--
-- Additions to Figure 9 (marked "ADDED" below) are technical columns needed to
-- make the prototype work: versions, ordering, sessions, progress.
-- =============================================================================

-- ----------------------------------------------------------------- users ---

CREATE TABLE IF NOT EXISTS role (
    role_id  SMALLINT PRIMARY KEY,
    name     TEXT NOT NULL UNIQUE           -- student, teacher, administrator, it_staff
);

CREATE TABLE IF NOT EXISTS app_user (
    user_id             UUID PRIMARY KEY,
    role_id             SMALLINT NOT NULL REFERENCES role (role_id),
    name                TEXT NOT NULL,
    surname             TEXT NOT NULL,
    birth_date          DATE,
    gender              TEXT,
    country             CHAR(2) NOT NULL,
    preferred_language  TEXT NOT NULL DEFAULT 'en',   -- e.g. 'en', 'fa', 'ar', 'hi'
    timezone            TEXT NOT NULL DEFAULT 'UTC',
    phone_number        TEXT,
    email               TEXT NOT NULL,
    password_hash       TEXT NOT NULL,
    home_region         TEXT NOT NULL,                -- ADDED: fragment this row belongs to
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at       TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS app_user_email_uq ON app_user (email);
CREATE INDEX IF NOT EXISTS app_user_role_idx ON app_user (role_id);

-- ADDED: login sessions (only a SHA-256 of the token is stored).
CREATE TABLE IF NOT EXISTS user_session (
    token_hash   TEXT PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ NOT NULL,
    revoked_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS user_session_user_idx ON user_session (user_id);

-- ------------------------------------------------------------- catalogue ---
-- Every catalogue row carries the region where it was published. Teacher ids
-- have no FK because the teacher's user row may live in another region.

CREATE TABLE IF NOT EXISTS curriculum (
    curriculum_id      UUID PRIMARY KEY,
    grade              SMALLINT NOT NULL CHECK (grade BETWEEN 1 AND 12),
    version            INTEGER NOT NULL DEFAULT 1,
    publishing_region  TEXT NOT NULL,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS course (
    course_id          UUID PRIMARY KEY,
    title              TEXT NOT NULL,
    description        TEXT,
    teacher_id         UUID NOT NULL,           -- no FK: teacher may be in another region
    teacher_name       TEXT NOT NULL,           -- ADDED: copied so other regions can show it without a cross-region join
    publishing_region  TEXT NOT NULL,
    version            INTEGER NOT NULL DEFAULT 1,   -- ADDED: catalogue version (for keeping copies in sync)
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS course_teacher_idx ON course (teacher_id);

CREATE TABLE IF NOT EXISTS curriculum_course (
    curriculum_id  UUID NOT NULL REFERENCES curriculum (curriculum_id) ON DELETE CASCADE,
    course_id      UUID NOT NULL REFERENCES course (course_id) ON DELETE CASCADE,
    PRIMARY KEY (curriculum_id, course_id)
);

CREATE TABLE IF NOT EXISTS lesson (
    lesson_id  UUID PRIMARY KEY,
    title      TEXT NOT NULL,
    version    INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS course_lesson (
    course_id  UUID NOT NULL REFERENCES course (course_id) ON DELETE CASCADE,
    lesson_id  UUID NOT NULL REFERENCES lesson (lesson_id) ON DELETE CASCADE,
    position   SMALLINT NOT NULL DEFAULT 1,     -- ADDED: order of lessons in the course
    PRIMARY KEY (course_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS course_lesson_lesson_idx ON course_lesson (lesson_id);

-- Files themselves live in object storage; the DB keeps only metadata (design section 6).
CREATE TABLE IF NOT EXISTS material (
    material_id  UUID PRIMARY KEY,
    format       TEXT NOT NULL CHECK (format IN ('pdf', 'mp3', 'mp4', 'text')),
    language     TEXT NOT NULL,
    size_bytes   BIGINT NOT NULL CHECK (size_bytes >= 0),
    storage_url  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lesson_material (
    lesson_id    UUID NOT NULL REFERENCES lesson (lesson_id) ON DELETE CASCADE,
    material_id  UUID NOT NULL REFERENCES material (material_id) ON DELETE CASCADE,
    PRIMARY KEY (lesson_id, material_id)
);

CREATE TABLE IF NOT EXISTS assignment (
    assignment_id  UUID PRIMARY KEY,
    instructions   TEXT NOT NULL,
    deadline       TIMESTAMPTZ,
    max_score      NUMERIC(6,2) NOT NULL CHECK (max_score > 0),
    checking_mode  TEXT NOT NULL CHECK (checking_mode IN ('ai', 'teacher')),
    answer_key     TEXT[],                      -- ADDED: key points for AI checking (data only, not used yet)
    version        INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS lesson_assignment (
    lesson_id      UUID NOT NULL REFERENCES lesson (lesson_id) ON DELETE CASCADE,
    assignment_id  UUID NOT NULL REFERENCES assignment (assignment_id) ON DELETE CASCADE,
    PRIMARY KEY (lesson_id, assignment_id)
);

CREATE INDEX IF NOT EXISTS lesson_assignment_assignment_idx ON lesson_assignment (assignment_id);

-- ---------------------------------------------- student records (personal) ---

CREATE TABLE IF NOT EXISTS enrolment (
    curriculum_id  UUID NOT NULL REFERENCES curriculum (curriculum_id),
    user_id        UUID NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'withdrawn')),
    enrolled_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (curriculum_id, user_id)
);

CREATE INDEX IF NOT EXISTS enrolment_user_idx ON enrolment (user_id);

-- ADDED: "completed lessons" shown on the student account page (Figure 2).
CREATE TABLE IF NOT EXISTS lesson_progress (
    user_id       UUID NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    lesson_id     UUID NOT NULL REFERENCES lesson (lesson_id),
    completed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS submission_result (
    result_id   UUID PRIMARY KEY,
    score       NUMERIC(6,2) CHECK (score >= 0),
    feedback    TEXT,
    date        TIMESTAMPTZ NOT NULL DEFAULT now(),
    teacher_id  UUID                            -- NULL when graded by AI; no FK (teacher may be in another region)
);

-- Design section 6: "If a regional database becomes too large, its student
-- records can be further partitioned using a hash of the student ID."
-- The submission table (the largest one) is therefore hash-partitioned by user_id
-- into 4 partitions inside each region. The partition key has to be part of the
-- primary key, hence PRIMARY KEY (submission_id, user_id).
CREATE TABLE IF NOT EXISTS submission (
    submission_id  UUID NOT NULL,
    answer         TEXT,
    submitted_at   TIMESTAMPTZ,                 -- NULL while it is only a draft
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    status         TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft', 'submitted', 'reviewed')),
    user_id        UUID NOT NULL REFERENCES app_user (user_id) ON DELETE CASCADE,
    result_id      UUID REFERENCES submission_result (result_id),
    PRIMARY KEY (submission_id, user_id)
) PARTITION BY HASH (user_id);

CREATE TABLE IF NOT EXISTS submission_p0 PARTITION OF submission FOR VALUES WITH (MODULUS 4, REMAINDER 0);
CREATE TABLE IF NOT EXISTS submission_p1 PARTITION OF submission FOR VALUES WITH (MODULUS 4, REMAINDER 1);
CREATE TABLE IF NOT EXISTS submission_p2 PARTITION OF submission FOR VALUES WITH (MODULUS 4, REMAINDER 2);
CREATE TABLE IF NOT EXISTS submission_p3 PARTITION OF submission FOR VALUES WITH (MODULUS 4, REMAINDER 3);

CREATE INDEX IF NOT EXISTS submission_user_status_idx ON submission (user_id, status);

-- Link table from Figure 9. user_id is ADDED because the referenced submission
-- key is (submission_id, user_id); it also enforces one submission per student
-- per assignment.
CREATE TABLE IF NOT EXISTS assignment_submission (
    assignment_id  UUID NOT NULL REFERENCES assignment (assignment_id),
    submission_id  UUID NOT NULL,
    user_id        UUID NOT NULL,
    PRIMARY KEY (assignment_id, submission_id),
    UNIQUE (assignment_id, user_id),
    FOREIGN KEY (submission_id, user_id) REFERENCES submission (submission_id, user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS assignment_submission_submission_idx ON assignment_submission (submission_id);
