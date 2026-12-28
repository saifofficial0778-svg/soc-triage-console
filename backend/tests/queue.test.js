import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { processNext } from '../src/agent/queue.js';
import { SearchError } from '../src/agent/tools/run-worker.js';

test('auto queue deduplicates, survives restart, serializes, and records fallback once',async t=>{
  const dir=mkdtempSync(join(import.meta.dirname,'queue-'));
  const path=join(dir,'test.sqlite');
  let db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  loadSamples(db);
  const count=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
  assert.equal(count('investigation_queue'),3);
  db.close();
  db=new DatabaseSync(path);
  const offline=()=>{throw Error('offline')};
  const first=processNext(db,offline);
  assert.equal(await processNext(db,offline),false);
  assert.equal(await first,true);
  assert.equal(count('investigation_queue'),2);
  assert.equal(await processNext(db,()=>{throw new SearchError(409,'busy')}),false);
  assert.equal(count('investigation_queue'),2);
  db.exec("UPDATE investigation_queue SET owner='lost',lease_until=1");
  db.exec("CREATE TRIGGER rollback_test BEFORE INSERT ON agent_runs BEGIN SELECT RAISE(ABORT,'test rollback'); END");
  await assert.rejects(processNext(db,offline),/test rollback/);
  assert.equal(count('investigation_queue'),2);
  db.exec('DROP TRIGGER rollback_test');
  while(await processNext(db,offline,Date.now()+60000)) {}
  loadSamples(db);
  assert.equal(count('investigation_queue'),0);
  assert.equal(count('agent_runs'),3);
  assert.equal(db.prepare("SELECT count(*) n FROM cases WHERE status='untriaged'").get().n,3);
});

test('unreachable Ollama endpoint saves an untriaged case and releases the next job',async t=>{
  const {ChatOllama}=await import('@langchain/ollama');
  const {createServer}=await import('node:net');
  const {once}=await import('node:events');
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const baseUrl='http://127.0.0.1:'+server.address().port;
  await new Promise(resolve=>server.close(resolve));
  const dir=mkdtempSync(join(import.meta.dirname,'offline-'));
  const db=new DatabaseSync(join(dir,'test.sqlite'));
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  const offline=()=>new ChatOllama({model:'qwen2.5:7b',baseUrl,maxRetries:0});
  for(let i=1;i<=2;i++){
    assert.equal(await processNext(db,offline),true);
    const row=db.prepare('SELECT c.status,c.ai_verdict,r.error_message FROM agent_runs r JOIN cases c ON c.id=r.case_id WHERE r.id=?').get(i);
    assert.equal(row.status,'untriaged');
    assert.equal(row.ai_verdict,null);
    assert.equal(row.error_message,'model_error');
    assert.ok(db.prepare("SELECT 1 FROM agent_trace_steps WHERE run_id=? AND kind='error'").get(i));
  }
  assert.equal(db.prepare('SELECT count(*) n FROM investigation_queue').get().n,1);
});
