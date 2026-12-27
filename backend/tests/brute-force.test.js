import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { ingestFiles } from '../src/ingest.js';
import { findBursts } from '../src/rules/brute-force.js';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrate(db);
  return db;
}

const failures = [0,1,2,3,5].map(min => ({
  occurred_at_ms: min*60000, event_type:'login_failed', host:'lab',
  platform:'windows', username:'dev', source_ip:'192.0.2.1'
}));

test('five minutes inclusive, four failures or a wider window do not match', () => {
  assert.equal([...findBursts(failures)].length, 1);
  const four = failures.slice(0,4);
  assert.equal([...findBursts(four)].length, 0);
  assert.equal([...findBursts([...four,{...failures[4],occurred_at_ms:300001}])].length, 0);
  for (const field of ['host','username','source_ip','platform']) {
    assert.equal([...findBursts([...four,{...failures[4],[field]:'other'}])].length, 0);
  }
});

test('success resets counting and late success is outside the evidence window', () => {
  const success = {...failures[3],event_type:'login_success'};
  const split = [...failures.slice(0,4),success,failures[4]];
  assert.equal([...findBursts(split)].length, 0);
  const late = {...success,occurred_at_ms:600001};
  assert.equal([...findBursts([...failures,late])][0].length,5);
});

test('sample loader produces one BF001 alert with all six original lines on repeat', t => {
  const db = setup(t);
  loadSamples(db);
  loadSamples(db);
  const rows = db.prepare(`
    SELECT a.id, e.source_file, e.line_number FROM alerts a
    JOIN alert_events ae ON a.id=ae.alert_id JOIN events e ON ae.event_id=e.id
    WHERE rule_id='BF001' ORDER BY e.occurred_at_ms
  `).all();
  assert.equal(new Set(rows.map(r => r.id)).size,1);
  assert.ok(rows.every(r => r.source_file === 'linux-incidents.log'));
  assert.deepEqual(rows.map(r => r.line_number),[1,2,3,4,5,6]);
});

test('separate Windows uploads extend one alert, even with reversed failure order', t => {
  const db = setup(t);
  const send = records => ingestFiles(db,[{name:'test.json', platform:'windows',text:JSON.stringify(records)}]);
  const records = failures.map(e => ({EventID:4625,Computer:e.host,
    TimeCreated:new Date(e.occurred_at_ms).toISOString(),
    EventData:{TargetUserName:e.username,IpAddress:e.source_ip}}));
  send(records.slice().reverse());
  assert.equal(db.prepare('SELECT count(*) n FROM alert_events').get().n,5);
  send([{...records[4],EventID:4624,TimeCreated:new Date(310000).toISOString()}]);
  assert.equal(db.prepare('SELECT count(*) n FROM alerts').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM alert_events').get().n,6);
});
