import { userInfo } from 'node:os';
import { caseDetails } from './case-details.js';

const verdicts = ['true_positive', 'false_positive', 'uncertain'];

export function decideCase(db, req, res) {
  const id = Number(req.params.id);
  const { action, verdict, reason = '', runId } = req.body ?? {};
  if (!req.is('application/json')) return res.status(415).json({ error: 'Expected JSON' });
  if (!/^[1-9][0-9]*$/.test(req.params.id) || !Number.isSafeInteger(id) ||
      !verdicts.includes(verdict) || typeof reason !== 'string' || reason.length > 2000)
    return res.status(400).json({ error: 'Invalid case, verdict or reason' });

  // Serialize against new model results and other analyst decisions.
  db.exec('BEGIN IMMEDIATE');
  try {
    const reject = (status, error) => {
      db.exec('ROLLBACK');
      return res.status(status).json({ error });
    };
    const c = db.prepare(`SELECT ai_verdict, human_verdict, status,
      (SELECT max(id) FROM agent_runs WHERE case_id=cases.id) AS latest
      FROM cases WHERE id=?`).get(id);
    if (!c) return reject(404, 'Case not found');
    if (c.human_verdict || c.status === 'closed' || runId !== c.latest)
      return reject(409, 'Case changed. Reopen it to review the latest result.');
    const expected = !c.ai_verdict ? 'decide' : verdict === c.ai_verdict ? 'accept' : 'override';
    if (action !== expected) return reject(400, 'Choose a valid action for this verdict.');
    const note = reason.trim();
    if (expected !== 'accept' && !note)
      return reject(400, 'A decision reason is required.');

    // Until login is available, attribute actions only to the local server account.
    const username = 'local:' + userInfo().username;
    db.prepare(`INSERT INTO users(username,password_hash) VALUES (?, '!')
      ON CONFLICT(username) DO NOTHING`).run(username);
    db.prepare(`UPDATE cases SET status='reviewed', human_verdict=?,
      decided_by=(SELECT id FROM users WHERE username=?), decided_at_ms=?, decision_reason=?
      WHERE id=?`).run(verdict, username, Date.now(), note || null, id);
    const result = caseDetails(db, id);
    db.exec('COMMIT');
    return res.json(result);
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
