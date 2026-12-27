import { generateLinux } from '../../scripts/generate-linux.mjs';
import { generateWindows, serializeWindows } from '../../scripts/generate-windows.mjs';
import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { ingestFiles } from './ingest.js';

// Generate the same bytes as the CLI fixtures, even on a fresh checkout.
export function loadSamples(db) {
  return ingestFiles(db, [
    { name: 'linux-normal.log', platform: 'linux', text: generateLinux().join('\n') + '\n' },
    { name: 'windows-normal.json', platform: 'windows', text: serializeWindows(generateWindows()) }
  ]);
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
