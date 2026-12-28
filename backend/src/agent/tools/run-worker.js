import { AsyncLocalStorage } from 'node:async_hooks';
import { Worker } from 'node:worker_threads';

export class SearchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Carry cancellation into nested tools without exposing it in model arguments.
const deadlines = new AsyncLocalStorage();
export const toolTimeoutMs = 3000;
export function withDeadline(signal, work) {
  return deadlines.run(signal, work);
}

// Run synchronous database work off the HTTP thread with a three-second deadline.
export async function runWorker(url, workerData) {
  const signal = deadlines.getStore();
  signal?.throwIfAborted();
  let cancel;
  const worker = new Worker(url, { workerData });
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal?.addEventListener('abort',cancel,{once:true});
      timer = setTimeout(() => reject(new SearchError(504, 'Tool timed out')), toolTimeoutMs);
      worker.once('error', reject);
      worker.once('message', resolve);
      worker.once('exit', () => reject(new Error('Tool stopped without a result')));
    });
  } finally {
    signal?.removeEventListener('abort',cancel);
    clearTimeout(timer);
    void worker.terminate();
  }
}
