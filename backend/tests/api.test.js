import { seedHistory } from './fixtures/history.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../src/migrate.js';
import { createApp } from './fixtures/app.js';

async function setup(t, seed) {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  seed?.(db);
  const server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  return (path, opts) => fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, opts);
}

test('sample load works twice, lists pages and checks database health', async t => {
  const request = await setup(t);
  assert.equal((await (await request('health')).json()).status, 'ok');
  const load = async () => (await request('samples/load', { method: 'POST' })).json();
  const first = await load();
  assert.equal(first.inserted, 20000);
  const second = await load();
  assert.equal(second.inserted, 0);
  assert.equal(second.skipped, 20000);
  const page = await (await request('events?limit=2&offset=1')).json();
  assert.equal(page.total, 20000);
  assert.equal(page.events.length, 2);
  assert.equal((await request('events?limit=101')).status, 400);
});

test('multipart Linux and Windows uploads reject malformed data without partial inserts', async t => {
  const request = await setup(t);
  function send(name, text) {
    const body = new FormData();
    body.append('file', new Blob([text]), name);
    return request('uploads', { method: 'POST', body });
  }
  const line = '2026-12-21T00:00:00Z lab kernel: sample';
  assert.equal((await send('lab.log', line + '\nbad')).status, 400);
  assert.equal((await (await send('lab.log', line)).json()).inserted, 1);
  const json = JSON.stringify({ Computer: 'lab', EventID: 4624, TimeCreated: '2026-12-21T00:00:00Z' });
  assert.equal((await (await send('security.json', json)).json()).inserted, 1);
  assert.equal((await (await request('events')).json()).total, 2);
  assert.equal((await send('big.log', 'a'.repeat(10485761))).status, 413);
});

test('cross-origin requests are denied', async t => {
  const request = await setup(t);
  const response = await request('samples/load', { method:'POST', headers:{origin:'https://example.org'} });
  assert.equal(response.status, 403);
});

test('dashboard counts, evidence and paginated log search reflect loaded events', async t => {
  const request = await setup(t);
  const get = async path => (await request(path)).json();
  assert.equal((await get('overview')).stats.events,0);
  await request('samples/load',{method:'POST'});
  const overview = await get('overview');
  assert.equal(overview.stats.events,20000);
  assert.equal(overview.stats.alerts,3);
  const alerts = await get('alerts');
  const bf = alerts.find(a => a.rule_id === 'BF001');
  const evidence = await get('alerts/'+bf.id+'/evidence');
  assert.equal(evidence.length,6);
  assert.equal(evidence[0].line_number,1);
  assert.equal((await get('logs?q=192.0.2.240&platform=linux')).total,6);
  assert.equal((await get('logs?page=1')).events.length,15);
});

test('case details isolate evidence, audit and runs using the case ID', async t => {
  const request = await setup(t, db => {
    seedHistory(db);
    db.exec(`
      UPDATE cases SET id=42, assigned_to=1 WHERE id=10;
      INSERT INTO case_evidence VALUES (42,3),(42,1),(1,2);
      INSERT INTO case_history(case_id,actor_id,action,occurred_at_ms,note)
        VALUES (42,1,'commented',2500,'Checked'),(42,NULL,'created',500,NULL);
      INSERT INTO agent_runs(case_id,model,status,started_at_ms,finished_at_ms)
        VALUES (42,'test','completed',2100,2200),(1,'test','completed',400,500);
      PRAGMA query_only=ON;
    `);
  });
  const alerts = await (await request('alerts')).json();
  assert.equal(alerts.find(a => a.id === 10).caseId, 42);
  const response = await request('cases/42');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const data = await response.json();
  assert.equal(data.alert.id, 10);
  assert.equal(data.case.reviewer, 'reviewer');
  assert.equal(data.case.assignee, 'reviewer');
  assert.equal(data.case.human_verdict, 'false_positive');
  assert.deepEqual(data.evidence.map(e => [e.id,e.detected,e.cited]), [[1,0,1],[3,1,1]]);
  assert.equal(data.evidence[1].raw_log, 'test C');
  assert.deepEqual(data.history.map(h => h.actor), [null,'reviewer']);
  assert.deepEqual(data.runs.map(r => r.runId), [1]);
  assert.deepEqual(data.timeline.map(item => item.at), [100,300,500,2000,2100,2500]);
  assert.ok(!JSON.stringify(data).includes('password_hash'));
});

