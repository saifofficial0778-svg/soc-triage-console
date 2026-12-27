import { readFileSync } from 'node:fs';
import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { ingestFiles } from './ingest.js';

const files = ['linux-normal.log', 'windows-normal.json'].map(name => ({
  name, platform: name.split('-')[0],
  text: readFileSync(new URL('../../samples/synthetic/' + name, import.meta.url), 'utf8')
}));
const db = openDatabase();
try {
  migrate(db);
  const start = performance.now();
  const result = ingestFiles(db, files);
  console.log('Inserted:', result.inserted, 'Skipped:', result.skipped);
  console.log('Parse and write (ms):', Math.round(performance.now() - start));
  for (const row of db.prepare('SELECT platform, count(*) AS n FROM events GROUP BY platform').all()) {
    console.log(row.platform, row.n);
  }
} finally {
  db.close();
}
