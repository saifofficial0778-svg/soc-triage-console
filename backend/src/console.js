import { startQueue } from './agent/queue.js';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';

const port = Number(process.env.SOC_PORT ?? 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid SOC_PORT');
const db = openDatabase();
migrate(db);
const app = createApp(db);
app.use(express.static(fileURLToPath(new URL('../../frontend/dist/', import.meta.url))));
const server = app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
let stopQueue;
server.once('listening',()=>{stopQueue=startQueue(db)});
server.once('close',async()=>{await stopQueue?.(); db.close()});
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close());
