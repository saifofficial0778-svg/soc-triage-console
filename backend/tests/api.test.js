import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';

async function setup(t) {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  return (path, opts) => fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, opts);
}

test('sample load works twice, lists pages and checks database health', async t => {
  const request = await setup(t);
  assert.equal((await (await request('health')).json()).status, 'ok');
  const load = async () => (await request('samples/load', { method: 'POST' })).json();
  const first = await load();
  assert.equal(first.inserted, 20000);
  const second = await load();
  assert.equal(second.inserted, 0);
  assert.equal(second.skipped, 20000);
  const page = await (await request('events?limit=2&offset=1')).json();
  assert.equal(page.total, 20000);
  assert.equal(page.events.length, 2);
  assert.equal((await request('events?limit=101')).status, 400);
});

test('multipart Linux and Windows uploads reject malformed data without partial inserts', async t => {
  const request = await setup(t);
  function send(name, text) {
    const body = new FormData();
    body.append('file', new Blob([text]), name);
    return request('uploads', { method: 'POST', body });
  }
  const line = '2026-12-21T00:00:00Z lab kernel: sample';
  assert.equal((await send('lab.log', line + '\nbad')).status, 400);
  assert.equal((await (await send('lab.log', line)).json()).inserted, 1);
  const json = JSON.stringify({ Computer: 'lab', EventID: 4624, TimeCreated: '2026-12-21T00:00:00Z' });
  assert.equal((await (await send('security.json', json)).json()).inserted, 1);
  assert.equal((await (await request('events')).json()).total, 2);
  assert.equal((await send('big.log', 'a'.repeat(10485761))).status, 413);
});

test('cross-origin requests are denied', async t => {
  const request = await setup(t);
  const response = await request('samples/load', { method:'POST', headers:{origin:'https://example.org'} });
  assert.equal(response.status, 403);
});

test('dashboard counts, evidence and paginated log search reflect loaded events', async t => {
  const request = await setup(t);
  const get = async path => (await request(path)).json();
  assert.equal((await get('overview')).stats.events,0);
  await request('samples/load',{method:'POST'});
  const overview = await get('overview');
  assert.equal(overview.stats.events,20000);
  assert.equal(overview.stats.alerts,3);
  const alerts = await get('alerts');
  const bf = alerts.find(a => a.rule_id === 'BF001');
  const evidence = await get('alerts/'+bf.id+'/evidence');
  assert.equal(evidence.length,6);
  assert.equal(evidence[0].line_number,1);
  assert.equal((await get('logs?q=192.0.2.240&platform=linux')).total,6);
  assert.equal((await get('logs?page=1')).events.length,15);
});
