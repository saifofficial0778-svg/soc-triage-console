import { createApp } from './fixtures/app.js';
import { once } from 'node:events';
import { createIpReputationTool } from '../src/agent/tools/ip-reputation-tool.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { lookupIpReputation } from '../src/agent/tools/ip-reputation.js';

test('alert-scoped IP reputation', async t => {
  const dir = mkdtempSync(join(import.meta.dirname,'ip-test-'));
  const path = join(dir,'test.sqlite');
  const db = new DatabaseSync(path);
  t.after(() => { db.close(); rmSync(dir,{recursive:true,force:true,maxRetries:3}); });
  migrate(db);
  loadSamples(db);
  const id = rule => db.prepare('SELECT id FROM alerts WHERE rule_id=?').get(rule).id;
  const bf = id('BF001');
  const ip = '192.0.2.240';
  const lookup = address => lookupIpReputation(bf,address,path);

  await t.test('listed IP returns local reason and source evidence', () => {
    const result = lookup(ip);
    assert.equal(result.reputation,'suspicious');
    assert.equal(result.evidence.file,'linux-incidents.log');
    assert.equal(result.evidence.line,1);
    assert.equal(result.listed,true);
  });

  await t.test('invalid or unrelated addresses cannot read even a trusted entry', () => {
    assert.throws(()=>lookup('bad'),{status:400});
    assert.throws(()=>lookup('192.0.2.21'),{status:403});
    assert.throws(()=>lookupIpReputation(id('ADM001'),ip,path),{status:403});
  });

  await t.test('LangChain binds the alert and rejects extra fields and unrelated IPs', async () => {
    const tool = createIpReputationTool(bf,path);
    assert.deepEqual(JSON.parse(await tool.invoke({ip})),lookup(ip));
    await assert.rejects(tool.invoke({ip,alertId:2}),/schema/i);
    await assert.rejects(tool.invoke({ip:'bad'}),/schema/i);
    await assert.rejects(tool.invoke({ip:'192.0.2.21'}),{status:403});
  });

  await t.test('HTTP route enforces the same scope and validation', async () => {
    const server = createApp(db).listen(0,'127.0.0.1');
    await once(server,'listening');
    try {
      const get = value => fetch('http://127.0.0.1:'+server.address().port+'/api/alerts/'+bf+'/reputation?ip='+value);
      assert.deepEqual(await (await get(ip)).json(),lookup(ip));
      assert.equal((await get('bad')).status,400);
      assert.equal((await get('192.0.2.21')).status,403);
    } finally { await new Promise(resolve=>server.close(resolve)); }
  });

  await t.test('matching unlisted IP is unknown and lookup writes nothing', () => {
    db.prepare('DELETE FROM ip_reputation WHERE ip_address=?').run(ip);
    assert.equal(lookup(ip).reputation,'unknown');
    assert.equal(lookup(ip).listed,false);
    assert.equal(db.prepare('SELECT count(*) n FROM ip_reputation').get().n,2);
  });

  await t.test('sample reload preserves an existing local label', () => {
    db.prepare('INSERT INTO ip_reputation VALUES (?,?,?,?)').run(ip,'trusted','test',1000);
    loadSamples(db);
    assert.equal(lookup(ip).reputation,'trusted');
    assert.equal(lookup(ip).updatedAt,1000);
  });
});
