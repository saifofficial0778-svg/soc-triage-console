import { readFileSync } from 'node:fs';
import { generateLinux } from '../../scripts/generate-linux.mjs';
import { generateWindows, serializeWindows } from '../../scripts/generate-windows.mjs';
import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { ingestFiles } from './ingest.js';

function incidentFile(platform, name) {
  const url = new URL('../../samples/incidents/' + name, import.meta.url);
  return { name, platform, text: readFileSync(url, 'utf8').replace(/\r\n/g, '\n') };
}
export function loadSamples(db) {
  const result = ingestFiles(db, [
    { name: 'linux-normal.log', platform: 'linux', text: generateLinux().join('\n') + '\n' },
    { name: 'windows-normal.json', platform: 'windows', text: serializeWindows(generateWindows()) },
    incidentFile('linux', 'linux-incidents.log'),
    incidentFile('windows', 'windows-incidents.json')
  ]);
  // Only the sample loader writes reference data. Preserve existing labels.
  const url = new URL('../../samples/ip-reputation.json', import.meta.url);
  const entries = JSON.parse(readFileSync(url, 'utf8'));
  const add = db.prepare(`
    INSERT INTO ip_reputation(ip_address,reputation,reason,updated_at_ms)
    VALUES (?,?,?,?) ON CONFLICT(ip_address) DO NOTHING
  `);
  for (const entry of entries) add.run(entry.ip, entry.label, entry.reason, Date.now());
  return result;
}

if (import.meta.main) {
  const db = openDatabase();
  try {
    migrate(db);
    const start = performance.now();
    const result = loadSamples(db);
    console.log('Inserted:', result.inserted, 'Skipped:', result.skipped);
    console.log('Parse and write (ms):', Math.round(performance.now() - start));
    for (const row of db.prepare('SELECT platform, count(*) AS n FROM events GROUP BY platform').all()) {
      console.log(row.platform, row.n);
    }
  } finally {
    db.close();
  }
}
