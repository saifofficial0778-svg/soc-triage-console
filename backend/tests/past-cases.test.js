import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { migrate } from '../src/migrate.js';
import { createApp } from './fixtures/app.js';
import { seedHistory } from './fixtures/history.js';
import { lookupPastCases } from '../src/agent/tools/past-cases.js';
import { createPastCasesTool } from '../src/agent/tools/past-cases-tool.js';

test('past cases', async t=>{
  const dir=mkdtempSync(join(import.meta.dirname,'history-'));
  const path=join(dir,'test.sqlite');
  const db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  seedHistory(db);
  const lookup=(id,limit=5)=>lookupPastCases(id,limit,path);
  await t.test('strong matches first, then recent reviews, capped and deduplicated',async()=>{
    const result=await lookup(10);
    assert.deepEqual(result.cases.map(c=>c.caseId),[1,6,5,4,3]);
    assert.deepEqual(result.cases[0].matched,['Rule','Host','Source IP','Username']);
    assert.deepEqual(result.cases[1].matched,['Rule']);
    assert.equal(result.cases[0].verdict,'false_positive');
    assert.equal(result.cases[0].reason,'Employee confirmed a password typo');
  });
  await t.test('no history, missing alert and invalid parameters',async()=>{
    assert.deepEqual((await lookup(1)).cases,[]);
    await assert.rejects(lookup(99),{status:404});
    await assert.rejects(lookup(10,6),{status:400});
    await assert.rejects(lookup(10,0),{status:400});
  });
  await t.test('LangChain binds the alert and limits results',async()=>{
    const tool=createPastCasesTool(10,path);
    assert.deepEqual(JSON.parse(await tool.invoke({limit:2})),await lookup(10,2));
    await assert.rejects(tool.invoke({alertId:1}),/schema/i);
    await assert.rejects(tool.invoke({limit:6}),/schema/i);
  });
  await t.test('HTTP matches lookup and rejects invalid limits',async()=>{
    const server=createApp(db).listen(0,'127.0.0.1');
    await once(server,'listening');
    try{
      const url='http://127.0.0.1:'+server.address().port+'/api/alerts/10/past-cases';
      assert.deepEqual(await (await fetch(url)).json(),await lookup(10));
      assert.equal((await fetch(url+'?limit=-1')).status,400);
    }finally{await new Promise(resolve=>server.close(resolve))}
  });
});
