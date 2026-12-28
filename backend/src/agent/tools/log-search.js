import { runWorker, SearchError } from './run-worker.js';
import { databasePath } from '../../db.js';

export { SearchError };
// The backend supplies the file path. Model and HTTP input cannot choose it.
export async function searchLogs(input, path = databasePath) {
  const { alertId, minutesBefore = 5, minutesAfter = 5, scope = 'related' } = input;
  if (!Number.isSafeInteger(alertId) || alertId < 1) throw new SearchError(400, 'Invalid alert ID');
  if (![minutesBefore, minutesAfter].every(n => Number.isInteger(n) && n >= 0 && n <= 60))
    throw new SearchError(400, 'Choose 0 to 60 whole minutes on each side');
  if (!['related','host'].includes(scope)) throw new SearchError(400, 'Invalid search scope');

  const result = await runWorker(new URL('./log-worker.js', import.meta.url),
    { path, alertId, minutesBefore, minutesAfter, scope });
  if (!result) throw new SearchError(404, 'No evidence for this alert');
  return result;
}
