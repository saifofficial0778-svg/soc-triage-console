import { config } from '../config.js';
import { randomUUID } from 'node:crypto';
import { saveInvestigation } from './history.js';

// A lease spans the configured model deadline plus time for final validation and storage.
// One atomic claim also serializes the API and console if both use the same DB.
export async function processNext(db,makeModel,now=Date.now()) {
  // A human may have decided a case while the previous worker was interrupted.
  db.prepare(`DELETE FROM investigation_queue WHERE lease_until<=? AND EXISTS
    (SELECT 1 FROM cases WHERE cases.alert_id=investigation_queue.alert_id AND human_verdict IS NOT NULL)`).run(now);
  const owner=randomUUID();
  const job=db.prepare(`UPDATE investigation_queue SET owner=?,lease_until=?
    WHERE alert_id=(SELECT min(alert_id) FROM investigation_queue WHERE lease_until<=? AND next_retry_at<=?
      AND NOT EXISTS (SELECT 1 FROM cases WHERE cases.alert_id=investigation_queue.alert_id AND human_verdict IS NOT NULL))
    AND NOT EXISTS (SELECT 1 FROM investigation_queue WHERE owner IS NOT NULL AND lease_until>?)
    RETURNING alert_id`).get(owner,now+config.leaseMs,now,now,now);
  if (!job) return false;
  try {
    await saveInvestigation(db,job.alert_id,makeModel,owner);
    return true;
  } catch (error) {
    // Busy model or storage failure: defer this job, never discard it.
    db.prepare('UPDATE investigation_queue SET owner=NULL,lease_until=? WHERE owner=?')
      .run(Date.now()+(error.status===409?2000:30000),owner);
    if (error.status!==409) throw error;
    return false;
  }
}

export function startQueue(db,makeModel) {
  let stopped=false,timer,current;
  async function tick() {
    let more=false;
    try { more=await processNext(db,makeModel); }
    catch(error) { console.error('Investigation queue retry scheduled',error.code??error.name); }
    if(!stopped) timer=setTimeout(schedule,more?0:1500);
  }
  function schedule(){current=tick()}
  schedule();
  return async ()=>{
    stopped=true;
    clearTimeout(timer);
    await current;
  };
}
