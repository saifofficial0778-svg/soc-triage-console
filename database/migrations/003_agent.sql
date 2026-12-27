-- Each attempt gets its own row, including retries after model failures.
CREATE TABLE agent_runs (
  id INTEGER PRIMARY KEY,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  model TEXT NOT NULL CHECK (length(trim(model)) > 0),
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running','completed','failed','timed_out')),
  started_at_ms INTEGER NOT NULL,
  finished_at_ms INTEGER CHECK (finished_at_ms >= started_at_ms),
  duration_ms INTEGER GENERATED ALWAYS AS (finished_at_ms - started_at_ms) VIRTUAL,
  input_tokens INTEGER CHECK (input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens >= 0),
  error_message TEXT,
  CHECK ((status = 'running') = (finished_at_ms IS NULL)),
  CHECK (CASE WHEN status IN ('failed','timed_out')
    THEN length(trim(coalesce(error_message,''))) > 0
    ELSE error_message IS NULL END)
) STRICT;

CREATE INDEX runs_by_case ON agent_runs(case_id, started_at_ms, id);

-- Step numbers are local to a run. A retry starts its own sequence.
CREATE TABLE agent_trace_steps (
  run_id INTEGER NOT NULL REFERENCES agent_runs(id),
  step_no INTEGER NOT NULL CHECK (step_no >= 1),
  kind TEXT NOT NULL CHECK (kind IN
    ('prompt','model_response','tool_call','tool_result','verdict','error')),
  occurred_at_ms INTEGER NOT NULL,
  tool_name TEXT,
  content TEXT NOT NULL CHECK (length(trim(content)) > 0),
  duration_ms INTEGER CHECK (duration_ms >= 0),
  input_tokens INTEGER CHECK (input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens >= 0),
  PRIMARY KEY (run_id, step_no),
  CHECK (kind NOT IN ('tool_call','tool_result')
    OR length(trim(coalesce(tool_name,''))) > 0)
) STRICT;

-- Local reference data, independent of any individual investigation.
CREATE TABLE ip_reputation (
  ip_address TEXT PRIMARY KEY CHECK (length(trim(ip_address)) > 0),
  reputation TEXT NOT NULL CHECK (reputation IN ('trusted','suspicious','unknown')),
  reason TEXT,
  updated_at_ms INTEGER NOT NULL
) STRICT;
