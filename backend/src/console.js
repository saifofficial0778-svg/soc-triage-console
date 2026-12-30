import { config } from './config.js';
import { startQueue } from './agent/queue.js';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';

const port = config.ports.console;

const db = openDatabase();
migrate(db);
const app = createApp(db);
app.use(express.static(fileURLToPath(new URL('../../frontend/dist/', import.meta.url))));
const server = app.listen(port, config.listenHost, () => console.log('http://127.0.0.1:' + port));
let stopQueue;
server.once('listening',()=>{stopQueue=startQueue(db)});
server.once('close',async()=>{await stopQueue?.(); db.close()});
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close());
