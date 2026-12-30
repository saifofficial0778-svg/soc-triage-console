import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { ingestFiles } from '../src/ingest.js';
import { systemHealth } from '../src/health.js';
import { config } from '../src/config.js';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  t.after(()=>db.close());
  return db;
}
const offline = async()=>{throw Error('offline')};

test('local health reads model metadata only and distinguishes installed from loaded', async t=>{
  const db=setup(t);
  db.exec('PRAGMA query_only=ON');
  const urls=[];
  const result=await systemHealth(db,async url=>{
    urls.push(url);
    return Response.json({models:url.endsWith('/tags')?[{name:config.agent.model}]:[]});
  });
  assert.deepEqual(urls,['/api/tags','/api/ps'].map(path=>config.ollamaUrl+path));
  assert.equal(result.ollama.installed,true);
  assert.equal(result.ollama.loaded,false);
  assert.equal(result.ingestion.last,null);
});

test('offline model leaves running, expired, waiting and retry counts readable',async t=>{
  const db=setup(t);
  db.exec(`INSERT INTO alerts VALUES(1,'x','x','low',1),(2,'x','x','low',2),
    (3,'x','x','low',3),(4,'x','x','low',4);
    UPDATE investigation_queue SET owner='live',lease_until=9999999999999 WHERE alert_id=1;
    UPDATE investigation_queue SET owner='expired',lease_until=1 WHERE alert_id=2;
    UPDATE investigation_queue SET retry_count=1 WHERE alert_id=3;`);
  const result=await systemHealth(db,offline);
  assert.equal(result.ollama.reachable,false);
  assert.equal(result.ollama.installed,null);
  assert.deepEqual({...result.queue},{running:1,waiting:2,retries:1});
});

test('import snapshot counts duplicates and survives invalid input',async t=>{
  const db=setup(t);
  const file={name:'test.log',platform:'linux',text:'2026-12-21T00:00:00Z lab kernel: sample'};
  ingestFiles(db,[file]);
  assert.equal((await systemHealth(db,offline)).ingestion.last.inserted,1);
  ingestFiles(db,[file]);
  const before=(await systemHealth(db,offline)).ingestion;
  assert.equal(before.last.skipped,1);
  assert.equal(before.last.inserted,0);
  assert.equal(before.events,1);
  assert.throws(()=>ingestFiles(db,[{...file,text:'invalid'}]));
  assert.deepEqual((await systemHealth(db,offline)).ingestion,before);
});

test('database failure does not hide a loaded model or expose database details',async ()=>{
  const db=new DatabaseSync(':memory:');
  db.close();
  const result=await systemHealth(db,async()=>Response.json({models:[{model:config.agent.model}]}));
  assert.equal(result.database,'unavailable');
  assert.equal(result.queue,null);
  assert.equal(result.ollama.loaded,true);
});
