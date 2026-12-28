import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { runLoop } from '../src/agent/loop.js';

test('loop returns feedback, rejects invalid calls and bounds repeated or excessive work',async t=>{
  const dir=mkdtempSync(join(import.meta.dirname,'loop-'));
  const path=join(dir,'test.sqlite');
  const db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  const id=db.prepare("SELECT id FROM alerts WHERE rule_id='BF001'").get().id;
  const run=invoke=>runLoop(id,path,()=>({bindTools:()=>({invoke})}));
  const call=(name,args)=>new AIMessage({content:'',tool_calls:[{name,args,id:'abc'}]});
  const eventId=db.prepare('SELECT event_id FROM alert_events WHERE alert_id=? ORDER BY event_id LIMIT 1').get(id).event_id;
  const other=db.prepare('SELECT id FROM events WHERE id NOT IN (SELECT event_id FROM alert_events WHERE alert_id=?) LIMIT 1').get(id).id;
  const assess=(ids,confidence=0.8)=>runLoop(id,path,()=>({
    bindTools:()=>({invoke:messages=>messages.length===2
      ? call('log_search',{scope:'related'}) : new AIMessage('DONE')}),
    invoke:()=>({content:JSON.stringify({verdict:'uncertain',summary:'Check login activity.',
      confidence,evidence_event_ids:ids})})
  }));
  const mixed=(await assess([eventId,eventId,other,99999999,'x'])).assessment;
  assert.deepEqual(mixed.evidence_event_ids,[eventId]);
  assert.equal(mixed.status,'suggested');
  assert.ok(mixed.evidence[0].line);
  assert.deepEqual(mixed.rejected.map(r=>r.reason),['duplicate','outside_run','not_found','invalid_format']);
  const none=(await assess([other])).assessment;
  assert.equal(none.status,'untriaged');
  assert.equal(none.verdict,null);
  assert.equal(none.confidence,null);
  assert.equal((await assess([eventId],1.4)).assessment.reason,'invalid_output');
  let feedback;
  const data=await run(messages=>{
    if(messages.length===2) return call('log_search',{scope:'related'});
    feedback=messages.at(-1);
    if(messages.length===4) return call('ip_reputation',{ip:JSON.parse(messages[1].content).events[0].ip});
    return new AIMessage('DONE');
  });
  assert.ok(feedback instanceof ToolMessage);
  assert.equal(feedback.tool_call_id,'abc');
  assert.equal(JSON.parse(feedback.content).alertId,id);
  assert.deepEqual(data.steps.map(s=>s.name),['log_search','ip_reputation']);
  assert.equal(data.stop,'finished');
  const blocked=await run(messages=>messages.length===2
    ? call('log_search',{}) : call('process_tree',{eventId:20000}));
  assert.equal(blocked.stop,'blocked');
  assert.equal(blocked.assessment.reason,'incomplete');
  assert.equal(blocked.steps.length,1);
  let turns=0;
  const exhausted=await run(messages=>{
    turns++;
    if(turns===1) return call('ip_reputation',{ip:JSON.parse(messages[1].content).events[0].ip});
    if(turns===2) return call('log_search',{});
    return call('past_cases',{limit:1});
  });
  assert.equal(turns,3);
  assert.equal(exhausted.stop,'finished');
  const repeat=await run(()=>call('log_search',{}));
  assert.equal(repeat.steps.length,1);
  assert.equal(repeat.stop,'repeat');
  let n=0;
  const capped=await run(()=>call('log_search',{minutesBefore:++n}));
  assert.equal(capped.stop,'limit');
  assert.equal(n,6);
  await assert.rejects(run(()=>call('constructor',{})),{status:422});
  assert.equal(db.prepare('SELECT count(*) n FROM cases').get().n,0);
});
import { investigate } from '../src/agent/loop.js';
import { runWorker } from '../src/agent/tools/run-worker.js';

test('failed investigations preserve completed steps and hide internal errors',async()=>{
  for (const reason of ['tool_timeout','tool_error','model_error','timeout']) {
    const controller=new AbortController();
    const schema={safeParse:data=>({success:true,data})};
    const tools={
      first:{schema,invoke:async()=>JSON.stringify({ok:true})},
      second:{schema,invoke:async()=>{
        if(reason==='tool_error') throw Error('private');
        const url=new URL('data:text/javascript,setInterval(()=>{},1000)');
        return runWorker(url,{});
      }}
    };
    const model={invoke:async messages=>{
      if(messages.length>2){
        if(reason==='model_error') throw Error('private');
        if(reason==='timeout') controller.abort();
      }
      const name=messages.length===2?'first':'second';
      return new AIMessage({content:'',tool_calls:[{name,args:{},id:name}]});
    }};
    const result=await investigate(model,{},tools,controller.signal,75);
    assert.equal(result.stop,reason);
    assert.equal(result.steps.length,1);
    assert.ok(result.steps[0].durationMs>=0);
    assert.equal(result.failedTool,reason.startsWith('tool_')?'second':null);
    assert.ok(!JSON.stringify(result).includes('private'));
  }
});
