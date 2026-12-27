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
