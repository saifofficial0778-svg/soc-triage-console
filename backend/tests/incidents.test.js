import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';

test('ground truth references eight distinct records in the 20,000 event dataset', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrate(db);
  const truth = JSON.parse(readFileSync(new URL('../../samples/ground-truth.json', import.meta.url)));
  assert.equal(loadSamples(db).inserted, truth.totalEvents);
  const lookup = db.prepare('SELECT * FROM events WHERE source_file=? AND line_number=?');
  const [ssh, [admin], [ps]] = truth.expectedAlerts.map(item =>
    item.lines.map(line => lookup.get(item.file, line)));
  assert.equal(new Set([...ssh,admin,ps].map(e => e.id)).size, 8);
  assert.deepEqual(ssh.map(e => e.event_type), [...Array(5).fill('login_failed'),'login_success']);
  assert.ok(ssh.every(e => e.username === 'dev' && e.source_ip === '192.0.2.240' && e.host === 'lab-files'));
  assert.equal(ssh[5].occurred_at_ms - ssh[0].occurred_at_ms, 150000);
  assert.equal(admin.event_type, 'local_group_member_added');
  assert.equal(admin.username, 'lab-trainee');
  assert.equal(JSON.parse(admin.raw_log).EventData.TargetSid, 'S-1-5-32-544');
  assert.equal(ps.event_type, 'process_created');
  assert.match(ps.command_line, /powershell\.exe -EncodedCommand /);
  assert.equal(Buffer.from(ps.command_line.split(' ').at(-1),'base64').toString('utf16le'),'Get-Date');
  const parent = db.prepare('SELECT * FROM events WHERE host=? AND process_id=? AND occurred_at_ms < ?')
    .get(ps.host,ps.parent_process_id,ps.occurred_at_ms);
  assert.match(parent.command_line,/explorer\.exe$/);
});
