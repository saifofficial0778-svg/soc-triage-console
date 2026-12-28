import { parentPort, workerData } from 'node:worker_threads';
import { openReadOnly } from './readonly-db.js';

const { path, alertId, minutesBefore, minutesAfter, scope } = workerData;
const db = openReadOnly(path);

function search() {
  const anchor = db.prepare(`
    SELECT host, platform, source_ip, min(occurred_at_ms) AS first, max(occurred_at_ms) AS last
    FROM events JOIN alert_events ON event_id=events.id
    WHERE alert_id=? GROUP BY host, platform, source_ip ORDER BY first LIMIT 1
  `).get(alertId);
  if (!anchor) return null;

  const start = anchor.first - minutesBefore * 60000;
  const end = anchor.last + minutesAfter * 60000;
  const ip = scope === 'related' ? anchor.source_ip : null;
  // Prefer direct evidence if the selected time range contains many records.
  const rows = db.prepare(`
    SELECT e.id, e.host, e.platform, e.event_type, e.occurred_at_ms,
      e.username, e.source_ip, e.process_id, e.parent_process_id,
      e.source_file, e.line_number, substr(e.raw_log,1,2048) AS raw_log,
      length(e.raw_log)>2048 AS clipped, ae.alert_id IS NOT NULL AS direct
    FROM events e LEFT JOIN alert_events ae ON ae.alert_id=? AND ae.event_id=e.id
    WHERE e.host=? AND e.platform=? AND e.occurred_at_ms BETWEEN ? AND ?
      AND (? IS NULL OR e.source_ip=?)
    ORDER BY direct DESC, abs(e.occurred_at_ms - ?) ASC, e.id LIMIT 21
  `).all(alertId, anchor.host, anchor.platform, start, end, ip, ip, anchor.last);
  const events = rows.slice(0,20).sort((a,b) => a.occurred_at_ms-b.occurred_at_ms || a.id-b.id);
  return { alertId, host: anchor.host, ip, start, end, events, truncated: rows.length > 20 };
}

try {
  db.exec('BEGIN');
  const result = search();
  db.exec('COMMIT');
  parentPort.postMessage(result);
} finally {
  db.close();
}
