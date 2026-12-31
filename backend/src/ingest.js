import { detectDefender } from './rules/defender.js';
import { detectPowerShell } from './rules/powershell.js';
import { detectAdminAddition } from './rules/admin-addition.js';
import { detectBruteForce } from './rules/brute-force.js';
import { createHash } from 'node:crypto';
import { parseLinux } from './parsers/linux.js';
import { parseWindows } from './parsers/windows.js';
export class InputError extends Error {}

function prepareFile({ platform, name, text, options }) {
  const parser = platform === 'linux' ? parseLinux : platform === 'windows' ? parseWindows : null;
  if (!parser || !name || typeof text !== 'string') throw new InputError('Invalid input file');
  const { events, errors } = parser(text, name, options);
  if (errors.length) {
    const first = errors[0];
    throw new InputError(name + ': ' + errors.length + ' parse errors. First at line '
      + (first.line_number ?? 'unknown') + ': ' + first.reason);
  }
  if (!events.length) throw new InputError(name + ': no events');
  return { events, hash: createHash('sha256').update(text).digest('hex') };
}

export function ingestFiles(db, files) {
  // Validate the entire batch before taking the SQLite write lock.
  const batches = files.map(prepareFile);
  const insert = db.prepare([
    'INSERT INTO events (occurred_at_ms, platform, host, event_type, username, source_ip,',
    'process_id, parent_process_id, command_line, source_file, line_number, raw_log,',
    'source_hash, source_position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    'ON CONFLICT(platform, source_hash, source_position) DO NOTHING'
  ].join(' '));
  let inserted = 0, total = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { events, hash } of batches) {
      for (const [i, e] of events.entries()) {
        inserted += insert.run(e.occurred_at_ms, e.platform, e.host, e.event_type,
          e.username, e.source_ip, e.process_id, e.parent_process_id, e.command_line,
          e.source_file, e.line_number, e.raw_log, hash, i + 1).changes;
        total++;
      }
    }
    detectBruteForce(db);
    detectAdminAddition(db);
    detectPowerShell(db);
    detectDefender(db);
    if (total) db.prepare(`INSERT INTO ingestion_status VALUES(1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET imported_at_ms=excluded.imported_at_ms,
      inserted=excluded.inserted, skipped=excluded.skipped`).run(Date.now(), inserted, total-inserted);
    db.exec('COMMIT');
    return { inserted, skipped: total - inserted };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
