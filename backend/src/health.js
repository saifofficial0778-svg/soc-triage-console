import { config } from './config.js';

async function modelList(path, request) {
  try {
    const response = await request(config.ollamaUrl + path, {
      signal: AbortSignal.timeout(2500), redirect: 'error'
    });
    if (!response.ok) return null;
    const { models } = await response.json();
    if (!Array.isArray(models)) return null;
    return models.some(m => m.name === config.agent.model || m.model === config.agent.model);
  } catch {
    return null;
  }
}

export async function systemHealth(db, request = fetch) {
  // Metadata only. Never trigger inference or load an idle model.
  const [installed, loaded] = await Promise.all([
    modelList('/api/tags', request), modelList('/api/ps', request)
  ]);
  const now = Date.now();
  const ollama = { model: config.agent.model, installed, loaded,
    reachable: installed !== null || loaded !== null };
  try {
    const ingestion = db.prepare('SELECT count(*) AS events FROM events').get();
    ingestion.last = db.prepare(`SELECT imported_at_ms AS at, inserted, skipped
      FROM ingestion_status WHERE id=1`).get() ?? null;
    const queue = db.prepare(`SELECT
      count(*) FILTER (WHERE owner IS NOT NULL AND lease_until > ?) AS running,
      count(*) FILTER (WHERE owner IS NULL AND retry_count > 0) AS retries,
      count(*) FILTER (WHERE (owner IS NULL AND retry_count=0)
        OR (owner IS NOT NULL AND lease_until <= ?)) AS waiting
      FROM investigation_queue`).get(now,now);
    return { checkedAt:now, database:'ready', ingestion, queue, ollama };
  } catch {
    return { checkedAt:now, database:'unavailable', ingestion:null, queue:null, ollama };
  }
}
