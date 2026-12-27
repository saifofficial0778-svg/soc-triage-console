-- Preserve earlier event IDs and allow legacy rows without import metadata.
ALTER TABLE events ADD COLUMN source_hash TEXT;
ALTER TABLE events ADD COLUMN source_position INTEGER CHECK (source_position >= 1);
CREATE UNIQUE INDEX event_source_record ON events(platform, source_hash, source_position);
