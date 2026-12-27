CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE CHECK (length(trim(username)) > 0),
  password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
  role TEXT NOT NULL DEFAULT 'analyst' CHECK (role IN ('analyst','admin'))
) STRICT;

CREATE TABLE cases (
  id INTEGER PRIMARY KEY,
  alert_id INTEGER NOT NULL UNIQUE REFERENCES alerts(id),
  assigned_to INTEGER REFERENCES users(id),
  created_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'untriaged'
    CHECK (status IN ('untriaged','in_review','reviewed','closed')),
  ai_verdict TEXT CHECK (ai_verdict IN ('true_positive','false_positive','uncertain')),
  confidence REAL CHECK (confidence BETWEEN 0 AND 1),
  human_verdict TEXT CHECK (human_verdict IN ('true_positive','false_positive','uncertain')),
  decided_by INTEGER REFERENCES users(id),
  decided_at_ms INTEGER,
  decision_reason TEXT,
  close_reason TEXT,
  CHECK ((ai_verdict IS NULL) = (confidence IS NULL)),
  CHECK (status <> 'untriaged' OR ai_verdict IS NULL),
  CHECK ((status IN ('reviewed','closed')) = (human_verdict IS NOT NULL)),
  CHECK ((human_verdict IS NULL) = (decided_by IS NULL)),
  CHECK ((human_verdict IS NULL) = (decided_at_ms IS NULL)),
  CHECK (status <> 'closed' OR length(trim(coalesce(close_reason,''))) > 0),
  CHECK (human_verdict IS NULL OR human_verdict IS ai_verdict
         OR length(trim(coalesce(decision_reason,''))) > 0)
) STRICT;

CREATE TABLE case_history (
  id INTEGER PRIMARY KEY,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN
    ('created','assigned','commented','accepted','overridden','decided','closed')),
  occurred_at_ms INTEGER NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  note TEXT,
  CHECK (action = 'created' OR actor_id IS NOT NULL),
  CHECK (action NOT IN ('commented','overridden','closed')
         OR length(trim(coalesce(note,''))) > 0)
) STRICT;
CREATE INDEX history_by_case ON case_history(case_id, occurred_at_ms, id);

-- Capture a human decision in the same transaction as the case update.
CREATE TRIGGER record_decision AFTER UPDATE OF human_verdict ON cases
WHEN NEW.human_verdict IS NOT NULL AND OLD.human_verdict IS NOT NEW.human_verdict
BEGIN
  INSERT INTO case_history
    (case_id, actor_id, action, occurred_at_ms, previous_value, new_value, note)
  VALUES (NEW.id, NEW.decided_by,
    CASE WHEN NEW.ai_verdict IS NULL THEN 'decided'
         WHEN NEW.human_verdict = NEW.ai_verdict THEN 'accepted'
         ELSE 'overridden' END,
    NEW.decided_at_ms, coalesce(OLD.human_verdict, NEW.ai_verdict),
    NEW.human_verdict, NEW.decision_reason);
END;

CREATE TABLE case_evidence (
  case_id INTEGER NOT NULL REFERENCES cases(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  PRIMARY KEY (case_id, event_id)
) STRICT;
