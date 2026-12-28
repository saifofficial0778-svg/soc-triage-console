import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { migrate } from '../src/migrate.js';
import { loadSamples } from '../src/load-samples.js';
import { processNext } from '../src/agent/queue.js';
import { readRun } from '../src/agent/history.js';

const dir=mkdtempSync(join(import.meta.dirname,'live-'));
const db=new DatabaseSync(join(dir,'test.sqlite'));
try {
  migrate(db);
  loadSamples(db);
  const only=process.argv[2];
  if(only) db.prepare('DELETE FROM investigation_queue WHERE alert_id NOT IN (SELECT id FROM alerts WHERE rule_id=?)').run(only);
  const alerts=db.prepare('SELECT id,rule_id FROM alerts ORDER BY id').all().filter(a=>!only || a.rule_id===only);
  assert.equal(alerts.length,only?1:3);
  let passed=0;
  for (const a of alerts){
    assert.ok(await processNext(db));
    const {id}=db.prepare('SELECT r.id FROM agent_runs r JOIN cases c ON r.case_id=c.id WHERE c.alert_id=?').get(a.id);
    const run=readRun(db,a.id,id);
    const direct=db.prepare('SELECT event_id FROM alert_events WHERE alert_id=?').all(a.id);
    const refs=run.assessment.evidence;
    if (a.rule_id==='PS001') {
      const allowed=new Set(direct.map(row=>row.event_id));
      for(const step of run.steps) if(step.name==='process_tree')
        for(const node of step.result.nodes) allowed.add(node.eventId);
      assert.ok(refs.every(e=>allowed.has(e.id)));
    }
    const linked=refs.some(e=>direct.some(row=>row.event_id===e.id));
    const exact=refs.every(e=>db.prepare('SELECT 1 FROM events WHERE id=? AND source_file=? AND line_number=?').get(e.id,e.file,e.line));
    console.log(a.rule_id,run.status,run.stop,run.durationMs,run.assessment.verdict,refs.map(e=>e.id),linked,exact);
    console.log(run.trace.filter(t=>['tool_call','error'].includes(t.kind)).map(t=>[t.tool_name,t.content]));
    if(run.status==='completed' && linked && exact) passed++;
  }
  assert.equal(passed,alerts.length);
} finally {db.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})}
