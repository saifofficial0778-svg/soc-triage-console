import { workerData, parentPort } from 'node:worker_threads';
import { lookupIpReputation } from './ip-reputation.js';
const {alertId,ip,path} = workerData;
try {
  parentPort.postMessage(lookupIpReputation(alertId,ip,path));
} catch (error) {
  if (error.status !== 403) throw error;
  parentPort.postMessage(null);
}
