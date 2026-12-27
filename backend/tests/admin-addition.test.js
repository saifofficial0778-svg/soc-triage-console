import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { ingestFiles } from '../src/ingest.js';
import { loadSamples } from '../src/load-samples.js';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrate(db);
  return db;
}

function evidence(db) {
  return db.prepare(`
    SELECT source_file, line_number FROM alerts a
    JOIN alert_events ae ON a.id=ae.alert_id JOIN events e ON e.id=ae.event_id
    WHERE rule_id='ADM001'
  `).all().map(row => [row.source_file, row.line_number]);
}

test('sample reload keeps one admin alert linked to line 2', t => {
  const db = setup(t);
  loadSamples(db);
  loadSamples(db);
  assert.deepEqual(evidence(db), [['windows-incidents.json',2]]);
});

test('only 4732 with the Administrators target SID matches, regardless of language', t => {
  const db = setup(t);
  const event = (sid, name, id = 4732) => ({
    Event: { System: { EventID: id, Computer:'lab', TimeCreated:'2026-12-21T00:00:00Z' },
      EventData: { TargetSid:sid, TargetUserName:name, MemberName:'test-user' } }
  });
  const records = [
    event('S-1-5-32-545','Administrators'),
    event(undefined,'Administrators'),
    event('S-1-5-32-544','Administrators',4720),
    event('S-1-5-32-544','Administratoren')
  ];
  const text = '[\n' + records.map(r => JSON.stringify(r)).join(',\n') + '\n]';
  ingestFiles(db,[{ name:'test.json', platform:'windows', text }]);
  assert.deepEqual(evidence(db), [['test.json',5]]);
});
