import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { detectBruteForce, ruleId } from './rules/brute-force.js';

const db = openDatabase();
try {
  migrate(db);
  db.exec('BEGIN IMMEDIATE');
  const result = detectBruteForce(db);
  db.exec('COMMIT');
  console.log('New alerts:', result.created, 'New links:', result.linked);
  console.table(db.prepare(`
    SELECT a.id, a.rule_id, a.severity, e.source_file, e.line_number, e.event_type
    FROM alerts a JOIN alert_events ae ON ae.alert_id=a.id JOIN events e ON e.id=ae.event_id
    WHERE a.rule_id=? ORDER BY a.id, e.occurred_at_ms, e.id LIMIT 30
  `).all(ruleId));
} finally {
  if (db.isTransaction) db.exec('ROLLBACK');
  db.close();
}
