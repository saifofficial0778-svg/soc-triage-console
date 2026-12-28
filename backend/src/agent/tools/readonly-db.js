import { DatabaseSync } from 'node:sqlite';

export function openReadOnly(path) {
  const db = new DatabaseSync(path, { readOnly: true, timeout: 500 });
  db.exec('PRAGMA query_only = ON');
  return db;
}
