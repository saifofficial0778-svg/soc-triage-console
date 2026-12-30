import {chromium} from 'playwright-core';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createApp} from '../../backend/tests/fixtures/app.js';
import {migrate} from '../../backend/src/migrate.js';
import {startQueue} from '../../backend/src/agent/queue.js';

const express=createRequire(new URL('../../backend/package.json',import.meta.url))('express');
const dir=mkdtempSync(join(import.meta.dirname,'queue-'));
const db=new DatabaseSync(join(dir,'test.sqlite'));
let server,browser,stop;
try {
  migrate(db);
  const app=createApp(db);
  app.use(express.static(join(import.meta.dirname,'../dist')));
  server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({channel:'chrome'});
  const page=await browser.newPage();
  const upload=()=>page.request.post(base+'/api/uploads',{multipart:{file:{
    name:'linux-incidents.log',mimeType:'text/plain',
    buffer:readFileSync(new URL('../../samples/incidents/linux-incidents.log',import.meta.url))
  }}});
  assert.equal((await upload()).status(),200);
  await page.goto(base);
  await page.getByText('Queued',{exact:true}).click();
  await page.getByRole('button',{name:'AI Investigation'}).click();
  await page.getByText('Queued for investigation').waitFor();
  assert.equal((await page.request.post(base+'/api/alerts/1/tool-loop',{data:{}})).status(),409);
  if(process.argv.includes('--retry')){
    const {processNext}=await import('../../backend/src/agent/queue.js');
    await processNext(db,()=>{throw Error('offline')});
    await page.getByText(/Retry scheduled .*1 of 3/).waitFor({timeout:8000});
    await page.getByText(/Next attempt from/).waitFor();
    await page.getByText('View saved trace').waitFor();
    assert.equal(await page.getByText('Re-investigate',{exact:true}).count(),0);
    console.log('First failure saved, retry visible');
  }
  stop=startQueue(db);
  await page.getByText('Investigating automatically').waitFor({timeout:45000});
  await page.getByText('View saved trace').waitFor({timeout:135000});
  assert.equal((await upload()).status(),200);
  assert.equal(db.prepare('SELECT count(*) n FROM investigation_queue').get().n,0);
  const runs=db.prepare('SELECT status,error_message,duration_ms FROM agent_runs ORDER BY id').all();
  console.log(runs);
  console.log(db.prepare("SELECT kind,tool_name,substr(content,1,300) AS summary FROM agent_trace_steps WHERE kind IN ('model_response','error','verdict')").all());
  assert.equal(runs.length,process.argv.includes('--retry')?2:1);
  assert.equal(db.prepare('SELECT count(*) n FROM cases').get().n,1);
  assert.equal(runs.at(-1).status,'completed');
  await page.getByText('Re-investigate',{exact:true}).waitFor();
} finally {
  await browser?.close();
  server?.close();
  await stop?.();
  db.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
