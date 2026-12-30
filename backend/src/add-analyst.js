import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { addAnalyst } from './auth.js';

const db = openDatabase();
try {
  migrate(db);
  await addAnalyst(db, process.env.SOC_USERNAME, process.env.SOC_PASSWORD);
  console.log('Analyst account created.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  db.close();
}
