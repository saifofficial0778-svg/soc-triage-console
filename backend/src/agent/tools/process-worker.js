import { parentPort, workerData } from 'node:worker_threads';
import { win32 } from 'node:path';
import { openReadOnly } from './readonly-db.js';

const { path, alertId, eventId } = workerData;
const db = openReadOnly(path);

function trace() {
  let current = db.prepare(`
    SELECT e.* FROM events e JOIN alert_events ae ON ae.event_id=e.id
    WHERE ae.alert_id=? AND e.id=? AND e.event_type='process_created'
      AND e.platform='windows' AND e.process_id IS NOT NULL
  `).get(alertId,eventId);
  if (!current) return null;

  // PID values are reused. Choose the closest earlier creation on this host.
  const parents = db.prepare(`
    SELECT * FROM events WHERE host=? AND platform='windows'
      AND event_type='process_created' AND process_id=? AND occurred_at_ms<=?
    ORDER BY occurred_at_ms DESC,id DESC LIMIT 2
  `);
  const nodes = [];
  const seen = new Set();
  let stop;
  while (current) {
    seen.add(current.id);
    const record = JSON.parse(current.raw_log);
    const image = (record.Event ?? record).EventData?.NewProcessName;
    const parent = current.parent_process_id;
    nodes.push({
      eventId:current.id, pid:current.process_id, parentPid:parent,
      name: typeof image==='string' && image ? win32.basename(image).slice(0,256) : 'Unknown image',
      user:current.username, time:current.occurred_at_ms,
      file:current.source_file, line:current.line_number,
      raw:current.raw_log.slice(0,2048), clipped:current.raw_log.length>2048
    });
    if (!parent) {stop='no_parent'; break;}
    if (nodes.length===5) {stop='depth_limit'; break;}
    const [first,second] = parents.all(current.host,parent,current.occurred_at_ms);
    if (!first) {stop='missing'; break;}
    if (first.occurred_at_ms===second?.occurred_at_ms) {stop='ambiguous'; break;}
    if (seen.has(first.id)) {stop='cycle'; break;}
    current=first;
  }
  return { alertId, eventId, host:current.host, stop, nodes:nodes.reverse() };
}

try {
  db.exec('BEGIN');
  const result=trace();
  db.exec('COMMIT');
  parentPort.postMessage(result);
} finally { db.close(); }
