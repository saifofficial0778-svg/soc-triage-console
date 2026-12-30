import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.js';
import { authentication, addAnalyst } from '../src/auth.js';
import { migrate } from '../src/migrate.js';
import { seedHistory } from './fixtures/history.js';

async function setup(t) {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  seedHistory(db);
  let time = Date.now();
  const password = randomBytes(24).toString('hex');
  await addAnalyst(db,'alice',password);
  const server = createApp(db,authentication(db,()=>time)).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();db.close();});
  const request = (path,cookie='',body) => fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
    method:body?'POST':'GET', headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const login = (name='alice')=>request('login','',{username:name,password});
  return {db,password,request,login,expire:()=>{time+=8*3600000;}};
}

test('anonymous reads, reports, imports and edits require login',async t=>{
  const {request}=await setup(t);
  for(const path of ['session','alerts','cases/7','reports/daily?date=2026-12-21'])
    assert.equal((await request(path)).status,401);
  for(const path of ['samples/load','uploads','cases/7/decision','cases/7/actions'])
    assert.equal((await request(path,'',{})).status,401);
});

test('password hashes stay private and the session actor overrides supplied IDs',async t=>{
  const {db,request,login,password}=await setup(t);
  const hash=db.prepare("SELECT password_hash FROM users WHERE username='alice'").get().password_hash;
  assert.ok(!hash.includes(password));
  await assert.rejects(addAnalyst(db,'alice',password),/already exists/);
  const response=await login();
  const header=response.headers.get('set-cookie');
  assert.match(header,/HttpOnly/);
  assert.match(header,/SameSite=Strict/);
  const cookie=header.split(';')[0];
  const session=await response.json();
  assert.deepEqual(Object.keys(session).sort(),['expiresAt','id','username']);
  const saved=await request('cases/7/decision',cookie,{action:'decide',runId:null,
    verdict:'uncertain',reason:'Review required',decided_by:1});
  assert.equal((await saved.json()).case.reviewer,'alice');
  const comment=await request('cases/7/actions',cookie,{action:'comment',note:'checked',actor_id:1});
  assert.equal((await comment.json()).history.at(-1).actor,'alice');
});

test('logout invalidates captured cookies and sessions expire at eight hours',async t=>{
  const {request,login,expire}=await setup(t);
  const cookie=(await login()).headers.get('set-cookie').split(';')[0];
  assert.equal((await request('alerts',cookie)).status,200);
  assert.equal((await request('logout',cookie,{})).status,200);
  assert.equal((await request('session',cookie)).status,401);
  const next=(await login()).headers.get('set-cookie').split(';')[0];
  assert.notEqual(cookie,next);
  expire();
  assert.equal((await request('alerts',next)).status,401);
});

test('invalid credentials share a generic response and attempt six is throttled',async t=>{
  const {request,login}=await setup(t);
  const unknown=await login('unknown');
  assert.equal(unknown.status,401);
  const wrong=await request('login','',{username:'alice',password:'wrong'});
  assert.equal(wrong.status,401);
  assert.deepEqual(await unknown.json(),await wrong.json());
  for(let i=0;i<3;i++) await request('login','',{});
  const blocked=await login();
  assert.equal(blocked.status,429);
  assert.ok(Number(blocked.headers.get('retry-after'))>0);
});

test('upload budget follows analyst across logins and blocks before file handling', async t => {
  const {db, password, login, request} = await setup(t);
  await addAnalyst(db, 'bob', password);
  const signIn = async name => (await login(name)).headers.get('set-cookie').split(';')[0];
  const alice = await signIn('alice');
  assert.equal((await request('uploads', '', {})).status, 401);
  for (let i = 0; i < 10; i++) {
    const response = await request('uploads', alice, {});
    assert.equal(response.status, 415);
    assert.equal(response.headers.get('ratelimit-remaining'), String(9 - i));
  }
  await request('logout', alice, {});
  const denied = await request('uploads', await signIn('alice'), {});
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get('ratelimit-limit'), '10');
  assert.equal(denied.headers.get('retry-after'), denied.headers.get('ratelimit-reset'));
  const bob = await request('uploads', await signIn('bob'), {});
  assert.equal(bob.status, 415);
  assert.equal(bob.headers.get('ratelimit-remaining'), '9');
});

test('only one analyst can claim first use, including simultaneous submissions', async t=>{
  const db = new DatabaseSync(':memory:');
  migrate(db);
  const server = createApp(db).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();db.close();});
  const url = 'http://127.0.0.1:'+server.address().port+'/api/setup';
  const create = username=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({username,password:randomBytes(24).toString('hex')})});
  assert.equal((await (await fetch(url)).json()).required,true);
  const responses=await Promise.all([create('first'),create('second')]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
  assert.equal((await (await fetch(url)).json()).required,false);
  assert.equal((await create('third')).status,409);
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n,1);
});
