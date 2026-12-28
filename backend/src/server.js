import { startQueue } from './agent/queue.js';
import { openDatabase } from './db.js';
import { migrate } from './migrate.js';
import { createApp } from './app.js';

const db = openDatabase();
migrate(db);
const server = createApp(db).listen(3000, '127.0.0.1', () => {
  console.log('SOC API listening at http://127.0.0.1:3000');
});
let stopQueue;
server.once('listening',()=>{stopQueue=startQueue(db)});
server.once('close',async()=>{await stopQueue?.(); db.close()});
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
