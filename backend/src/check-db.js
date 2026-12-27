import assert from 'node:assert/strict';
import { databasePath, openDatabase } from './db.js';

const db = openDatabase();
try {
  const { foreign_keys } = db.prepare('PRAGMA foreign_keys').get();
  const { journal_mode } = db.prepare('PRAGMA journal_mode').get();
  assert.equal(foreign_keys, 1);
  assert.equal(journal_mode, 'wal');
  assert.equal(db.prepare('SELECT 1 AS ok').get().ok, 1);
  console.log('Database:', databasePath);
  console.log('Foreign keys: ON');
  console.log('Journal mode:', journal_mode);
  console.log('Connection check passed');
} finally {
  db.close();
}
