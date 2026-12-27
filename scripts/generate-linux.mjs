import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const linuxNormalCount = 9994;
const output = new URL('../samples/synthetic/linux-normal.log', import.meta.url);
const users = ['asha', 'dev', 'ira', 'omar', 'zoya'];
const hosts = ['lab-files', 'lab-app', 'lab-backup'];

// A fixed starting value makes the same choices on every run.
function seededPicker(seed) {
  return function pick(items) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return items[Math.floor((seed / 2 ** 32) * items.length)];
  };
}

export function generateLinux() {
  const pick = seededPicker(42);
  const start = Date.UTC(2026, 11, 21);
  const lines = [];
  for (let i = 0; i < linuxNormalCount; i++) {
    const time = new Date(start + i * 30000).toISOString();
    const host = pick(hosts);
    const user = pick(users);
    const ip = '192.0.2.' + (20 + users.indexOf(user));
    const pid = 2000 + i;
    const port = 40000 + i;
    // One isolated typo every 30 minutes, never a burst.
    let message;
    if (i % 2880 === 1200) {
      message = 'systemd[1]: Finished Daily apt download activities.';
    } else if (i % 120 === 34) {
      message = `CRON[${pid}]: (root) CMD (run-parts /etc/cron.hourly)`;
    } else if (i % 60 === 7) {
      message = `sshd[${pid}]: Failed password for ${user} from ${ip} port ${port} ssh2`;
    } else {
      message = pick([
        `sshd[${pid}]: Accepted publickey for ${user} from ${ip} port ${port} ssh2`,
        `sudo: ${user} : TTY=pts/0 ; PWD=/home/${user} ; USER=root ; COMMAND=/usr/bin/systemctl status cron`,
        'systemd[1]: Started Session ' + pid + ' of User ' + user + '.'
      ]);
    }
    lines.push(`${time} ${host} ${message}`);
  }
  return lines;
}

if (import.meta.main) {
  const lines = generateLinux();
  mkdirSync(new URL('.', output), { recursive: true });
  writeFileSync(output, lines.join('\n') + '\n', 'utf8');
  console.log('Synthetic Linux events:', lines.length);
  console.log('File:', fileURLToPath(output));
}
