
-- A tiny routing database to know where live the account with this e-mail (in which regional db)
--
-- It stores NO personal data: the e-mail is kept only as an HMAC-SHA256
-- All profile data, submissions and grades live in the user's home region

CREATE TABLE IF NOT EXISTS region (
    region_code  TEXT PRIMARY KEY,           -- 'eu', 'asia', 'me'
    name         TEXT NOT NULL
);

-- One row per account in the whole system.
CREATE TABLE IF NOT EXISTS user_directory (
    email_lookup  TEXT PRIMARY KEY,          -- hex HMAC-SHA256 of the normalised e-mail
    user_id       UUID NOT NULL UNIQUE,      -- same id as app_user.user_id in the regional DB
    region_code   TEXT NOT NULL REFERENCES region (region_code),
    -- 'pending' while the regional insert is in progress, 'active' once it succeeded.
    status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_directory_region_idx ON user_directory (region_code);
