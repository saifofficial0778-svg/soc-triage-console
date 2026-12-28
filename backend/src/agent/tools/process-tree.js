import { databasePath } from '../../db.js';

import { runWorker, SearchError } from './run-worker.js';

// Only an event linked to this alert can be a starting point.
export async function processTree(alertId, eventId, path = databasePath) {
  if (![alertId,eventId].every(id=>Number.isSafeInteger(id) && id>0))
    throw new SearchError(400,'Invalid alert or event ID');
  const result = await runWorker(new URL('./process-worker.js', import.meta.url),
    { path, alertId, eventId });
  if (!result) throw new SearchError(403,'Select a process creation event from this alert');
  return result;
}
