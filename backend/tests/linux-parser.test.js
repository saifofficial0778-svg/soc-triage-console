import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLinux } from '../src/parsers/linux.js';
import { generateLinux } from '../../scripts/generate-linux.mjs';

test('all synthetic Linux lines retain their evidence and classification', () => {
  const lines = generateLinux();
  const { events, errors } = parseLinux(lines.join('\n'), 'linux-normal.log');
  assert.deepEqual(errors, []);
  assert.equal(events.length, 9994);
  events.forEach((event, i) => {
    assert.equal(event.raw_log, lines[i]);
    assert.equal(event.line_number, i + 1);
    assert.equal(event.source_file, 'linux-normal.log');
  });
  assert.equal(events.filter(e => e.event_type === 'login_failed').length, 167);
  assert.deepEqual(new Set(events.map(e => e.event_type)), new Set([
    'login_failed','login_success','sudo_command','cron_job','session_started','systemd_activity'
  ]));
  assert.equal(events[0].command_line, '/usr/bin/systemctl status cron');
  assert.equal(events[7].process_id, 2007);
  assert.equal(events[7].source_ip, '192.0.2.22');
});

test('traditional syslog needs explicit time context and supports IPv6', () => {
  const raw = '<38>Jan  2 05:30:00 lab sshd[42]: Failed password for invalid user guest from 2001:db8::1 port 6000 ssh2';
  assert.equal(parseLinux(raw,'auth.log').errors.length, 1);
  const { events, errors } = parseLinux(raw,'auth.log',{ year: 2026, offset: '+05:30' });
  assert.deepEqual(errors, []);
  assert.equal(events[0].occurred_at_ms, Date.UTC(2026,0,2));
  assert.equal(events[0].username, 'guest');
  assert.equal(events[0].source_ip, '2001:db8::1');
});

test('CRLF, blank and invalid lines do not shift evidence numbers', () => {
  const valid = '2026-01-01T00:00:00Z lab sshd: Accepted password for a from 192.0.2.1 port 42 ssh2';
  const lines = ['bad', '', valid.replace('192.0.2.1','bad'), valid.replace('01-01','02-30'), valid];
  const { events, errors } = parseLinux(lines.join('\r\n'),'test.log');
  assert.deepEqual(errors.map(e => e.line_number), [1,3,4]);
  assert.equal(events[0].line_number, 5);
  assert.equal(events[0].event_type, 'login_success');
  assert.equal(events[0].raw_log, valid);
});

test('unrecognized services remain searchable as generic syslog', () => {
  const { events } = parseLinux('2026-01-01T00:00:00Z lab kernel: sample message','syslog');
  assert.equal(events[0].event_type, 'syslog');
});
