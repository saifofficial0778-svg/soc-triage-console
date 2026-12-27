import { win32 } from 'node:path';

function isPowerShell(name) {
  return typeof name === 'string' && /^(powershell|pwsh)(\.exe)?$/i.test(win32.basename(name));
}

// Inspect logged arguments only. Never decode or execute a command.
export function hasEncodedCommand(data) {
  if (typeof data?.CommandLine !== 'string') return false;
  const args = Array.from(data.CommandLine.matchAll(/"([^"]*)"|(\S+)/g), m => m[1] ?? m[2]);
  if (!isPowerShell(data.NewProcessName || args[0])) return false;
  if (isPowerShell(args[0])) args.shift();
  for (const [i, arg] of args.entries()) {
    // Later tokens are script arguments or command text.
    if (/^-(command|c|file|f)$/i.test(arg)) return false;
    if (/^-(encodedcommand|enc|e)$/i.test(arg)) return Boolean(args[i + 1]);
  }
  return false;
}

export function detectPowerShell(db) {
  const rows = db.prepare([
    "SELECT id, raw_log FROM events e WHERE platform='windows' AND event_type='process_created'",
    "AND command_line IS NOT NULL AND instr(command_line, '-') > 0",
    "AND NOT EXISTS (SELECT 1 FROM alert_events ae JOIN alerts a ON a.id=ae.alert_id",
    "WHERE ae.event_id=e.id AND a.rule_id='PS001')"
  ].join(' ')).all();
  const create = db.prepare("INSERT INTO alerts(rule_id,title,severity,detected_at_ms) VALUES ('PS001','Encoded PowerShell command','high',?)");
  const link = db.prepare('INSERT INTO alert_events(alert_id,event_id) VALUES (?,?)');
  for (const row of rows) {
    const record = JSON.parse(row.raw_log);
    if (!hasEncodedCommand((record.Event ?? record).EventData)) continue;
    link.run(create.run(Date.now()).lastInsertRowid, row.id);
  }
}
