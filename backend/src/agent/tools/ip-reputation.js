import { isIP } from 'node:net';
import { databasePath } from '../../db.js';
import { openReadOnly } from './readonly-db.js';
import { SearchError } from './log-search.js';

// Only direct evidence can authorize a lookup. Ignore unrelated nearby traffic.
export function lookupIpReputation(alertId, ip, path = databasePath) {
  if (!Number.isSafeInteger(alertId) || alertId < 1 || typeof ip !== 'string' ||
      ip.includes('%') || !isIP(ip)) throw new SearchError(400, 'Invalid alert ID or IP address');
  const db = openReadOnly(path);
  try {
    const row = db.prepare(`
      SELECT e.id AS eventId, e.source_file AS file, e.line_number AS line,
             r.reputation, r.reason, r.updated_at_ms AS updatedAt
      FROM alert_events ae JOIN events e ON e.id = ae.event_id
      LEFT JOIN ip_reputation r ON r.ip_address = e.source_ip
      WHERE ae.alert_id = ? AND e.source_ip = ?
      ORDER BY ae.event_id LIMIT 1
    `).get(alertId, ip);
    if (!row) throw new SearchError(403, 'IP not present in this alert’s evidence');
    return {
      alertId, ip, listed: row.reputation !== null,
      reputation: row.reputation ?? 'unknown',
      reason: row.reason ?? (row.reputation ? 'No reason recorded' : 'No local reputation record'),
      updatedAt: row.updatedAt,
      evidence: { eventId: row.eventId, file: row.file, line: row.line }
    };
  } finally { db.close(); }
}
