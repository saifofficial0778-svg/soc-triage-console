import { Worker } from 'node:worker_threads';
import { databasePath } from '../../db.js';

export class SearchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// The backend supplies the file path. Model and HTTP input cannot choose it.
export async function searchLogs(input, path = databasePath) {
  const { alertId, minutesBefore = 5, minutesAfter = 5, scope = 'related' } = input;
  if (!Number.isSafeInteger(alertId) || alertId < 1) throw new SearchError(400, 'Invalid alert ID');
  if (![minutesBefore, minutesAfter].every(n => Number.isInteger(n) && n >= 0 && n <= 60))
    throw new SearchError(400, 'Choose 0 to 60 whole minutes on each side');
  if (!['related','host'].includes(scope)) throw new SearchError(400, 'Invalid search scope');

  // SQLite is synchronous. Isolate it so the API can enforce a deadline.
  const worker = new Worker(new URL('./log-worker.js', import.meta.url), {
    workerData: { path, alertId, minutesBefore, minutesAfter, scope }
  });
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new SearchError(504, 'Log search timed out')), 3000);
      worker.once('error', reject);
      worker.once('message', result => {
        if (!result) reject(new SearchError(404, 'No evidence for this alert'));
        else resolve(result);
      });
    });
  } finally {
    clearTimeout(timer);
    void worker.terminate();
  }
}
