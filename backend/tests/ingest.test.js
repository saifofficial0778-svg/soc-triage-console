import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { ingestFiles } from '../src/ingest.js';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrate(db);
  return db;
}
const line = '2026-12-21T00:00:00Z lab kernel: sample';
const linux = { platform: 'linux', name: 'sample.log', text: line };
const event = { Computer: 'lab', EventID: 4624, TimeCreated: '2026-12-21T00:00:00Z' };
const windows = { platform: 'windows', name: 'sample.json', text: JSON.stringify([event,event]) };

test('renames skip repeat imports but identical events on the same line survive', t => {
  const db = setup(t);
  assert.deepEqual(ingestFiles(db,[linux,windows]), {inserted:3, skipped:0});
  assert.deepEqual(ingestFiles(db,[linux,{...windows,name:'copy.json'}]), {inserted:0, skipped:3});
  assert.equal(db.prepare('SELECT count(*) n FROM events WHERE line_number=1').get().n, 3);
});

test('invalid input rejects the entire batch', t => {
  const db = setup(t);
  assert.throws(() => ingestFiles(db,[windows,{...linux,text:line + '\nbad'}]), /line 2/);
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n, 0);
});

test('database write failure rolls back earlier files', t => {
  const db = setup(t);
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON events WHEN NEW.platform='windows' BEGIN SELECT RAISE(ABORT,'test failure'); END");
  assert.throws(() => ingestFiles(db,[linux,windows]), /test failure/);
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n, 0);
});
