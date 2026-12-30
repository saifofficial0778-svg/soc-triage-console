import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createApp} from '../../backend/tests/fixtures/app.js';
import {migrate} from '../../backend/src/migrate.js';
import {loadSamples} from '../../backend/src/load-samples.js';

// Keep sample counts and test runs independent of the analyst's uploads.
export async function sampleConsole(factory=createApp) {
  const express=createRequire(new URL('../../backend/package.json',import.meta.url))('express');
  const dir=mkdtempSync(join(import.meta.dirname,'fixture-'));
  const path=join(dir,'test.sqlite');
  const db=new DatabaseSync(path);
  let server;
  async function close(){
    if(server?.listening) await new Promise(resolve=>server.close(resolve));
    db.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
  try {
    migrate(db);
    loadSamples(db);
    const app=factory(db);
    app.use(express.static(join(import.meta.dirname,'../dist')));
    server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    return {base:'http://127.0.0.1:'+server.address().port,path,db,close};
  } catch(error){await close();throw error}
}