test('untriaged case retains detection evidence without an AI verdict', async t => {
  const request = await setup(t, seedHistory);
  const data = await (await request('cases/7')).json();
  assert.equal(data.case.ai_verdict, null);
  assert.deepEqual(data.evidence.map(e => [e.id,e.detected,e.cited]), [[2,1,0]]);
  assert.deepEqual(data.runs, []);
});

test('invalid and unknown case IDs have distinct errors', async t => {
  const request = await setup(t);
  for (const id of ['0','-1','1e2','1.5','9007199254740992'])
    assert.equal((await request('cases/' + id)).status, 400);
  assert.equal((await request('cases/42')).status, 404);
});

async function decisionFixture(t) {
  let db;
  const request = await setup(t, connection => {
    db = connection;
    seedHistory(db);
    db.exec(`UPDATE cases SET status='in_review',ai_verdict='true_positive',confidence=0.9 WHERE id=7`);
  });
  const post = (body, id=7) => request('cases/'+id+'/decision', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({runId:null,...body})
  });
  return {db,post};
}

test('accept records the server actor once and preserves the AI suggestion', async t => {
  const {post} = await decisionFixture(t);
  const body = {action:'accept',verdict:'true_positive',decided_by:1};
  const result = await (await post(body)).json();
  assert.equal(result.case.status,'reviewed');
  assert.equal(result.case.ai_verdict,result.case.human_verdict);
  assert.match(result.case.reviewer,/^test-analyst$/);
  assert.deepEqual(result.history.map(h=>h.action),['accepted']);
  assert.equal((await post(body)).status,409);
});

test('override requires a different verdict and a meaningful reason', async t => {
  const {post} = await decisionFixture(t);
  const body = {action:'override',verdict:'false_positive',reason:'  Approved task  '};
  for (const change of [{reason:' \t '},{verdict:'true_positive'},{action:'accept'},{verdict:'unknown'}])
    assert.equal((await post({...body,...change})).status,400);
  const data = await (await post(body)).json();
  assert.equal(data.case.ai_verdict,'true_positive');
  assert.equal(data.case.human_verdict,'false_positive');
  assert.equal(data.history[0].action,'overridden');
  assert.equal(data.history[0].note,'Approved task');
});

test('manual decision cancels pending retry and requires a reason', async t => {
  const {db,post} = await decisionFixture(t);
  db.exec(`UPDATE cases SET status='untriaged',ai_verdict=NULL,confidence=NULL WHERE id=7;
    INSERT OR REPLACE INTO investigation_queue(alert_id,retry_count) VALUES(7,1)`);
  const body = {action:'decide',verdict:'uncertain'};
  assert.equal((await post(body)).status,400);
  const data = await (await post({...body,reason:'Missing context'})).json();
  assert.equal(data.history[0].action,'decided');
  assert.equal(db.prepare('SELECT 1 FROM investigation_queue WHERE alert_id=7').get(),undefined);
});

test('stale, closed and unknown cases cannot receive a decision', async t => {
  const {post,db} = await decisionFixture(t);
  const body = {action:'accept',verdict:'true_positive'};
  db.exec("INSERT INTO agent_runs(case_id,model,started_at_ms) VALUES(7,'test',501)");
  assert.equal((await post(body)).status,409);
  assert.equal((await post(body,1)).status,409);
  assert.equal((await post(body,999)).status,404);
  assert.equal(db.prepare('SELECT human_verdict FROM cases WHERE id=7').get().human_verdict,null);
});

