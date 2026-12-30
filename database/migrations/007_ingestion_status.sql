-- A single snapshot of the last committed ingestion batch, including duplicate-only batches.
CREATE TABLE ingestion_status (
  id INTEGER PRIMARY KEY CHECK (id=1),
  imported_at_ms INTEGER NOT NULL,
  inserted INTEGER NOT NULL CHECK (inserted>=0),
  skipped INTEGER NOT NULL CHECK (skipped>=0)
) STRICT;
