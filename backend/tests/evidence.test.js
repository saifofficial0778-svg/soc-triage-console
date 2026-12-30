import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { once } from 'node:events';
import { migrate } from '../src/migrate.js';
import { createApp } from './fixtures/app.js';
import { loadSamples } from '../src/load-samples.js';
import { createInvestigation } from '../src/agent/investigation.js';

test('evidence validation',async t=>{
  const dir=mkdtempSync(join(import.meta.dirname,'evidence-'));
  const path=join(dir,'test.sqlite');
  const db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})});
  migrate(db);
  loadSamples(db);
  const alert=rule=>db.prepare('SELECT id FROM alerts WHERE rule_id=?').get(rule).id;
  const bf=alert('BF001');
  const run=createInvestigation(bf,path);
  const logs=JSON.parse(await run.tools.log_search.invoke({}));
  const first=logs.events[0].id;
  await t.test('only exact retrieved IDs survive',()=>{
    const result=run.validate([first,first,1,999999,'1',-1,2.2,null]);
    assert.deepEqual(result.evidence_event_ids,[first]);
    assert.equal(result.accepted[0].line,1);
    assert.deepEqual(result.rejected.map(r=>r.reason),['duplicate','outside_run','not_found',...Array(4).fill('invalid_format')]);
    assert.throws(()=>run.validate(Array(101).fill(first)),{status:400});
    assert.throws(()=>run.validate(null),{status:400});
  });
  await t.test('fresh attempts and past cases authorize nothing',async()=>{
    const retry=createInvestigation(bf,path);
    await retry.tools.past_cases.invoke({});
    assert.equal(retry.validate([first]).status,'untriaged');
    assert.equal(run.validate([]).status,'untriaged');
    await retry.tools.ip_reputation.invoke({ip:'192.0.2.240'});
    assert.deepEqual(retry.validate([first]).evidence_event_ids,[first]);
  });
  await t.test('process evidence excludes PID and cross-alert IDs',async()=>{
    const ps=createInvestigation(alert('PS001'),path);
    const eventId=db.prepare('SELECT event_id FROM alert_events WHERE alert_id=?').get(alert('PS001')).event_id;
    const tree=JSON.parse(await ps.tools.process_tree.invoke({eventId}));
    const parent=tree.nodes[0];
    assert.deepEqual(ps.validate([parent.pid,parent.eventId,eventId,first]).evidence_event_ids,[parent.eventId,eventId]);
    assert.equal(run.validate([parent.eventId]).status,'untriaged');
  });
  await t.test('HTTP preview ignores forged permissions',async()=>{
    const server=createApp(db).listen(0,'127.0.0.1');
    await once(server,'listening');
    try {
      const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/alerts/'+bf+'/check-evidence',
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({evidence_event_ids:[first,1],retrieved:[1]})});
      const result=await res.json();
      assert.deepEqual(result.evidence_event_ids,[first]);
      assert.equal(result.retrieved.length,6);
      assert.equal(db.prepare('SELECT count(*) n FROM cases').get().n,0);
    }finally{await new Promise(resolve=>server.close(resolve))}
  });
  await t.test('SQLite existence is rechecked after retrieval',()=>{
    db.prepare('DELETE FROM alert_events WHERE event_id=?').run(first);
    db.prepare('DELETE FROM events WHERE id=?').run(first);
    assert.equal(run.validate([first]).rejected[0].reason,'not_found');
  });
});
