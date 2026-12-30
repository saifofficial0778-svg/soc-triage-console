import { readFileSync } from 'node:fs';
import { openDatabase } from './db.js';

const migrations = ['001_events_alerts.sql', '002_cases.sql', '003_agent.sql', '004_ingestion.sql', '005_queue.sql', '006_retry.sql', '007_ingestion_status.sql'];

export function migrate(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const { user_version } = db.prepare('PRAGMA user_version').get();
    if (user_version > migrations.length) throw new Error('Database is newer than this application');
    for (let i = user_version; i < migrations.length; i++) {
      const file = new URL('../../database/migrations/' + migrations[i], import.meta.url);
      db.exec(readFileSync(file, 'utf8'));
      db.exec('PRAGMA user_version = ' + (i + 1));
    }
    db.exec('COMMIT');
    return user_version < migrations.length;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (import.meta.main) {
  const db = openDatabase();
  try {
    const changed = migrate(db);
    console.log(changed ? 'Updated schema to version' : 'Schema already at version', migrations.length);
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all();
    console.log('Tables:', tables.map(row => row.name).join(', '));
  } finally {
    db.close();
  }
}
