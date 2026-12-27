import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { hasEncodedCommand } from '../src/rules/powershell.js';

test('matches PowerShell and pwsh with quoted paths and mixed case', () => {
  assert.ok(hasEncodedCommand({CommandLine:'"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -EnC sample'}));
  assert.ok(hasEncodedCommand({NewProcessName:'PowerShell.exe', CommandLine:'-EncodedCommand sample'}));
});

test('ordinary commands, unrelated images and missing arguments do not match', () => {
  for (const CommandLine of ['powershell.exe Get-Date','pwsh -Command echo -enc sample',
    'pwsh -File report.ps1 -enc sample','pwsh -EncodedCommand','other.exe -enc sample',null]) {
    assert.equal(hasEncodedCommand({CommandLine}),false);
  }
  assert.equal(hasEncodedCommand({NewProcessName:'other.exe', CommandLine:'pwsh -enc sample'}), false);
});

test('sample replay preserves one PS001 alert with the original process evidence', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  migrate(db);
  loadSamples(db);
  loadSamples(db);
  const rows = db.prepare("SELECT source_file,line_number,event_type FROM alerts a JOIN alert_events ae ON a.id=ae.alert_id JOIN events e ON e.id=ae.event_id WHERE a.rule_id='PS001'").all();
  assert.equal(rows.length,1);
  assert.deepEqual({...rows[0]}, {source_file:'windows-incidents.json',line_number:3,event_type:'process_created'});
});
