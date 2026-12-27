import { readFileSync } from 'node:fs';
import { openDatabase } from './db.js';

export function migrate(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const { user_version } = db.prepare('PRAGMA user_version').get();
    if (user_version > 1) throw new Error('Database is newer than this application');
    if (user_version === 0) {
      const file = new URL('../../database/migrations/001_events_alerts.sql', import.meta.url);
      db.exec(readFileSync(file, 'utf8'));
      db.exec('PRAGMA user_version = 1');
    }
    db.exec('COMMIT');
    return user_version === 0;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (import.meta.main) {
  const db = openDatabase();
  try {
    console.log(migrate(db) ? 'Applied migration 001' : 'Schema already at version 1');
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all();
    console.log('Tables:', tables.map(row => row.name).join(', '));
  } finally {
    db.close();
  }
}
