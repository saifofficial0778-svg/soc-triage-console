import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWindows } from '../src/parsers/windows.js';
import { generateWindows, serializeWindows } from '../../scripts/generate-windows.mjs';

const parse = text => parseWindows(text, 'sample.json');
const base = { EventID: '4625', Computer: 'lab', TimeCreated: '2026-01-01T05:30:00+05:30' };

test('Windows sample retains exact evidence and process links', () => {
  const text = serializeWindows(generateWindows());
  const lines = text.split('\n');
  const { events, errors } = parse(text);
  assert.deepEqual(errors, []);
  assert.equal(events.length, 9998);
  events.forEach((event, i) => {
    assert.equal(event.raw_log, lines[i+1].replace(/,$/, ''));
    assert.equal(event.line_number, i+2);
    assert.equal(event.source_file, 'sample.json');
  });
  assert.deepEqual(events.slice(1,5).map(e => e.event_type),
    ['user_created','login_failed','login_success','process_created']);
  assert.equal(events[2].source_ip, '192.0.2.102');
  assert.equal(events[4].process_id, 5000);
  assert.equal(events[5].parent_process_id, events[4].process_id);
  assert.equal(events.filter(e => e.event_type === 'logout').length, 1666);
});

test('pretty JSON preserves CRLF, escaped quotes and nested delimiters', () => {
  const raw = JSON.stringify({...base, EventData: { TargetUserName: 'a",}]' }},null,2).replaceAll('\n','\r\n');
  const result = parse('\uFEFF[\r\n  ' + raw + ',\r\n' + raw + ']');
  assert.deepEqual(result.errors, []);
  assert.equal(result.events[0].raw_log, raw);
  assert.equal(result.events[1].line_number, 2 + raw.split('\n').length);
  assert.equal(result.events[0].occurred_at_ms, Date.UTC(2026,0,1));
});

test('invalid records do not hide later valid records', () => {
  const { events, errors } = parse(JSON.stringify([null, {...base, TimeCreated:'bad'},
    {...base, EventData:{IpAddress:'bad'}}, {...base, EventID:4688, EventData:{NewProcessId:'0xGG'}},
    {...base, EventID:9999}]));
  assert.equal(errors.length, 4);
  assert.equal(events[0].event_type, 'windows_event');
  assert.equal(parse('[{').errors[0].reason, 'Invalid JSON document');
});

test('nested System fields and local group additions are supported', () => {
  const result = parse(JSON.stringify({ Event: {
    System: {...base, EventID:4732, TimeCreated:{SystemTime:base.TimeCreated}},
    EventData: {TargetUserName:'group', MemberName:'lab-user'}
  }}));
  assert.equal(result.events[0].username,'lab-user');
  assert.equal(result.events[0].event_type,'local_group_member_added');
});
