const administratorsSid = 'S-1-5-32-544';

// Run inside the ingestion transaction. Only examine unlinked Windows 4732 events.
export function detectAdminAddition(db) {
  const candidates = db.prepare(`
    SELECT id, raw_log FROM events e
    WHERE platform='windows' AND event_type='local_group_member_added'
      AND NOT EXISTS (
        SELECT 1 FROM alert_events ae JOIN alerts a ON a.id=ae.alert_id
        WHERE ae.event_id=e.id AND a.rule_id='ADM001'
      )
  `).all();
  const create = db.prepare(`
    INSERT INTO alerts(rule_id,title,severity,detected_at_ms)
    VALUES ('ADM001','Member added to local Administrators','high',?)
  `);
  const link = db.prepare('INSERT INTO alert_events(alert_id,event_id) VALUES (?,?)');
  for (const row of candidates) {
    const record = JSON.parse(row.raw_log);
    const data = (record.Event ?? record).EventData;
    // Group names can be localized. The built-in group SID stays the same.
    if (data?.TargetSid !== administratorsSid) continue;
    const alert = create.run(Date.now());
    link.run(alert.lastInsertRowid, row.id);
  }
}
