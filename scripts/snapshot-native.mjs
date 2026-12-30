import { DatabaseSync, backup } from 'node:sqlite';
import { linkSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const target = process.argv[2];
const temp = target + '.' + randomUUID() + '.tmp';
const source = new DatabaseSync(fileURLToPath(new URL('../data/soc.sqlite',import.meta.url)),{readOnly:true});
try {
  if (source.prepare('SELECT count(*) AS n FROM investigation_queue').get().n)
    throw Error('Finish pending investigations before taking the first snapshot.');
  await backup(source,temp);
  const copy = new DatabaseSync(temp,{readOnly:true});
  try {
    if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
      throw Error('Snapshot integrity check failed.');
  } finally { copy.close(); }
  // Atomic publication on NTFS. Never replace a pre-existing database.
  linkSync(temp,target);
} finally {
  source.close();
  try { unlinkSync(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
