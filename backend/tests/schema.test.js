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

test('v2 case survives timeout, retry and migration rerun with separate ordered traces', t => {
  const db = setup(t);
  for (const file of ['001_events_alerts.sql', '002_cases.sql']) {
    db.exec(readFileSync(new URL('../../database/migrations/' + file, import.meta.url), 'utf8'));
  }
  db.exec(`
    PRAGMA user_version = 2;
    INSERT INTO alerts VALUES (1,'a','Test','high',1000);
    INSERT INTO cases (alert_id,created_at_ms) VALUES (1,1001);
  `);
  assert.equal(migrate(db), true);
  const start = db.prepare('INSERT INTO agent_runs (case_id,model,started_at_ms) VALUES (1,?,?)');
  start.run('test', 1100);
  const step = db.prepare(`INSERT INTO agent_trace_steps
    (run_id,step_no,kind,occurred_at_ms,content,tool_name) VALUES (?,?,?,?,?,?)`);
  step.run(1,1,'prompt',1100,'Review sample',null);
  step.run(1,2,'error',2100,'Timeout',null);
  db.exec("UPDATE agent_runs SET status='timed_out',finished_at_ms=2100,error_message='Timeout' WHERE id=1");
  assert.equal(db.prepare('SELECT status FROM cases').get().status, 'untriaged');
  start.run('retry', 2200);
  step.run(2,1,'prompt',2200,'Retry sample',null);
  step.run(2,2,'tool_call',2300,'Sample query','log_search');
  step.run(2,3,'tool_result',2400,'[]','log_search');
  step.run(2,4,'verdict',2600,'uncertain',null);
  db.exec("UPDATE agent_runs SET status='completed',finished_at_ms=2600,input_tokens=50,output_tokens=8 WHERE id=2");
  assert.equal(migrate(db), false);
  const runs = db.prepare('SELECT * FROM agent_runs ORDER BY id').all();
  assert.deepEqual(runs.map(r => [r.status,r.duration_ms,r.input_tokens,r.output_tokens]),
    [['timed_out',1000,null,null],['completed',400,50,8]]);
  const trace = db.prepare('SELECT kind FROM agent_trace_steps WHERE run_id=? ORDER BY step_no');
  assert.deepEqual(trace.all(1).map(s => s.kind), ['prompt','error']);
  assert.deepEqual(trace.all(2).map(s => s.kind), ['prompt','tool_call','tool_result','verdict']);
  assert.throws(() => step.run(2,1,'prompt',2200,'Duplicate',null), /UNIQUE/);
  assert.throws(() => step.run(99,1,'prompt',2200,'Orphan',null), /FOREIGN KEY/);
  assert.throws(() => step.run(2,5,'tool_call',2600,'Query',null), /CHECK/);
});

test('failed runs require a reason, valid timing and nonnegative usage', t => {
  const db = setup(t);
  migrate(db);
  db.exec(`
    INSERT INTO alerts VALUES (1,'a','Test','high',1000);
    INSERT INTO cases (alert_id,created_at_ms) VALUES (1,1001);
  `);
  const fail = db.prepare(`INSERT INTO agent_runs
    (case_id,model,status,started_at_ms,finished_at_ms,error_message,input_tokens)
    VALUES (1,'test','failed',1100,?,?,?)`);
  assert.throws(() => fail.run(1200,null,0), /CHECK/);
  assert.throws(() => fail.run(1000,'Unavailable',0), /CHECK/);
  assert.throws(() => fail.run(1200,'Unavailable',-1), /CHECK/);
  fail.run(1200,'Unavailable',null);
  assert.equal(db.prepare('SELECT error_message FROM agent_runs').get().error_message,'Unavailable');
});

test('local reputation uses one label per IP and rejects unsupported labels', t => {
  const db = setup(t);
  migrate(db);
  const add = db.prepare('INSERT INTO ip_reputation (ip_address,reputation,updated_at_ms) VALUES (?,?,1000)');
  add.run('192.0.2.10','suspicious');
  const lookup = db.prepare('SELECT reputation FROM ip_reputation WHERE ip_address=?');
  assert.equal(lookup.get('192.0.2.10').reputation,'suspicious');
  assert.equal(lookup.get('192.0.2.20'),undefined);
  assert.throws(() => add.run('192.0.2.10','trusted'), /UNIQUE/);
  assert.throws(() => add.run('192.0.2.30','invalid'), /CHECK/);
});
