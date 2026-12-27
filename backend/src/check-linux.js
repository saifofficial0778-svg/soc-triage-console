import { readFileSync } from 'node:fs';
import { parseLinux } from './parsers/linux.js';

const sample = new URL('../../samples/synthetic/linux-normal.log', import.meta.url);
const { events, errors } = parseLinux(readFileSync(sample, 'utf8'), 'linux-normal.log');
console.log('Parsed:', events.length, 'Errors:', errors.length);
console.log('Failed logins:', events.filter(e => e.event_type === 'login_failed').length);
console.log(events.find(e => e.event_type === 'login_failed'));
if (errors.length) {
  console.error(errors.slice(0, 5));
  process.exitCode = 1;
}
