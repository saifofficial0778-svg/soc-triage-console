ALTER TABLE investigation_queue ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0
  CHECK (retry_count BETWEEN 0 AND 3);
ALTER TABLE investigation_queue ADD COLUMN next_retry_at INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER cancel_pending_investigation AFTER UPDATE OF human_verdict ON cases
WHEN NEW.human_verdict IS NOT NULL
BEGIN
  DELETE FROM investigation_queue WHERE alert_id=NEW.alert_id AND owner IS NULL;
END;
