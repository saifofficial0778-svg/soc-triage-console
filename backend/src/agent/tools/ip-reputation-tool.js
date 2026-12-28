import '../local-tracing.js';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { lookupIpReputation } from './ip-reputation.js';

export function createIpReputationTool(alertId, databasePath, onResult) {
  if (!Number.isSafeInteger(alertId) || alertId < 1) throw new TypeError('Invalid alert ID');
  return tool(
    async ({ ip }) => {
      const result = lookupIpReputation(alertId, ip, databasePath);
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
