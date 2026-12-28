import { databasePath } from '../../db.js';
import { runWorker, SearchError } from './run-worker.js';

export async function lookupPastCases(alertId, limit = 5, path = databasePath) {
  if (!Number.isSafeInteger(alertId) || alertId < 1)
    throw new SearchError(400, 'Invalid alert ID');
  if (!Number.isInteger(limit) || limit < 1 || limit > 5)
    throw new SearchError(400, 'Choose a limit from 1 to 5');
  const result = await runWorker(new URL('./past-cases-worker.js', import.meta.url),
    { path, alertId, limit });
  if (!result) throw new SearchError(404, 'Alert not found');
  return result;
}
