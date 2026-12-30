import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createSlidingWindow, createRateLimiter } from '../src/rate-limiter.js';

test('rejects invalid limits and window lengths', () => {
  for (const bad of [0, -1, 1.5, '5', Infinity, undefined]) {
    assert.throws(() => createSlidingWindow({limit:bad, windowMs:1000}), RangeError);
    assert.throws(() => createSlidingWindow({limit:2, windowMs:bad}), RangeError);
  }
});

test('simultaneous admissions count separately, denials never extend the window', () => {
  let time = 0;
  const log = createSlidingWindow({limit:2, windowMs:1500, now:()=>time});
  assert.deepEqual(log.consume('a'), {allowed:true, remaining:1, reset:2});
  assert.equal(log.consume('a').allowed, true);
  for (let i=0; i<100; i++) assert.equal(log.consume('a').allowed, false);
  time = 1499;
  assert.deepEqual(log.consume('a'), {allowed:false, remaining:0, reset:1});
  time = 1500;
  assert.deepEqual(log.consume('a'), {allowed:true, remaining:1, reset:2});
});

test('only expired slots reopen, even across a fixed minute boundary', () => {
  let time = 59000;
  const log = createSlidingWindow({limit:2, windowMs:60000, now:()=>time});
  log.consume('a');
  time = 59900;
  log.consume('a');
  time = 60000;
  assert.equal(log.consume('a').allowed, false);
  time = 119000;
  assert.deepEqual(log.consume('a'), {allowed:true, remaining:0, reset:1});
  assert.equal(log.consume('a').allowed, false);
});

test('traffic cleans up inactive keys while preserving recently used ones', () => {
  let time = 0;
  const log = createSlidingWindow({limit:2, windowMs:1000, now:()=>time});
  log.consume('active');
  for (let i=0; i<100; i++) assert.equal(log.consume(i).allowed, true);
  time = 500;
  log.consume('active');
  time = 1000;
  log.consume('new');
  assert.equal(log.size, 2);
  assert.equal(log.consume('active').remaining, 0);
});

test('Express sends 429 and headers, isolates policies and resumes on expiry', async t => {
  const app = express();
  let time = 0, calls = 0;
  const policy = {limit:1, windowMs:2500, now:()=>time};
  for (const path of ['/one','/two'])
    app.post(path, createRateLimiter(policy), (req,res)=>res.json({calls:++calls}));
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const send = path=>fetch('http://127.0.0.1:'+server.address().port+path,{method:'POST'});
  const first = await send('/one');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('ratelimit-limit'), '1');
  assert.equal(first.headers.get('ratelimit-remaining'), '0');
  assert.equal(first.headers.get('ratelimit-reset'), '3');
  assert.equal(first.headers.get('retry-after'), null);
  time = 1100;
  const blocked = await send('/one');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '2');
  assert.equal(blocked.headers.get('ratelimit-reset'), '2');
  assert.equal((await blocked.json()).retryAfter, 2);
  assert.equal(calls, 1);
  assert.equal((await send('/two')).status, 200);
  time = 2500;
  assert.equal((await send('/one')).status, 200);
});
