import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { migrate } from '../src/migrate.js';
import { createApp } from './fixtures/app.js';
import { loadSamples } from '../src/load-samples.js';
import { processTree } from '../src/agent/tools/process-tree.js';
import { createProcessTreeTool } from '../src/agent/tools/process-tree-tool.js';

test('alert process tree', async t => {
  const dir = mkdtempSync(join(import.meta.dirname,'tree-test-'));
  const path = join(dir,'test.sqlite');
  const db = new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  const {alertId,eventId}=db.prepare("SELECT alert_id alertId,event_id eventId FROM alerts JOIN alert_events ON id=alert_id WHERE rule_id='PS001'").get();
  const read=()=>processTree(alertId,eventId,path);
  const tool=createProcessTreeTool(alertId,path);
  const add=db.prepare(`
    INSERT INTO events(occurred_at_ms,platform,host,event_type,process_id,parent_process_id,source_file,line_number,raw_log)
    VALUES (?,'windows',?,'process_created',?,?,'fixture.json',1,'{}')
  `);
  const host='OFFICE-PC-02';
  const time=Date.parse('2026-12-21T00:02:00Z');

  await t.test('sample evidence, LangChain and HTTP agree', async ()=>{
    const tree=await read();
    assert.deepEqual(tree.nodes.map(n=>[n.name,n.pid,n.line]),[['explorer.exe',5000,6],['powershell.exe',17185,3]]);
    assert.equal(tree.stop,'missing');
    assert.deepEqual(JSON.parse(await tool.invoke({eventId})),tree);
    const server=createApp(db).listen(0,'127.0.0.1');
    await once(server,'listening');
    try {
      const url='http://127.0.0.1:'+server.address().port+'/api/alerts/'+alertId+'/process-tree/';
      assert.deepEqual(await (await fetch(url+eventId)).json(),tree);
      assert.equal((await fetch(url+'invalid')).status,400);
      assert.equal((await fetch(url+tree.nodes[0].eventId)).status,403);
    } finally {await new Promise(resolve=>server.close(resolve))}
  });
  await t.test('cannot change bound alert or request an unrelated event',async()=>{
    await assert.rejects(tool.invoke({eventId,alertId:1}),/schema/i);
    await assert.rejects(tool.invoke({eventId:1}),{status:403});
  });
  await t.test('ignores other hosts, older PID reuse and future processes',async()=>{
    add.run(time+1,'other',5000,0);
    add.run(time-1,host,5000,0);
    add.run(time+20000,host,5000,0);
    assert.equal((await read()).nodes[0].name,'explorer.exe');
  });
  await t.test('cycles and ambiguous parents stop safely',async()=>{
    add.run(time-2,host,800,800);
    assert.equal((await read()).stop,'cycle');
    add.run(time-2,host,800,0);
    assert.equal((await read()).stop,'ambiguous');
  });
  await t.test('stops after five records',async()=>{
    add.run(time-1,host,800,700);
    add.run(time-2,host,700,600);
    add.run(time-3,host,600,500);
    const tree=await read();
    assert.equal(tree.nodes.length,5);
    assert.equal(tree.stop,'depth_limit');
  });
});
