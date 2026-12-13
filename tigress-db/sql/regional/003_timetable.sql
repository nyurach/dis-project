-- =============================================================================
-- ADDED: weekly class times of a course, for "Your schedule" on the student
-- account page (design section 3.2, Figure 2).
--
-- CATALOGUE data: fully replicated like the course itself (same rows in every
-- region), so a student's schedule is read from their home region only.
--
-- Only the weekly pattern is stored ("English 8: Monday 10:00, 45 min"). The
-- classes of a given day are calculated from it, so the schedule never runs out.
-- start_time is local time in `timezone` (the school time zone of the course);
-- the page shows every class in the student's own time zone.
-- =============================================================================

CREATE TABLE IF NOT EXISTS course_timetable (
    course_id         UUID NOT NULL REFERENCES course (course_id) ON DELETE CASCADE,
    weekday           SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- ISO: 1 = Monday ... 7 = Sunday
    start_time        TIME NOT NULL,
    duration_minutes  SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
    timezone          TEXT NOT NULL,                                       -- IANA, e.g. 'Europe/Berlin'
    PRIMARY KEY (course_id, weekday, start_time)
);
