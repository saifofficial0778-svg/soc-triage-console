import { dailyReport } from './daily-report.js';
import { updateCase } from './case-actions.js';
import { decideCase } from './decision.js';
import { caseDetails } from './case-details.js';
import { saveInvestigation,history,readRun } from './agent/history.js';
import { runToolPreview } from './agent/tool-preview.js';
import { createInvestigation } from './agent/investigation.js';
import { lookupPastCases } from './agent/tools/past-cases.js';
import { processTree } from './agent/tools/process-tree.js';
import { lookupIpReputation } from './agent/tools/ip-reputation.js';
import { searchLogs, SearchError } from './agent/tools/log-search.js';
import { Router, json } from 'express';

export function dashboard(db) {
  const router = Router();
  router.get('/reports/daily', (req, res) => dailyReport(db, req, res));
  router.get('/overview', (req, res) => {
    const stats = db.prepare(`
      SELECT count(*) AS events, count(DISTINCT host) AS hosts,
        count(*) FILTER (WHERE event_type='login_failed') AS failures,
        (SELECT count(*) FROM alerts) AS alerts,
        (SELECT count(*) FROM alerts WHERE severity IN ('high','critical')) AS urgent
      FROM events`).get();
    const platforms = db.prepare('SELECT platform, count(*) AS n FROM events GROUP BY platform').all();
    const activity = db.prepare(`
      SELECT (occurred_at_ms / 3600000) * 3600000 AS hour,
        count(*) FILTER (WHERE event_type='login_success') AS success,
        count(*) FILTER (WHERE event_type='login_failed') AS failed
      FROM events WHERE event_type IN ('login_success','login_failed')
      GROUP BY hour ORDER BY hour DESC LIMIT 72`).all().reverse();
    res.json({ stats, platforms, activity });
  });

  router.get('/alerts', (req, res) => {
    const alerts = db.prepare(`
      SELECT a.*, linked.id AS caseId, linked.status AS caseStatus,
        CASE WHEN q.alert_id IS NOT NULL THEN
          CASE WHEN q.owner IS NULL AND q.retry_count>0 THEN 'retry'
          WHEN q.owner IS NULL THEN 'queued' ELSE 'running' END
        ELSE (SELECT CASE WHEN r.status='completed' THEN 'ready' ELSE 'untriaged' END
          FROM cases c JOIN agent_runs r ON c.id=r.case_id WHERE c.alert_id=a.id
          ORDER BY r.id DESC LIMIT 1) END AS investigation,q.retry_count AS retryCount,q.next_retry_at AS nextRetryAt,
        count(e.id) AS evidence, min(e.host) AS host, min(e.platform) AS platform,
        min(e.username) AS username, min(e.source_ip) AS ip, max(e.occurred_at_ms) AS occurred
      FROM alerts a LEFT JOIN cases linked ON linked.alert_id=a.id LEFT JOIN investigation_queue q ON q.alert_id=a.id LEFT JOIN alert_events ae ON ae.alert_id=a.id
      LEFT JOIN events e ON e.id=ae.event_id GROUP BY a.id ORDER BY a.id DESC`).all();
    res.json(alerts);
  });

  router.post('/cases/:id/actions', json({limit:'16kb'}), (req, res) => updateCase(db, req, res));
  router.post('/cases/:id/decision', json({limit:'16kb'}), (req, res) => decideCase(db, req, res));

  router.get('/cases/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!/^[1-9][0-9]*$/.test(req.params.id) || !Number.isSafeInteger(id))
      return res.status(400).json({ error: 'Invalid case ID' });
    const details = caseDetails(db, id);
    if (!details) return res.status(404).json({ error: 'Case not found' });
    res.json(details);
  });

  router.get('/alerts/:id/evidence', (req, res) => {
    const rows = db.prepare(`
      SELECT e.* FROM alert_events ae JOIN events e ON ae.event_id=e.id
      WHERE ae.alert_id=? ORDER BY e.occurred_at_ms,e.id`).all(req.params.id);
    res.json(rows);
  });

  router.get('/logs', (req, res) => {
    const { q='', platform='', page='0' } = req.query;
    if (typeof q !== 'string' || q.length > 120 || !['','windows','linux'].includes(platform)
      || typeof page !== 'string' || !/^\d{1,7}$/.test(page)) return res.status(400).json({error:'Invalid filter'});
    const where = " FROM events WHERE (?='' OR platform=?) AND (?='' OR instr(lower(raw_log || ' ' || event_type || ' ' || source_file), lower(?))>0)";
    const args = [platform,platform,q,q];
    const total = db.prepare('SELECT count(*) AS n'+where).get(...args).n;
    const events = db.prepare('SELECT *'+where+' ORDER BY occurred_at_ms DESC,id DESC LIMIT 15 OFFSET ?').all(...args,15*Number(page));
    res.json({total,events});
  });
  router.get('/alerts/:id/logs', async (req, res) => {
    const number = value => value === undefined ? undefined :
      typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
    try {
      res.json(await searchLogs({
        alertId: number(req.params.id),
        minutesBefore: number(req.query.minutesBefore),
        minutesAfter: number(req.query.minutesAfter),
        scope: req.query.scope
      }, db.location()));
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      res.status(error.status).json({ error: error.message });
    }
  });
  router.get('/alerts/:id/reputation', (req, res) => {
    const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
    try {
      res.json(lookupIpReputation(id, req.query.ip, db.location()));
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      res.status(error.status).json({ error: error.message });
    }
  });
  router.get('/alerts/:id/process-tree/:eventId', async (req,res) => {
    const parse = value => /^\d+$/.test(value) ? Number(value) : NaN;
    try {
      res.json(await processTree(parse(req.params.id),parse(req.params.eventId),db.location()));
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      res.status(error.status).json({ error:error.message });
    }
  });
  router.get('/alerts/:id/past-cases', async (req,res) => {
    const parse = value => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
    const limit = req.query.limit === undefined ? 5 : parse(req.query.limit);
    try {
      res.json(await lookupPastCases(parse(req.params.id),limit,db.location()));
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      res.status(error.status).json({ error:error.message });
    }
  });
  // Read-only preview. Never trust a list of allowed IDs from the client.
  router.post('/alerts/:id/check-evidence', json({limit:'8kb'}), async (req,res) => {
    const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
    const ids = req.body?.evidence_event_ids;
    if (!Number.isSafeInteger(id) || id < 1 || !Array.isArray(ids) || ids.length > 100)
      return res.status(400).json({error:'Invalid alert or evidence list'});
    try {
      const run = createInvestigation(id, db.location());
      const logs = JSON.parse(await run.tools.log_search.invoke({}));
      res.json({...run.validate(ids), retrieved:logs.events.map(e=>e.id), truncated:logs.truncated});
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      res.status(error.status).json({error:error.message});
    }
  });
  router.get(['/alerts/:id/runs','/alerts/:id/runs/:run'],(req,res)=>{
    const id=Number(req.params.id);
    const run=Number(req.params.run);
    if (![id,...(req.params.run?[run]:[])].every(n=>Number.isSafeInteger(n)&&n>0))
      return res.status(400).json({error:'Invalid history ID'});
    const data=req.params.run?readRun(db,id,run):history(db,id);
    if (!data) return res.status(404).json({error:'Run not found'});
    res.set('Cache-Control','no-store').json(data);
  });
  router.post(['/alerts/:id/tool-preview','/alerts/:id/tool-loop'], async (req,res) => {
    if (!req.is('application/json')) return res.status(415).json({ error:'Expected JSON' });
    const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
    try {
      if (Number.isSafeInteger(id) && db.prepare('SELECT 1 FROM investigation_queue WHERE alert_id=?').get(id))
        return res.status(409).json({error:'Automatic investigation already scheduled for this alert.'});
      res.json(req.path.endsWith('/tool-loop') ?
        await saveInvestigation(db,id) : await runToolPreview(id,db.location()));
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      res.status(error.status).json({error:error.message});
    }
  });
  return router;
}
