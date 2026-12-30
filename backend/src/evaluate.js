import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from './migrate.js';
import { loadSamples } from './load-samples.js';

function key({ rule, evidence }) {
  return JSON.stringify([rule, evidence.map(pair => JSON.stringify(pair)).sort()]);
}

export function score(expected, actual) {
  // Each expected incident can credit only one actual alert.
  const remaining = [...actual];
  const rows = expected.map(({ scenario, rule, file, lines }) => {
    const evidence = lines.map(line => [file, line]);
    const wanted = key({ rule, evidence });
    const index = remaining.findIndex(alert => key(alert) === wanted);
    const match = index < 0 ? null : remaining.splice(index, 1)[0];
    return { scenario, rule, file, lines: lines.join(','), alert: match?.id ?? null,
      result: match ? 'TP' : 'FN' };
  });
  const fp = remaining.length;
  const tp = actual.length - fp;
  const fn = expected.length - tp;
  const ratio = (a, b) => b ? a / b : null;
  return { rows, extra: remaining, tp, fp, fn,
    precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn) };
}

export function evaluateSamples() {
  const db = new DatabaseSync(':memory:');
  try {
    migrate(db);
    loadSamples(db);
    return scoreDetections(db);
  } finally {
    db.close();
  }
}

export function scoreDetections(db) {
  const count = db.prepare('SELECT count(*) AS n FROM events').get().n;
  const alerts = db.prepare('SELECT id, rule_id AS rule FROM alerts ORDER BY id').all();
  const evidence = db.prepare(`
    SELECT source_file, line_number FROM alert_events
    JOIN events ON events.id = alert_events.event_id WHERE alert_id = ?
  `);
  for (const alert of alerts) {
    alert.evidence = evidence.all(alert.id).map(e => [e.source_file, e.line_number]);
  }
  // Read labels only after detection has finished.
  const truth = JSON.parse(readFileSync(new URL('../../samples/ground-truth.json', import.meta.url)));
  if (count !== truth.totalEvents) throw new Error('Unexpected dataset size: ' + count);
  return { count, ...score(truth.expectedAlerts, alerts) };
}

if (import.meta.main) {
  const result = evaluateSamples();
  const percent = value => value === null ? 'N/A' : (100 * value).toFixed(1) + '%';
  console.log('Synthetic events:', result.count);
  console.table(result.rows);
  for (const alert of result.extra) console.log('FP:', JSON.stringify(alert));
  console.log('TP:', result.tp, 'FP:', result.fp, 'FN:', result.fn);
  console.log('Precision:', percent(result.precision), 'Recall:', percent(result.recall), 'F1:', percent(result.f1));
  if (result.fp || result.fn) process.exitCode = 1;
}
