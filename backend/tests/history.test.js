import { SearchError } from '../src/agent/tools/run-worker.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { AIMessage } from '@langchain/core/messages';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { saveInvestigation,history,readRun } from '../src/agent/history.js';

test('history isolates runs, rolls back write failures and preserves human decisions',async t=>{
  const dir=mkdtempSync(join(import.meta.dirname,'history-'));
  const path=join(dir,'test.sqlite');
  const db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  const id=db.prepare("SELECT id FROM alerts WHERE rule_id='BF001'").get().id;
  const event=db.prepare('SELECT event_id FROM alert_events WHERE alert_id=?').get(id).event_id;
  const usage_metadata={input_tokens:10,output_tokens:2,total_tokens:12};
  const fake=verdict=>()=>({
    bindTools:()=>({invoke:messages=>new AIMessage({usage_metadata,
      content:messages.length===2?'':'DONE',tool_calls:messages.length===2?
        [{name:'log_search',args:{},id:'1'}]:[]})}),
    invoke:()=>({usage_metadata,content:JSON.stringify({verdict,confidence:0.7,
      summary:'Verify logins',evidence_event_ids:[event,999999]})})
  });
  const first=await saveInvestigation(db,id,fake('uncertain'));
  const saved=readRun(db,id,first.runId);
  assert.equal(saved.status,'completed');
  assert.equal(saved.inputTokens,30);
  assert.equal(saved.outputTokens,6);
  assert.deepEqual(saved.steps,first.steps);
  assert.deepEqual(saved.assessment.evidence_event_ids,[event]);
  assert.equal(saved.assessment.rejected.length,1);
  assert.equal(readRun(db,id+1,first.runId),null);
  assert.deepEqual(saved.trace.map(r=>r.kind),['prompt','model_response','tool_call',
    'tool_result','prompt','model_response','prompt','model_response','verdict']);
  const failed=await saveInvestigation(db,id,()=>{throw Error('private')});
  assert.equal(readRun(db,id,failed.runId).status,'failed');
  assert.equal(JSON.stringify(readRun(db,id,failed.runId)).includes('private'),false);
  const slow=await saveInvestigation(db,id,()=>{throw new SearchError(504,'Local model timed out')});
  assert.equal(readRun(db,id,slow.runId).status,'timed_out');
  assert.equal(db.prepare('SELECT ai_verdict FROM cases').get().ai_verdict,'uncertain');
  db.exec("INSERT INTO users(username,password_hash) VALUES('test','fixture'); UPDATE cases SET human_verdict='uncertain',status='reviewed',decided_at_ms=1,decided_by=1");
  await saveInvestigation(db,id,fake('true_positive'));
  assert.equal(db.prepare('SELECT ai_verdict FROM cases').get().ai_verdict,'uncertain');
  assert.deepEqual(readRun(db,id,first.runId),saved);
  db.exec("CREATE TRIGGER fail_save BEFORE INSERT ON agent_trace_steps BEGIN SELECT RAISE(ABORT,'test rollback'); END");
  await assert.rejects(saveInvestigation(db,id,fake('uncertain')),/test rollback/);
  assert.equal(history(db,id).length,4);
  assert.equal(db.prepare('SELECT count(*) n FROM cases').get().n,1);
});
