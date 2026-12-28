import { databasePath } from '../db.js';
import { openReadOnly } from './tools/readonly-db.js';
import { SearchError } from './tools/run-worker.js';
import { createLogSearchTool } from './tools/log-search-tool.js';
import { createIpReputationTool } from './tools/ip-reputation-tool.js';
import { createProcessTreeTool } from './tools/process-tree-tool.js';
import { createPastCasesTool } from './tools/past-cases-tool.js';

// Create a fresh instance for each attempt, even when retrying the same alert.
export function createInvestigation(alertId, path = databasePath) {
  const sources = new Map();
  function remember(id, source) {
    if (!sources.has(id)) sources.set(id, new Set());
    sources.get(id).add(source);
  }

  const tools = {
    log_search: createLogSearchTool(alertId, path, result => {
      for (const event of result.events) remember(event.id, 'log_search');
    }),
    ip_reputation: createIpReputationTool(alertId, path, result => {
      remember(result.evidence.eventId, 'ip_reputation');
    }),
    process_tree: createProcessTreeTool(alertId, path, result => {
      for (const node of result.nodes) remember(node.eventId, 'process_tree');
    }),
    // Prior cases provide context only. They never authorize event references.
    past_cases: createPastCasesTool(alertId, path)
  };

  function validate(ids) {
    if (!Array.isArray(ids) || ids.length > 100)
      throw new SearchError(400, 'Provide an array of up to 100 event IDs');
    const accepted = [], rejected = [];
    const seen = new Set();
    const db = openReadOnly(path);
    try {
      const find = db.prepare('SELECT id, source_file AS file, line_number AS line FROM events WHERE id=?');
      for (const [index, id] of ids.entries()) {
        if (!Number.isSafeInteger(id) || id < 1) {
          rejected.push({index, id:null, reason:'invalid_format'});
          continue;
        }
        if (seen.has(id)) {
          rejected.push({index, id, reason:'duplicate'});
          continue;
        }
        seen.add(id);
        const event = find.get(id);
        if (!event) rejected.push({index, id, reason:'not_found'});
        else if (!sources.has(id)) rejected.push({index, id, reason:'outside_run'});
        else accepted.push({...event, tools:[...sources.get(id)]});
      }
    } finally { db.close(); }
    return {
      alertId, accepted, rejected,
      evidence_event_ids: accepted.map(e => e.id),
      status: accepted.length ? 'has_evidence' : 'untriaged'
    };
  }
  return { tools, validate };
}
