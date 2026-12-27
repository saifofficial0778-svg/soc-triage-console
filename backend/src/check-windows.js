import { readFileSync } from 'node:fs';
import { parseWindows } from './parsers/windows.js';

const sample = new URL('../../samples/synthetic/windows-normal.json', import.meta.url);
const { events, errors } = parseWindows(readFileSync(sample, 'utf8'), 'windows-normal.json');
console.log('Parsed:', events.length, 'Errors:', errors.length);
for (const [type, rows] of Object.entries(Object.groupBy(events, e => e.event_type))) {
  console.log(type, rows.length);
}
console.log(events.find(e => e.event_type === 'process_created'));
if (errors.length) {
  console.error(errors.slice(0, 5));
  process.exitCode = 1;
}
