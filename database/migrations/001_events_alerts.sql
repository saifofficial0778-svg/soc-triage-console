-- Store timestamps as UTC Unix milliseconds for time-window searches.
CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  occurred_at_ms INTEGER NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('linux', 'windows')),
  host TEXT NOT NULL,
  event_type TEXT NOT NULL,
  username TEXT,
  source_ip TEXT,
  process_id INTEGER,
  parent_process_id INTEGER,
  command_line TEXT,
  source_file TEXT NOT NULL,
  line_number INTEGER NOT NULL CHECK (line_number >= 1),
  raw_log TEXT NOT NULL CHECK (length(raw_log) > 0)
) STRICT;

CREATE INDEX events_by_host_time ON events(host, occurred_at_ms);
CREATE INDEX events_by_ip_time ON events(source_ip, occurred_at_ms);

CREATE TABLE alerts (
  id INTEGER PRIMARY KEY,
  rule_id TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  detected_at_ms INTEGER NOT NULL
) STRICT;

CREATE INDEX alerts_by_time ON alerts(detected_at_ms DESC);

-- Only the pair must be unique. Both IDs can repeat independently.
CREATE TABLE alert_events (
  alert_id INTEGER NOT NULL REFERENCES alerts(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  PRIMARY KEY (alert_id, event_id)
) STRICT;

CREATE INDEX links_by_event ON alert_events(event_id);
