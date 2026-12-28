import '../local-tracing.js';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { runWorker, SearchError } from './run-worker.js';

export function createIpReputationTool(alertId, databasePath, onResult) {
  if (!Number.isSafeInteger(alertId) || alertId < 1) throw new TypeError('Invalid alert ID');
  return tool(
    async ({ ip }) => {
      const result = await runWorker(new URL('./ip-worker.js',import.meta.url),
        {alertId, ip, path:databasePath});
      if (!result) throw new SearchError(403,'IP not present in this alert’s evidence');
      onResult?.(result);
      return JSON.stringify(result);
    },
    {
      name: 'ip_reputation',
      description: 'Check a source IP from the current alert evidence against the local list. Unknown means no assessment. A label alone never confirms a verdict.',
      schema: z.strictObject({ ip: z.union([z.ipv4(), z.ipv6()]) })
    }
  );
}
