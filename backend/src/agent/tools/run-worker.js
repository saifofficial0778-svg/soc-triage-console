import { Worker } from 'node:worker_threads';

export class SearchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Run synchronous database work off the HTTP thread with a three-second deadline.
export async function runWorker(url, workerData) {
  const worker = new Worker(url, { workerData });
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new SearchError(504, 'Tool timed out')), 3000);
      worker.once('error', reject);
      worker.once('message', resolve);
      worker.once('exit', () => reject(new Error('Tool stopped without a result')));
    });
  } finally {
    clearTimeout(timer);
    void worker.terminate();
  }
}
