import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { migrate } from '../migrate.js';
import { loadSamples } from '../load-samples.js';
import { runLoop } from '../agent/loop.js';
import { createRateLimiter } from '../rate-limiter.js';
import { providerClient } from './provider.js';

const input=z.strictObject({
  provider:z.enum(['openrouter','nvidia']),
  model:z.string().regex(/^[a-zA-Z0-9._:/-]{1,128}$/),
  key:z.string().regex(/^[!-~]{8,512}$/),
  id:z.int().positive()
});

export function createDemo(request=fetch) {
  const dir=mkdtempSync(join(tmpdir(),'sentra-demo-'));
  const path=join(dir,'synthetic.sqlite');
  const db=new DatabaseSync(path);
  let alerts;
  try {
    migrate(db);
    loadSamples(db);
    alerts=db.prepare('SELECT id,rule_id,title,severity FROM alerts ORDER BY id').all();
    for(const a of alerts) a.evidence=db.prepare(`SELECT e.id,e.host,e.event_type,e.source_file,e.line_number
      FROM events e JOIN alert_events l ON l.event_id=e.id WHERE l.alert_id=? ORDER BY e.id`).all(a.id);
  } finally {db.close();}
  const app=express();
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
    next();
  });
  app.use(express.static(join(import.meta.dirname,'public')));
  app.get('/demo/alerts',(req,res)=>res.json(alerts));
  app.post('/demo/run', createRateLimiter({limit:12,windowMs:60000}), express.json({limit:'2kb'}), async(req,res)=>{
    const parsed=input.safeParse(req.body);
    req.body=null;
    if(!parsed.success || !alerts.some(a=>a.id===parsed.data.id))
      return res.status(400).json({error:'Check provider, model ID, API key and alert.'});
    const {provider,model,key,id}=parsed.data;
    const controller=new AbortController();
    res.on('close',()=>controller.abort());
    try {
      let providerStatus;
      const result=await runLoop(id,path,signal=>providerClient(provider,model,key,
        AbortSignal.any([signal,controller.signal]),request,status=>{providerStatus=status;}));
      const a=result.assessment;
      if(!a.verdict) return res.status(502).json({error:providerStatus ? 'Provider returned HTTP '+providerStatus+'. Check model access and quota.' : 'No validated verdict. Check model tool support and retry.'});
      res.json({verdict:a.verdict,confidence:a.confidence,summary:a.summary.replaceAll(key,'[redacted]'),
        evidence:a.evidence.map(e=>({id:e.id,file:e.file,line:e.line})),
        steps:result.steps.map(s=>({tool:s.name,ms:s.durationMs}))});
    } catch(e) {
      if(e.status===409) return res.status(409).json({error:'Another review is running. Try again shortly.'});
      res.status(502).json({error:'Investigation unavailable.'});
    }
  });
  app.use((err,req,res,next)=>res.status(400).json({error:'Invalid request.'}));
  return {app,close:()=>rmSync(dir,{recursive:true,force:true,maxRetries:3})};
}

if (import.meta.main) {
  const demo=createDemo();
  const host=process.env.DEMO_CONTAINER==='1'?'0.0.0.0':'127.0.0.1';
  const server=demo.app.listen(Number(process.env.PORT??4180),host);
  server.once('close',demo.close);
  for(const sig of ['SIGINT','SIGTERM']) process.once(sig,()=>server.close());
}
