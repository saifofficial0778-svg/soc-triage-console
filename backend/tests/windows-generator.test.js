import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWindows, serializeWindows } from '../../scripts/generate-windows.mjs';

test('Windows JSON is repeatable with one event per source line', () => {
  const text = serializeWindows(generateWindows());
  assert.equal(text, serializeWindows(generateWindows()));
  const events = JSON.parse(text);
  assert.equal(events.length, 9998);
  const lines = text.split('\n');
  events.forEach((event, i) => {
    assert.equal(event.EventRecordID, i + 1);
    assert.deepEqual(JSON.parse(lines[i + 1].replace(/,$/, '')), event);
  });
});

test('normal sessions have consistent users, process parents and isolated failures', () => {
  let previous = -1;
  let failure = -Infinity;
  let active;
  const seen = new Set();
  for (const { EventID, EventData: data, TimeCreated, Computer } of generateWindows()) {
    seen.add(EventID);
    const time = Date.parse(TimeCreated);
    assert.ok(time > previous);
    previous = time;
    if (EventID === 4625) {
      assert.ok(time - failure > 300000);
      failure = time;
    } else if (EventID === 4624) {
      assert.equal(active, undefined);
      active = { host: Computer, user: data.TargetUserName, id: data.TargetLogonId };
    } else if (EventID === 4688) {
      assert.equal(Computer, active.host);
      assert.equal(data.SubjectUserName, active.user);
      assert.equal(data.SubjectLogonId, active.id);
      assert.doesNotMatch(data.CommandLine, /powershell/i);
      if (active.shell) assert.equal(data.ProcessId, active.shell);
      else active.shell = data.NewProcessId;
    } else if (EventID === 4634) {
      assert.ok(active.shell);
      assert.equal(data.TargetLogonId, active.id);
      active = undefined;
    }
  }
  assert.equal(active, undefined);
  assert.deepEqual(seen, new Set([4720,4624,4625,4688,4634]));
});
