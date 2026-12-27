export const ruleId = 'BF001';
const windowMs = 5 * 60 * 1000;
const threshold = 5;

// Input must be ordered by event time, including across multiple uploads.
export function* findBursts(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = JSON.stringify([row.platform, row.host, row.username, row.source_ip]);
    const state = groups.get(key) ?? { recent: [], burst: null };
    const cutoff = row.occurred_at_ms - windowMs;
    if (state.burst && state.burst.at(-1).occurred_at_ms < cutoff) {
      yield state.burst;
      state.burst = null;
    }
    if (row.event_type === 'login_success') {
      if (state.burst) yield [...state.burst, row];
      groups.delete(key);
      continue;
    }
    if (state.burst) {
      state.burst.push(row);
    } else {
      state.recent = state.recent.filter(e => e.occurred_at_ms >= cutoff);
      state.recent.push(row);
      if (state.recent.length === threshold) {
        state.burst = state.recent;
        state.recent = [];
      }
    }
    groups.set(key, state);
  }
  for (const state of groups.values()) if (state.burst) yield state.burst;
}

// Caller owns the transaction so alerts and evidence commit together.
export function detectBruteForce(db) {
  const rows = db.prepare(`
    SELECT id, occurred_at_ms, platform, host, username, source_ip, event_type
    FROM events WHERE event_type IN ('login_failed','login_success')
      AND trim(username) NOT IN ('','-') AND trim(source_ip) NOT IN ('','-')
    ORDER BY occurred_at_ms, id
  `).iterate();
  const existing = db.prepare(`
    SELECT a.id FROM alerts a JOIN alert_events ae ON a.id=ae.alert_id
    WHERE a.rule_id=? AND ae.event_id=? ORDER BY a.id LIMIT 1
  `);
  const create = db.prepare(`
    INSERT INTO alerts(rule_id,title,severity,detected_at_ms)
    VALUES (?, 'Possible brute force', 'high', ?)
  `);
  const link = db.prepare(`
    INSERT INTO alert_events(alert_id,event_id) VALUES (?,?)
    ON CONFLICT(alert_id,event_id) DO NOTHING
  `);
  let created = 0, linked = 0;
  for (const burst of findBursts(rows)) {
    // Reuse the alert when later uploads extend a previously seen burst.
    let alertId;
    for (const event of burst) {
      alertId = existing.get(ruleId, event.id)?.id;
      if (alertId) break;
    }
    if (!alertId) {
      alertId = create.run(ruleId, Date.now()).lastInsertRowid;
      created++;
    }
    for (const event of burst) linked += link.run(alertId, event.id).changes;
  }
  return { created, linked };
}
