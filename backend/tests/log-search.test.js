import { createLogSearchTool } from '../src/agent/tools/log-search-tool.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { openReadOnly } from '../src/agent/tools/readonly-db.js';
import { searchLogs } from '../src/agent/tools/log-search.js';
import { migrate } from '../src/migrate.js';
import { createApp } from './fixtures/app.js';
import { loadSamples } from '../src/load-samples.js';

test('alert log search', async t => {
  const dir = mkdtempSync(join(import.meta.dirname,'search-'));
  const path = join(dir,'test.sqlite');
  const db = new DatabaseSync(path);
  t.after(() => { db.close(); rmSync(dir,{recursive:true,force:true,maxRetries:3}); });
  migrate(db);
  loadSamples(db);
  const id = rule => db.prepare('SELECT id FROM alerts WHERE rule_id=?').get(rule).id;
  const alertId = id('BF001');

  await t.test('connection rejects writes even if query_only is switched off', () => {
    const reader = openReadOnly(path);
    try {
      assert.equal(reader.prepare('SELECT count(*) n FROM events').get().n,20000);
      reader.exec('PRAGMA query_only=OFF');
      assert.throws(() => reader.exec('CREATE TABLE blocked(id INTEGER)'),/readonly/i);
    } finally { reader.close(); }
  });

  await t.test('default scope retains six original lines, same IP and timeline', async () => {
    const r = await searchLogs({alertId},path);
    assert.equal(r.ip,'192.0.2.240');
    assert.deepEqual(r.events.map(e=>e.line_number),[1,2,3,4,5,6]);
    assert.ok(r.events.every(e=>e.direct && e.source_ip===r.ip));
    assert.equal(r.events[0].occurred_at_ms-r.start,300000);
    assert.equal(r.end-r.events.at(-1).occurred_at_ms,300000);
  });

  await t.test('host context is bounded and keeps direct evidence', async () => {
    const r = await searchLogs({alertId,scope:'host',minutesBefore:60,minutesAfter:60},path);
    assert.equal(r.events.length,20);
    assert.equal(r.truncated,true);
    assert.equal(r.events.filter(e=>e.direct).length,6);
    assert.ok(r.events.every(e=>e.host===r.host && e.occurred_at_ms>=r.start && e.occurred_at_ms<=r.end));
    const p = await searchLogs({alertId:id('PS001')},path);
    assert.equal(p.ip,null);
    assert.ok(p.events.some(e=>e.process_id===5000));
  });

  await t.test('LangChain tool defaults and explicit scopes agree with the core function', async () => {
    const tool = createLogSearchTool(alertId, path);
    assert.equal(tool.name, 'log_search');
    for (const args of [{}, { scope: 'host', minutesBefore: 60, minutesAfter: 60 }]) {
      const actual = JSON.parse(await tool.invoke(args));
      const direct = await searchLogs({ alertId, ...args }, path);
      assert.deepEqual(actual, direct);
    }
  });

  await t.test('LangChain rejects attempts to override context and invalid parameters', async () => {
    const tool = createLogSearchTool(alertId, path);
    assert.throws(() => createLogSearchTool(0, path), /Invalid alert ID/);
    for (const args of [{alertId:id('PS001')}, {databasePath:'other'}, {sql:'SELECT 1'},
      {scope:'all'}, {minutesBefore:-1}, {minutesAfter:61}, {minutesBefore:1.5}, {minutesAfter:'5'}]) {
      await assert.rejects(tool.invoke(args), /schema/i);
    }
  });

  await t.test('structured tool calls preserve the bound alert and call ID', async () => {
    const logTool = createLogSearchTool(id('PS001'), path);
    const reply = await logTool.invoke({
      type:'tool_call', id:'test-call', name:'log_search', args:{scope:'host'}
    });
    assert.equal(reply.tool_call_id,'test-call');
    assert.equal(JSON.parse(reply.content).alertId,id('PS001'));
  });

  await t.test('HTTP requests validate IDs, bounds and scope',async () => {
    const server = createApp(db).listen(0,'127.0.0.1');
    await once(server,'listening');
    try {
      const request = (id,q='')=>fetch('http://127.0.0.1:'+server.address().port+'/api/alerts/'+id+'/logs'+q);
      assert.equal((await request('abc')).status,400);
      assert.equal((await request(99999)).status,404);
      assert.equal((await request(alertId,'?minutesAfter=61')).status,400);
      assert.equal((await request(alertId,'?scope=all')).status,400);
      assert.equal((await (await request(alertId)).json()).events.length,6);
    } finally { await new Promise(resolve=>server.close(resolve)); }
  });
});
