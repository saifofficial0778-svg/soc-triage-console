import { isIP } from 'node:net';

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const header = /^(?:<\d{1,3}>)?([A-Z][a-z]{2} +\d{1,2} \d\d:\d\d:\d\d|\d{4}-\S+)\s+(\S+)\s+([\w./-]+)(?:\[(\d+)\])?:\s*(.+)$/;

function timestamp(value, { year, offset }) {
  // Traditional syslog omits the year and UTC offset.
  if (value.includes(' ')) {
    if (!Number.isInteger(year) || !offset) throw new Error('Missing syslog year or UTC offset');
    const [month, day, clock] = value.split(/ +/);
    const number = String(months.indexOf(month) + 1).padStart(2, '0');
    value = year + '-' + number + '-' + day.padStart(2, '0') + 'T' + clock + offset;
  }
  const iso = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;
  const match = iso.exec(value);
  const ms = Date.parse(value);
  if (!match || !Number.isFinite(ms) ||
      new Date(match[1]).toISOString().slice(0, 10) !== match[1]) {
    throw new Error('Invalid timestamp or missing UTC offset');
  }
  return ms;
}

function details(service, message) {
  if (service === 'sshd' || service === 'sshd-session') {
    const login = /^(Accepted|Failed) \S+ for (?:invalid user )?(\S+) from (\S+) port \d+\b/.exec(message);
    if (login) {
      if (!isIP(login[3])) throw new Error('Invalid SSH source IP');
      return {
        event_type: login[1] === 'Accepted' ? 'login_success' : 'login_failed',
        username: login[2], source_ip: login[3]
      };
    }
    if (/^(Accepted|Failed) (password|publickey)\b/.test(message)) throw new Error('Incomplete SSH login');
  }
  if (service === 'sudo') {
    const sudo = /^(\S+)\s*:\s*.*?;\s*COMMAND=(.+)$/.exec(message);
    if (sudo) return { event_type: 'sudo_command', username: sudo[1], command_line: sudo[2] };
  }
  if (service.toLowerCase() === 'cron') {
    const task = /^\(([^)]+)\) CMD \((.+)\)$/.exec(message);
    if (task) return { event_type: 'cron_job', username: task[1], command_line: task[2] };
  }
  if (service === 'systemd') {
    const session = /^Started Session \S+ of User (.+)\.$/.exec(message);
    if (session) return { event_type: 'session_started', username: session[1] };
    return { event_type: 'systemd_activity' };
  }
  return { event_type: 'syslog' };
}

export function parseLinuxLine(raw, source, number, options = {}) {
  const fields = header.exec(raw);
  if (!fields) throw new Error('Invalid syslog header');
  const [, time, host, service, pid, message] = fields;
  if (pid && !Number.isSafeInteger(Number(pid))) throw new Error('Invalid process ID');
  return {
    occurred_at_ms: timestamp(time, options), platform: 'linux', host,
    username: null, source_ip: null, process_id: pid ? Number(pid) : null,
    parent_process_id: null, command_line: null,
    source_file: source, line_number: number, raw_log: raw,
    ...details(service, message)
  };
}

export function parseLinux(text, source, options = {}) {
  const events = [];
  const errors = [];
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, index) => {
    if (!raw.trim()) return;
    try {
      events.push(parseLinuxLine(raw, source, index + 1, options));
    } catch (error) {
      errors.push({ line_number: index + 1, reason: error.message });
    }
  });
  return { events, errors };
}
