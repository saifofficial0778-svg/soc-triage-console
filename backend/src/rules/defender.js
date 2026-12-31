import { defenderFields } from '../parsers/windows.js';

export function detectDefender(db) {
  // Include older imports which predate the Defender event types.
  const rows = db.prepare(`
    SELECT e.id, e.host, e.raw_log, e.event_type, a.alert_id
    FROM events e LEFT JOIN (
      SELECT event_id, alert_id FROM alert_events JOIN alerts ON alerts.id=alert_id
      WHERE rule_id='WD001'
    ) a ON a.event_id=e.id
    WHERE e.platform='windows' AND (e.event_type IN ('defender_detection','defender_action')
      OR (e.event_type='windows_event' AND (raw_log LIKE '%1116%' OR raw_log LIKE '%1117%')))
    ORDER BY e.id`).all();
  const create = db.prepare("INSERT INTO alerts(rule_id,title,severity,detected_at_ms) VALUES ('WD001',?,?,?)");
  const link = db.prepare('INSERT OR IGNORE INTO alert_events(alert_id,event_id) VALUES (?,?)');
  const classify = db.prepare('UPDATE events SET event_type=? WHERE id=?');
  const alerts = new Map();
  const actions = [];
  for (const row of rows) {
    const d = defenderFields(JSON.parse(row.raw_log));
    if (!d) continue;
    if (row.event_type !== d.event_type) classify.run(d.event_type, row.id);
    const key = JSON.stringify([row.host.toLowerCase(), d.detectionId]);
    const identified = d.detectionId && d.detectionId !== '-';
    if (d.event_type === 'defender_action') {
      if (identified && !row.alert_id) actions.push([key, row.id]);
      continue;
    }
    const severity = d.severityId === '5' || /^(severe|critical)$/i.test(d.severity) ? 'critical' : 'high';
    const alert = row.alert_id ?? (identified && alerts.get(key) ||
      create.run('Windows Defender: ' + (d.threat || 'Threat detected'), severity, Date.now()).lastInsertRowid);
    if (!row.alert_id) link.run(alert, row.id);
    if (identified) alerts.set(key, alert);
  }
  for (const [key, id] of actions) {
    if (alerts.has(key)) link.run(alerts.get(key), id);
  }
}
