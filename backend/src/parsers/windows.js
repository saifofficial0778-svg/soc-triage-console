import { isIP } from 'node:net';

const types = new Map([
  [4624, 'login_success'], [4625, 'login_failed'], [4634, 'logout'],
  [4688, 'process_created'], [4720, 'user_created'], [4732, 'local_group_member_added']
]);

// JSON.parse validates the document. Track original array item boundaries
// separately because re-serializing a record would change its evidence.
function* records(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    yield [parsed, text.trim(), text.slice(0, text.search(/\S/)).split('\n').length];
    return;
  }
  let depth = 0, index = 0, line = 1, start = -1, firstLine;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
      continue;
    }
    if (depth === 1 && (c === ',' || c === ']')) {
      if (start !== -1) yield [parsed[index++], text.slice(start, i).trimEnd(), firstLine];
      start = -1;
    } else if (depth === 1 && start === -1 && !/\s/.test(c)) {
      start = i;
      firstLine = line;
    }
    if (c === '"') quoted = true;
    if (c === '[' || c === '{') depth++;
    if (c === ']' || c === '}') depth--;
  }
}

function field(value) {
  if (value == null || value === '-' || value === '') return null;
  if (typeof value !== 'string') throw new Error('Expected a text field');
  return value;
}

function pid(value) {
  if (value == null || value === '-' || value === '') return null;
  if (!['string','number'].includes(typeof value) || !/^(0x[\da-f]+|\d+)$/i.test(value)
      || !Number.isSafeInteger(Number(value))) throw new Error('Invalid process ID');
  return Number(value);
}

export function defenderFields(record) {
  const event = record?.Event ?? record;
  const system = event?.System ?? event;
  const id = Number(system?.EventID);
  if (id !== 1116 && id !== 1117) return null;
  const provider = system.Provider?.Name ?? system.ProviderName ?? system.Provider ?? event.ProviderName;
  const channel = system.Channel ?? event.Channel;
  if (provider ? !/^Microsoft-Windows-Windows Defender$/i.test(provider)
               : !/^Microsoft-Windows-Windows Defender\/Operational$/i.test(channel)) return null;
  const data = event.EventData ?? {};
  const read = key => String(data[key] ?? data[key.replaceAll(' ', '')] ?? '').trim();
  const code = read('Error Code');
  return {
    event_type: id === 1116 ? 'defender_detection' : 'defender_action',
    detectionId: read('Detection ID').replace(/[{}]/g, '').toLowerCase(),
    threat: read('Threat Name'), severity: read('Severity Name'), severityId: read('Severity ID'),
    action: read('Action Name'),
    result: !code ? 'Reported' : /^(0x)?0+$/i.test(code) ? 'Succeeded' : 'Failed'
  };
}

function normalize(record, raw, line, source) {
  const event = record?.Event ?? record;
  const system = event?.System ?? event;
  const data = event?.EventData ?? {};
  const id = system?.EventID;
  const host = field(system?.Computer);
  if (!host?.trim() || !['string','number'].includes(typeof id) || !/^\d{1,5}$/.test(id)
      || Number(id) > 65535 || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid EventID, Computer or EventData');
  }
  const time = system.TimeCreated?.SystemTime ?? system.TimeCreated;
  if (typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(time)
      || !Number.isFinite(Date.parse(time)) || new Date(time.slice(0,10)).toISOString().slice(0,10) !== time.slice(0,10)) {
    throw new Error('Invalid TimeCreated or missing UTC offset');
  }
  const ip = field(data.IpAddress);
  if (ip && !isIP(ip)) throw new Error('Invalid source IP');
  const defender = defenderFields(record);
  const process = Number(id) === 4688;
  return {
    occurred_at_ms: Date.parse(time), platform: 'windows', host,
    event_type: defender?.event_type ?? types.get(Number(id)) ?? 'windows_event',
    ...(defender && { defender }),
    username: field(Number(id) === 4732 ? data.MemberName : data.TargetUserName)
      ?? field(data.SubjectUserName),
    source_ip: ip,
    process_id: pid(process ? data.NewProcessId : data.ProcessId),
    parent_process_id: process ? pid(data.ProcessId) : null,
    command_line: process ? field(data.CommandLine) ?? field(data.NewProcessName) : null,
    source_file: source, line_number: line, raw_log: raw
  };
}

export function parseWindows(text, source) {
  const events = [], errors = [];
  try {
    for (const [record, raw, line] of records(text.replace(/^\uFEFF/, ''))) {
      try {
        events.push(normalize(record, raw, line, source));
      } catch (error) {
        errors.push({ line_number: line, reason: error.message });
      }
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const line = error.message.match(/line (\d+)/);
    errors.push({ line_number: line ? Number(line[1]) : null, reason: 'Invalid JSON document' });
  }
  return { events, errors };
}
