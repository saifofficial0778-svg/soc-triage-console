import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const output = new URL('../samples/synthetic/windows-normal.json', import.meta.url);
const users = ['asha', 'dev', 'ira', 'omar', 'zoya'];

export function generateWindows() {
  const events = [];
  let seed = 43;
  const pick = items => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return items[Math.floor(seed / 2 ** 32 * items.length)];
  };

  function add(Computer, EventID, EventData) {
    const index = events.length;
    const TimeCreated = new Date(Date.UTC(2026, 11, 21) + index * 30000).toISOString();
    events.push({ EventRecordID: index + 1, EventID, TimeCreated, Computer, EventData });
  }

  // Ordinary account creation does not grant administrator membership.
  for (const name of ['lab-intern', 'lab-trainee']) {
    add('LAB-DC-01', 4720, { SubjectUserName: 'lab-admin', TargetUserName: name });
  }

  // Two account events plus 1,666 complete six-event sessions.
  for (let i = 0; i < 1666; i++) {
    const user = pick(users);
    const number = users.indexOf(user) + 1;
    const host = 'OFFICE-PC-0' + number;
    const login = { TargetUserName: user, IpAddress: '192.0.2.' + (100 + number), LogonType: 10 };
    const id = '0x' + (4096 + i).toString(16);
    const session = { TargetUserName: user, TargetLogonId: id, LogonType: 10 };
    const typo = i % 10 === 0;
    if (typo) add(host, 4625, { ...login, Status: '0xc000006d', SubStatus: '0xc000006a' });
    add(host, 4624, { ...login, ...session });

    const shell = 5000 + i * 5;
    for (let j = 0; j < (typo ? 3 : 4); j++) {
      const path = j === 0 ? 'explorer.exe' : pick(['System32\\notepad.exe', 'System32\\mspaint.exe', 'System32\\cmd.exe']);
      const image = 'C:\\Windows\\' + path;
      add(host, 4688, {
        SubjectUserName: user, SubjectLogonId: id,
        NewProcessId: '0x' + (shell + j).toString(16),
        ProcessId: '0x' + (j === 0 ? 800 : shell).toString(16),
        NewProcessName: image, CommandLine: image
      });
    }
    add(host, 4634, session);
  }
  return events;
}

export function serializeWindows(events) {
  return '[\n' + events.map(event => JSON.stringify(event)).join(',\n') + '\n]\n';
}

if (import.meta.main) {
  const events = generateWindows();
  mkdirSync(new URL('.', output), { recursive: true });
  writeFileSync(output, serializeWindows(events), 'utf8');
  console.log('Synthetic Windows events:', events.length);
  console.log('File:', fileURLToPath(output));
}