async function actionFixture(t) {
  const request = await setup(t,seedHistory);
  return (id,body) => request('cases/'+id+'/actions',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
}

test('assignment validates the user and previous owner, then audits reassignment',async t=>{
  const post = await actionFixture(t);
  const assign = {action:'assign',previous:null,assignee:'reviewer'};
  assert.equal((await post(7,{...assign,assignee:'missing'})).status,400);
  const data = await (await post(7,assign)).json();
  assert.equal(data.case.assignee,'reviewer');
  const local = data.assignees.find(name=>name==='test-analyst');
  assert.equal((await post(7,{...assign,assignee:local})).status,409);
  const changed = await (await post(7,{...assign,assignee:local,previous:'reviewer'})).json();
  assert.equal(changed.case.assignee,local);
  assert.deepEqual(changed.history.map(h=>[h.previous_value,h.new_value]),[[null,'reviewer'],['reviewer',local]]);
});

test('comments retain actor and note without changing the verdict',async t=>{
  const post = await actionFixture(t);
  for (const note of ['  ','x'.repeat(2001),42])
    assert.equal((await post(7,{action:'comment',note})).status,400);
  const data = await (await post(7,{action:'comment',note:' Checked host ',actor_id:1})).json();
  assert.equal(data.case.status,'untriaged');
  assert.equal(data.history.length,1);
  assert.equal(data.history[0].note,'Checked host');
  assert.match(data.history[0].actor,/^test-analyst$/);
});

test('closure requires review and reason, audits once and locks further actions',async t=>{
  const post = await actionFixture(t);
  const close = {action:'close',note:'Review complete'};
  assert.equal((await post(7,close)).status,409);
  assert.equal((await post(2,{...close,note:'  '})).status,400);
  assert.equal((await post(99,close)).status,404);
  const data = await (await post(2,close)).json();
  assert.equal(data.case.status,'closed');
  assert.equal(data.case.close_reason,close.note);
  assert.equal(data.history[0].action,'closed');
  assert.equal(data.history[0].note,close.note);
  for (const action of ['comment','close','assign'])
    assert.equal((await post(2,{...close,action})).status,409);
});

test('daily report includes UTC start, excludes next day and separates case counts', async t=>{
  const request = await setup(t,db=>{
    seedHistory(db);
    db.exec(`INSERT INTO alerts VALUES (11,'TEST','<script>unsafe</script>','high',0),
      (12,'TEST','Tomorrow','high',86400000);
      INSERT INTO case_history(case_id,actor_id,action,occurred_at_ms,note)
      VALUES(1,1,'commented',800,'Private note');
      PRAGMA query_only=ON;`);
  });
  const response = await request('reports/daily?date=1970-01-01&download=1');
  assert.match(response.headers.get('content-disposition'),/sentra-1970-01-01.html/);
  const html = await response.text();
  for(const [key,n] of Object.entries({Alerts:11,Pending:2,Reviewed:8,Closed:1}))
    assert.ok(html.includes('<dt>'+key+'</dt><dd>'+n+'</dd>'));
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/Tomorrow|<script>|Private note|test A|reviewer|Employee confirmed/);
});

test('daily report rejects invalid dates and handles empty dates',async t=>{
  const request=await setup(t);
  for(const date of ['','2026-02-29','2026-13-01','invalid'])
    assert.equal((await request('reports/daily?date='+date)).status,400);
  assert.match(await (await request('reports/daily?date=2028-02-29')).text(),/No alerts detected/);
});

test('sample loading allows three calls per minute independently of uploads', async t => {
  const request = await setup(t);
  for (const remaining of [2, 1, 0]) {
    const response = await request('samples/load', { method: 'POST' });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('ratelimit-limit'), '3');
    assert.equal(response.headers.get('ratelimit-remaining'), String(remaining));
  }
  const denied = await request('samples/load', { method: 'POST' });
  assert.equal(denied.status, 429);
  const seconds = Number(denied.headers.get('retry-after'));
  assert.ok(seconds > 0 && seconds <= 60);
  assert.equal((await denied.json()).retryAfter, seconds);
  const upload = await request('uploads', { method: 'POST' });
  assert.equal(upload.status, 415);
  assert.equal(upload.headers.get('ratelimit-remaining'), '9');
});
