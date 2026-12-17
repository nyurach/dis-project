-- =============================================================================
-- ADDED: asynchronous (lazy) replication of the catalogue between regions
-- (design section 6, "Replication of data").
--
-- Primary copy: a course or curriculum is changed only in its publishing region.
-- The same transaction adds a row to catalogue_change there. The replicator
-- (src/services/replicationService.ts) later copies it to the other regions.
-- =============================================================================

-- Changes published in THIS region, in commit order. A row says only WHAT changed;
-- the replicator copies the current content of that course or curriculum.
CREATE TABLE IF NOT EXISTS catalogue_change (
    change_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entity       TEXT NOT NULL CHECK (entity IN ('course', 'curriculum')),
    entity_id    UUID NOT NULL,
    version      INTEGER NOT NULL,
    changed_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- How far THIS region has copied the change log of each other region. Updated in the
-- same transaction as the copied rows, so after a crash nothing is lost or repeated.
CREATE TABLE IF NOT EXISTS replication_position (
    source_region   TEXT PRIMARY KEY,
    last_change_id  BIGINT NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
