import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';

function setup(t) {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  t.after(() => db.close());
  return db;
}

test('evidence links survive a second migration and work in both directions', t => {
  const db = setup(t);
  assert.equal(migrate(db), true);
  db.exec(`
    INSERT INTO events (occurred_at_ms, platform, host, event_type, source_file, line_number, raw_log)
    VALUES (1000,'linux','lab','failure','sample.log',1,'failed A'),
           (2000,'linux','lab','failure','sample.log',2,'failed B');
    INSERT INTO alerts (rule_id, title, severity, detected_at_ms)
    VALUES ('a','Test A','high',3000), ('b','Test B','low',4000);
  `);
  const link = db.prepare('INSERT INTO alert_events (alert_id,event_id) VALUES (?,?)');
  link.run(1,1);
  link.run(1,2);
  link.run(2,1);
  assert.equal(migrate(db), false);
  const rows = db.prepare(`
    SELECT line_number, raw_log FROM events JOIN alert_events ON events.id = event_id
    WHERE alert_id = 1 ORDER BY line_number
  `).all();
  assert.deepEqual(rows.map(r => [r.line_number,r.raw_log]), [[1,'failed A'],[2,'failed B']]);
  assert.throws(() => link.run(1,1), /UNIQUE/);
  assert.throws(() => link.run(1,99), /FOREIGN KEY/);
  assert.throws(() => link.run(99,1), /FOREIGN KEY/);
});

test('invalid severity is rejected', t => {
  const db = setup(t);
  migrate(db);
  assert.throws(() => db.exec("INSERT INTO alerts VALUES (1,'a','Test','unknown',1000)"), /CHECK/);
});

test('failed migration rolls back schema changes', t => {
  const db = setup(t);
  db.exec('CREATE TABLE alerts (id INTEGER PRIMARY KEY)');
  assert.throws(() => migrate(db), /already exists/);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 0);
  assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name='events'").get(), undefined);
});

test('upgrade preserves alerts and supports untriaged cases with exact evidence', t => {
  const db = setup(t);
  db.exec(readFileSync(new URL('../../database/migrations/001_events_alerts.sql', import.meta.url), 'utf8'));
  db.exec(`
    PRAGMA user_version = 1;
    INSERT INTO alerts VALUES (1,'a','Test','high',1000);
    INSERT INTO events (occurred_at_ms,platform,host,event_type,source_file,line_number,raw_log)
    VALUES (900,'linux','lab','failure','sample.log',7,'failed');
  `);
  migrate(db);
  db.exec('INSERT INTO cases (alert_id,created_at_ms) VALUES (1,1001)');
  assert.equal(db.prepare('SELECT status FROM cases').get().status, 'untriaged');
  assert.throws(() => db.exec('UPDATE cases SET assigned_to=99'), /FOREIGN KEY/);
  db.exec('INSERT INTO case_evidence VALUES (1,1)');
  assert.throws(() => db.exec('INSERT INTO case_evidence VALUES (1,1)'), /UNIQUE/);
  assert.equal(db.prepare('SELECT line_number FROM events JOIN case_evidence ON event_id=events.id').get().line_number, 7);
  assert.equal(migrate(db), false);
});

test('override records who, when, why and both verdicts automatically', t => {
  const db = setup(t);
  migrate(db);
  db.exec(`
    INSERT INTO users (username,password_hash) VALUES ('test',hex(randomblob(32)));
    INSERT INTO alerts VALUES (1,'a','Test','high',1000);
    INSERT INTO cases (alert_id,created_at_ms,status,ai_verdict,confidence)
    VALUES (1,1001,'in_review','true_positive',0.87);
  `);
  const decide = db.prepare(`UPDATE cases SET status='reviewed', human_verdict='false_positive',
    decided_by=1, decided_at_ms=1100, decision_reason=? WHERE id=1`);
  assert.throws(() => decide.run(''), /CHECK/);
  decide.run('Verified with employee');
  const entry = db.prepare('SELECT * FROM case_history').get();
  assert.deepEqual({...entry}, {
    id: 1, case_id: 1, actor_id: 1, action: 'overridden', occurred_at_ms: 1100,
    previous_value: 'true_positive', new_value: 'false_positive', note: 'Verified with employee'
  });
  assert.equal(db.prepare('SELECT ai_verdict FROM cases').get().ai_verdict, 'true_positive');
  assert.throws(() => db.exec("UPDATE cases SET status='closed'"), /CHECK/);
  db.exec("UPDATE cases SET status='closed', close_reason='Reviewed evidence'");
});
