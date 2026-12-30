import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { migrate } from './migrate.js';
import { loadSamples } from './load-samples.js';
import { scoreDetections } from './evaluate.js';
import { saveInvestigation } from './agent/history.js';
import { config } from './config.js';

export function summarizeTriage(detections, runs) {
  const rows = detections.rows.map(({rule,alert,result}) => {
    const run = runs.get(alert);
    return {
      rule, detection:result,
      verdict: !alert ? 'missed' : run?.verdict ?? 'untriaged',
      confidence:run?.confidence ?? null, direct:run?.direct ?? null,
      ms:run?.ms ?? null, reason:run?.reason ?? null
    };
  });
  const count = verdict => rows.filter(row=>row.verdict===verdict).length;
  return {rows, supported:count('true_positive'), dismissed:count('false_positive'),
    uncertain:count('uncertain'), untriaged:count('untriaged'), missed:count('missed')};
}

export async function evaluateTriage() {
  // The agent's read-only workers need a file, not an in-memory SQLite connection.
  const dir = mkdtempSync(join(import.meta.dirname, '../triage-run-'));
  const db = new DatabaseSync(join(dir,'synthetic.sqlite'));
  try {
    migrate(db);
    loadSamples(db);
    const runs = new Map();
    const direct = db.prepare('SELECT event_id FROM alert_events WHERE alert_id=?');
    for (const {id,rule_id} of db.prepare('SELECT id,rule_id FROM alerts ORDER BY id').all()) {
      const {assessment:a,durationMs,stop} = await saveInvestigation(db,id);
      const ids = new Set(direct.all(id).map(event=>event.event_id));
      const row = {verdict:a.verdict,confidence:a.confidence,ms:durationMs,
        direct:a.evidence_event_ids.some(event=>ids.has(event)),
        reason:stop==='finished' ? a.reason ?? null : stop};
      runs.set(id,row);
      console.log(rule_id, row, a.summary ?? '');
    }
    // Only read the evaluation key after every investigation finishes.
    const detection = scoreDetections(db);
    const triage = summarizeTriage(detection,runs);
    console.table(triage.rows);
    const {count,tp,fp,fn,precision,recall,f1} = detection;
    console.log({count,tp,fp,fn,precision,recall,f1});
    for (const extra of detection.extra) console.log('Unmatched detection',extra,runs.get(extra.id));
    console.log('Verdict accuracy: N/A (detection labels only)');
    return { detection, triage };
  } finally {
    db.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}

if (import.meta.main) {
  console.log('Local synthetic evaluation', config.agent.model, config.agent.deadlineMs, 'ms per alert');
  const {detection,triage} = await evaluateTriage();
  if (detection.fp || detection.fn || triage.untriaged || triage.rows.some(r=>!r.direct))
    process.exitCode=1;
}
