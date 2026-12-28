import { parentPort, workerData } from 'node:worker_threads';
import { openReadOnly } from './readonly-db.js';

const { path, alertId, limit } = workerData;
const db = openReadOnly(path);

function lookup() {
  const alert = db.prepare('SELECT rule_id, detected_at_ms FROM alerts WHERE id=?').get(alertId);
  if (!alert) return null;
  // Only decisions already available at detection time qualify. Rank each case once.
  const rows = db.prepare(`
    WITH current_events AS (
      SELECT host, source_ip, username FROM alert_events ae
      JOIN events e ON e.id=ae.event_id WHERE ae.alert_id=?
    ), ranked AS (
      SELECT c.id AS caseId, c.human_verdict AS verdict, c.decided_at_ms AS decidedAt,
        substr(c.decision_reason,1,500) AS reason, length(c.decision_reason)>500 AS clipped,
        max(e.host IN (SELECT host FROM current_events WHERE trim(host) NOT IN ('','-'))) AS hostMatch,
        max(e.source_ip IN (SELECT source_ip FROM current_events WHERE trim(source_ip) NOT IN ('','-'))) AS ipMatch,
        max(e.username IN (SELECT username FROM current_events WHERE trim(username) NOT IN ('','-'))) AS userMatch
      FROM cases c JOIN alerts a ON a.id=c.alert_id
      JOIN alert_events ae ON ae.alert_id=a.id JOIN events e ON e.id=ae.event_id
      WHERE a.rule_id=? AND a.id<>? AND c.status IN ('reviewed','closed')
        AND c.human_verdict IS NOT NULL AND c.decided_at_ms < ?
        AND a.detected_at_ms <= c.decided_at_ms
      GROUP BY c.id
    )
    SELECT * FROM ranked
    ORDER BY (hostMatch + ifnull(ipMatch,0) + ifnull(userMatch,0)) DESC,
      decidedAt DESC, caseId DESC LIMIT ?
  `).all(alertId, alert.rule_id, alertId, alert.detected_at_ms, limit);
  const cases = rows.map(({hostMatch, ipMatch, userMatch, ...row}) => ({
    ...row, matched: ['Rule',hostMatch && 'Host',ipMatch && 'Source IP',userMatch && 'Username'].filter(Boolean)
  }));
  return { alertId, rule:alert.rule_id, before:alert.detected_at_ms, cases };
}

try {
  db.exec('BEGIN');
  const result=lookup();
  db.exec('COMMIT');
  parentPort.postMessage(result);
} finally { db.close(); }
