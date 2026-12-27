import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLinux } from '../../scripts/generate-linux.mjs';

test('Linux baseline is repeatable and leaves six incident slots', () => {
  const lines = generateLinux();
  assert.equal(lines.length, 10000 - 6);
  assert.deepEqual(lines, generateLinux());
  assert.equal(new Set(lines).size, lines.length);
});

test('logs are chronological, use sample IPs and have isolated password failures', () => {
  let previous = -1;
  let lastFailure = -Infinity;
  const services = new Set();
  for (const line of generateLinux()) {
    assert.doesNotMatch(line, /[\r\n]/);
    const [timestamp, host, service] = line.split(' ');
    const time = Date.parse(timestamp);
    assert.ok(time > previous);
    previous = time;
    assert.match(host, /^lab-(files|app|backup)$/);
    services.add(service.split(/[\[:]/)[0]);
    if (service.startsWith('sshd')) assert.match(line, / from 192\.0\.2\.2[0-4] port /);
    if (line.includes('Failed password')) {
      assert.ok(time - lastFailure > 300000);
      lastFailure = time;
    }
  }
  assert.ok(Number.isFinite(lastFailure));
  assert.deepEqual(services, new Set(['sshd','sudo','CRON','systemd']));
});
