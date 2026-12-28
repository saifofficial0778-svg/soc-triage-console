import { runLoop } from './loop.js';
import { model } from './tool-preview.js';

const retryDelays=[30000,60000,120000];

function recorder() {
  const rows=[];
  function add(kind,data,name=null,duration=null,usage={}) {
    rows.push({kind,data,name,duration,at:Date.now(),
      input:usage?.input_tokens ?? null,output:usage?.output_tokens ?? null});
  }
  function wrap(client) {
    return {async invoke(messages,options) {
      add('prompt',messages.map(m=>Array.isArray(m)?m:{
        role:m.getType(),content:m.content,calls:m.tool_calls,callId:m.tool_call_id
      }));
      const start=performance.now();
      const reply=await client.invoke(messages,options);
      add('model_response',{content:reply.content,calls:reply.tool_calls},
        null,Math.round(performance.now()-start),reply.usage_metadata);
      return reply;
    }};
  }
  return {rows,add,wrap};
}

// Never hold a SQLite write lock during inference.
export async function saveInvestigation(db,alertId,makeModel,owner) {
  const trace=recorder();
  const start=Date.now();
  let result;
  try {
    result=await runLoop(alertId,db.location(),makeModel,trace);
  } catch (error) {
    if (![422,502,504].includes(error.status)) throw error;
    const stop=error.status===422?'blocked':error.status===504?'timeout':'model_error';
    result={alertId,model,steps:[],stop,durationMs:Date.now()-start,
      assessment:{status:'untriaged',reason:'incomplete',evidence:[],evidence_event_ids:[],
        rejected:[],verdict:null,confidence:null,summary:null}};
  }
  const {assessment,stop,failedTool,durationMs}=result;
  const reason=stop==='finished'?assessment.reason:stop;
  const status=assessment.status==='suggested'?'completed':
    ['timeout','tool_timeout'].includes(reason)?'timed_out':'failed';
  if (reason) trace.add('error',{reason,failedTool});
  trace.add('verdict',{assessment,stop,failedTool});
  const total=key=>trace.rows.reduce((sum,row)=>row[key]==null?sum:(sum??0)+row[key],null);
  db.exec('BEGIN IMMEDIATE');
  try {
    // A completed run and queue acknowledgement must commit together.
    if (owner) {
      const claimed=db.prepare('DELETE FROM investigation_queue WHERE alert_id=? AND owner=? RETURNING retry_count').get(alertId,owner);
      if (!claimed) throw Error('Investigation lease lost');
      const delay=retryDelays[claimed.retry_count];
      if(delay && (reason==='model_error' || (reason==='timeout' && !failedTool))) {
        db.prepare(`INSERT INTO investigation_queue(alert_id,retry_count,next_retry_at)
          SELECT ?,?,? WHERE NOT EXISTS
          (SELECT 1 FROM cases WHERE alert_id=? AND human_verdict IS NOT NULL)`)
          .run(alertId,claimed.retry_count+1,Date.now()+delay,alertId);
      }
    }
    const created=db.prepare(`INSERT INTO cases(alert_id,created_at_ms) VALUES (?,?)
      ON CONFLICT(alert_id) DO NOTHING`).run(alertId,start);
    const caseId=db.prepare('SELECT id FROM cases WHERE alert_id=?').get(alertId).id;
    if (created.changes) db.prepare(`INSERT INTO case_history(case_id,action,occurred_at_ms)
      VALUES (?,'created',?)`).run(caseId,start);
    const runId=db.prepare(`INSERT INTO agent_runs(case_id,model,status,started_at_ms,
      finished_at_ms,input_tokens,output_tokens,error_message) VALUES(?,?,?,?,?,?,?,?)`)
      .run(caseId,model,status,start,start+durationMs,total('input'),total('output'),reason??null).lastInsertRowid;
    const write=db.prepare(`INSERT INTO agent_trace_steps(run_id,step_no,kind,occurred_at_ms,
      tool_name,content,duration_ms,input_tokens,output_tokens) VALUES(?,?,?,?,?,?,?,?,?)`);
    trace.rows.forEach((r,i)=>write.run(runId,i+1,r.kind,r.at,r.name,JSON.stringify(r.data),
      r.duration,r.input,r.output));
    if (status==='completed') {
      const updated=db.prepare(`UPDATE cases SET status='in_review',ai_verdict=?,confidence=?
        WHERE id=? AND human_verdict IS NULL AND status IN ('untriaged','in_review')`)
        .run(assessment.verdict,assessment.confidence,caseId);
      if (updated.changes) {
        const link=db.prepare('INSERT OR IGNORE INTO case_evidence(case_id,event_id) VALUES(?,?)');
        for (const id of assessment.evidence_event_ids) link.run(caseId,id);
      }
    }
    db.exec('COMMIT');
    return {...result,runId};
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const query=`SELECT r.id AS runId,r.model,r.status,r.started_at_ms AS started,
  r.duration_ms AS durationMs,r.input_tokens AS inputTokens,r.output_tokens AS outputTokens
  FROM agent_runs r JOIN cases c ON r.case_id=c.id WHERE c.alert_id=?`;

export function history(db,id) {
  return db.prepare(query+' ORDER BY r.id DESC').all(id);
}

export function readRun(db,id,runId) {
  const run=db.prepare(query+' AND r.id=?').get(id,runId);
  if (!run) return null;
  const trace=db.prepare(`SELECT step_no,kind,occurred_at_ms,tool_name,content,duration_ms,
    input_tokens,output_tokens FROM agent_trace_steps WHERE run_id=? ORDER BY step_no`)
    .all(runId).map(row=>({...row,content:JSON.parse(row.content)}));
  const steps=trace.filter(r=>r.kind==='tool_result').map(r=>r.content);
  const final=trace.find(r=>r.kind==='verdict')?.content;
  return {...run,alertId:id,steps,trace,...final};
}
