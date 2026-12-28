-- Capture only new detections, in the same transaction as their evidence.
CREATE TABLE investigation_queue (
  alert_id INTEGER PRIMARY KEY REFERENCES alerts(id) ON DELETE CASCADE,
  owner TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TRIGGER queue_new_alert AFTER INSERT ON alerts
BEGIN
  INSERT INTO investigation_queue(alert_id) VALUES(NEW.id);
END;
