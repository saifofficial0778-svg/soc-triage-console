import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { runToolPreview, dispatchOne } from '../src/agent/tool-preview.js';
import { createInvestigation } from '../src/agent/investigation.js';

test('reject invalid, missing, unlisted or multiple tool calls before execution',async()=>{
  const tools=createInvestigation(1).tools;
  const valid={name:'log_search',args:{}};
  for(const calls of [[],[valid,valid],[{name:'constructor',args:{}}],
    [{name:'ip_reputation',args:{ip:'invalid'}}],[{name:'log_search',args:{alertId:2}}]]){
    await assert.rejects(dispatchOne({tool_calls:calls},tools),{status:422});
  }
  await assert.rejects(dispatchOne({tool_calls:[valid],invalid_tool_calls:[{}]},tools),{status:422});
});

test('binds all four tools and runs one scoped call without saving a verdict',async t=>{
  const dir=mkdtempSync(join(import.meta.dirname,'binding-'));
  const path=join(dir,'test.sqlite');
  const db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  const id=db.prepare("SELECT id FROM alerts WHERE rule_id='PS001'").get().id;
  let names;
  const fake=()=>({bindTools(tools){
    names=tools.map(t=>t.name);
    return {async invoke(messages){
      const eventId=JSON.parse(messages[1][1]).events[0].eventId;
      return {tool_calls:[{name:'process_tree',args:{eventId}}]};
    }};
  }});
  const preview=await runToolPreview(id,path,fake);
  assert.deepEqual(names,['log_search','ip_reputation','process_tree','past_cases']);
  assert.deepEqual(preview.result.nodes.map(n=>n.name),['explorer.exe','powershell.exe']);
  assert.equal(db.prepare('SELECT count(*) n FROM cases').get().n,0);
  await assert.rejects(runToolPreview(99999,path,fake),{status:404});
  await assert.rejects(runToolPreview(id,path,()=>{throw Error('offline')}),{status:502});
});
