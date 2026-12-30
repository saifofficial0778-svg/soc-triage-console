import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createDemo } from '../src/demo/server.js';

test('demo isolates alerts, blocks uploads and validates both providers with synthetic tool calls',async t=>{
  const key=randomUUID();
  let phase=0;
  const urls=[];
  const demo=createDemo(async (url,options)=>{
    urls.push(url);
    if(options.headers.Authorization!=='Bearer '+key) throw Error('missing authorization');
    const body=JSON.parse(options.body);
    const turn=phase++%3;
    const msg=turn===0 ? {tool_calls:[{id:'call-1',function:{name:'log_search',arguments:'{"scope":"host"}'}}]} :
      turn===1 ? {content:'DONE'} : {content:JSON.stringify({verdict:'uncertain',confidence:0.6,
        summary:'Review this event.',evidence_event_ids:[event,999999]})};
    if(turn===1 && body.messages.at(-1).role!=='tool') throw Error('missing tool output');
    return Response.json({choices:[{message:msg}]});
  });
  const server=demo.app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();demo.close();});
  const base='http://127.0.0.1:'+server.address().port;
  const alerts=await (await fetch(base+'/demo/alerts')).json();
  assert.equal(alerts.length,3);
  const alert=alerts.find(a=>a.rule_id==='BF001');
  const event=alert.evidence[0].id;
  const send=(provider,extra={})=>fetch(base+'/demo/run',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({provider,key,model:'test/fixture',id:alert.id,...extra})});
  assert.equal((await fetch(base+'/api/uploads',{method:'POST'})).status,404);
  assert.equal((await fetch(base+'/api/alerts')).status,404);
  assert.equal((await send('other')).status,400);
  assert.equal((await send('openrouter',{logs:'input'})).status,400);
  assert.equal(urls.length,0);
  for(const provider of ['openrouter','nvidia']) {
    const r=await send(provider);
    const data=await r.json();
    assert.equal(r.status,200,JSON.stringify(data));
    assert.ok(!JSON.stringify(data).includes(key));
    assert.deepEqual(data.evidence.map(e=>e.id),[event]);
    assert.equal(data.steps[0].tool,'log_search');
    assert.equal(new URL(urls.at(-1)).hostname,provider==='nvidia'?'integrate.api.nvidia.com':'openrouter.ai');
  }
});
