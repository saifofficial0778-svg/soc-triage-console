import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { ingestFiles } from '../src/ingest.js';
import { caseDetails } from '../src/case-details.js';
import { parseWindows } from '../src/parsers/windows.js';

function fake(id, key = 'fake-A', host = 'lab') {
  return {
    EventID: id, Computer: host, TimeCreated: id === 1116 ? '2025-01-01T01:00:00Z' : '2025-01-01T01:02:00Z',
    ProviderName: 'Microsoft-Windows-Windows Defender',
    EventData: { 'Detection ID': key, 'Threat Name': 'Test:Mock', 'Severity Name': 'Severe',
      'Action Name': id === 1117 ? 'Quarantine' : 'Not Applicable', 'Error Code': '0x00000000' }
  };
}

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrate(db);
  const load = (...events) => ingestFiles(db, [{platform:'windows', name:'mock.json',
    text:JSON.stringify(events, null, 2)}]);
  const alerts = () => db.prepare('SELECT * FROM alerts').all();
  const details = () => caseDetails(db, 1);
  const open = () => db.exec('INSERT INTO cases(alert_id,created_at_ms) VALUES(1,1)');
  return {db, load, alerts, details, open};
}

test('WD001 parses Defender fields and links the original detection line', t => {
  const {load, alerts, open, details} = setup(t);
  const event = fake(1116);
  const d = parseWindows(JSON.stringify(event), 'mock.json').events[0].defender;
  assert.equal(d.threat, 'Test:Mock');
  assert.equal(d.severity, 'Severe');
  load(event);
  assert.equal(alerts()[0].rule_id, 'WD001');
  assert.equal(alerts()[0].severity, 'critical');
  open();
  assert.equal(details().evidence[0].line_number, 2);
  assert.equal(details().alert.remediation, undefined);
  load(fake(1117));
  assert.deepEqual(details().alert.remediation, {action:'Quarantine', result:'Succeeded', eventId:2});
  assert.equal(details().evidence.length, 2);
  assert.equal(alerts().length, 1);
});

test('WD001 matches out-of-order imports, excludes unrelated actions and handles failures', t => {
  const {load, alerts, open, details} = setup(t);
  const action = fake(1117);
  action.EventData['Error Code'] = '0x1';
  load(action, fake(1117,'fake-B'), fake(1117,'fake-A','other'), fake(1117,''));
  assert.equal(alerts().length, 0);
  const detection = fake(1116);
  detection.EventData['Severity Name'] = 'Medium';
  load(detection);
  load(detection);
  open();
  assert.equal(alerts().length, 1);
  assert.equal(alerts()[0].severity, 'high');
  assert.equal(details().evidence.length, 2);
  assert.equal(details().alert.remediation.result, 'Failed');
});

test('WD001 ignores another provider and never pairs missing IDs', t => {
  const {load, alerts, open, details} = setup(t);
  load({...fake(1116), ProviderName:'Other'}, fake(1116,''), fake(1117,''));
  assert.equal(alerts().length, 1);
  open();
  assert.equal(details().evidence.length, 1);
});

test('WD001 recovers legacy generic events on duplicate import', t => {
  const {db, load, alerts, open, details} = setup(t);
  load(fake(1116), fake(1117));
  db.exec("DELETE FROM alert_events; DELETE FROM alerts; UPDATE events SET event_type='windows_event'");
  assert.equal(load(fake(1116), fake(1117)).skipped, 2);
  assert.equal(alerts().length, 1);
  open();
  assert.equal(details().alert.remediation.action, 'Quarantine');
});
