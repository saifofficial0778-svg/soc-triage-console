import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Resolve relative to this module so the working directory does not matter.
const dataDir = new URL('../../data/', import.meta.url);
export const databasePath = fileURLToPath(new URL('soc.sqlite', dataDir));

export function openDatabase() {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(databasePath, { enableForeignKeyConstraints: true });
  try {
    db.exec('PRAGMA journal_mode = WAL');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
