import { defenderFields } from './parsers/windows.js';
import { history } from './agent/history.js';

export function caseDetails(db, id) {
  const record = db.prepare(`
    SELECT c.*, owner.username AS assignee, reviewer.username AS reviewer
    FROM cases c LEFT JOIN users owner ON owner.id=c.assigned_to
    LEFT JOIN users reviewer ON reviewer.id=c.decided_by WHERE c.id=?`).get(id);
  if (!record) return null;

  const alert = db.prepare('SELECT * FROM alerts WHERE id=?').get(record.alert_id);
  // A fallback case still has the original detection evidence.
  const evidence = db.prepare(`
    WITH links AS (
      SELECT event_id, 1 AS detected, 0 AS cited FROM alert_events WHERE alert_id=?
      UNION ALL
      SELECT event_id, 0, 1 FROM case_evidence WHERE case_id=?
    )
    SELECT e.*, max(l.detected) AS detected, max(l.cited) AS cited
    FROM links l JOIN events e ON e.id=l.event_id
    GROUP BY e.id ORDER BY e.occurred_at_ms, e.id`).all(alert.id, id);
  if (alert.rule_id === 'WD001') {
    for (const e of evidence) {
      if (!e.detected) continue;
      const d = defenderFields(JSON.parse(e.raw_log));
      if (d?.event_type === 'defender_detection') alert.threat = d.threat;
      if (d?.event_type === 'defender_action') {
        alert.remediation = { action: d.action || 'Unknown action', result: d.result, eventId: e.id };
      }
    }
  }
  const audit = db.prepare(`
    SELECT h.*, u.username AS actor FROM case_history h
    LEFT JOIN users u ON u.id=h.actor_id
    WHERE h.case_id=? ORDER BY h.occurred_at_ms, h.id`).all(id);

  // Keep raw logs in one place. The existing run endpoint loads full traces on demand.
  const runs = history(db, alert.id);
  const timeline = [
    ...evidence.map(e => ({ kind: 'event', id: e.id, at: e.occurred_at_ms })),
    { kind: 'alert', id: alert.id, at: alert.detected_at_ms },
    ...audit.map(h => ({ kind: 'history', id: h.id, at: h.occurred_at_ms })),
    ...runs.map(r => ({ kind: 'run', id: r.runId, at: r.started }))
  ].sort((a, b) => a.at - b.at);
  // Later retries must not replace the assessment frozen by a human decision.
  const assessment = record.ai_verdict && db.prepare(`
    SELECT json_extract(t.content,'$.assessment.summary') AS summary
    FROM agent_runs r JOIN agent_trace_steps t ON t.run_id=r.id
    WHERE r.case_id=? AND r.status='completed' AND t.kind='verdict'
      AND (? IS NULL OR r.finished_at_ms<=?)
      AND json_extract(t.content,'$.assessment.verdict')=?
      AND json_extract(t.content,'$.assessment.confidence')=?
    ORDER BY r.id DESC LIMIT 1`).get(id, record.decided_at_ms, record.decided_at_ms,
      record.ai_verdict, record.confidence);
  const assignees = db.prepare('SELECT username FROM users WHERE username NOT LIKE \'local:%\' ORDER BY 1')
    .all().map(row => row.username);
  return { case: record, assignees, summary: assessment?.summary ?? null, alert, evidence, history: audit, runs, timeline };
}
