import { localActor } from './actor.js';
import { caseDetails } from './case-details.js';

export function updateCase(db, req, res) {
  const id = Number(req.params.id);
  const { action, assignee, previous, note } = req.body ?? {};
  if (!req.is('application/json')) return res.status(415).json({error:'Expected JSON'});
  if (!/^[1-9][0-9]*$/.test(req.params.id) || !Number.isSafeInteger(id) ||
      !['assign','comment','close'].includes(action))
    return res.status(400).json({error:'Invalid case or action'});
  if (action !== 'assign' && (typeof note !== 'string' || !note.trim() || note.length > 2000))
    return res.status(400).json({error:'Enter 1 to 2000 characters.'});

  db.exec('BEGIN IMMEDIATE');
  try {
    const reject = (status,error) => {
      db.exec('ROLLBACK');
      return res.status(status).json({error});
    };
    const c = db.prepare(`SELECT c.status, u.username FROM cases c
      LEFT JOIN users u ON u.id=c.assigned_to WHERE c.id=?`).get(id);
    if (!c) return reject(404,'Case not found');
    if (c.status === 'closed') return reject(409,'This case is closed.');
    const actor = localActor(db);
    const audit = db.prepare(`INSERT INTO case_history
      (case_id,actor_id,occurred_at_ms,action,previous_value,new_value,note)
      VALUES (?,?,?,?,?,?,?)`);
    const now = Date.now();
    if (action === 'assign') {
      if (previous !== c.username || assignee === c.username)
        return reject(409,'Check the current assignee and choose a different analyst.');
      const target = typeof assignee === 'string' &&
        db.prepare('SELECT id FROM users WHERE username=?').get(assignee);
      if (!target) return reject(400,'Unknown analyst');
      db.prepare('UPDATE cases SET assigned_to=? WHERE id=?').run(target.id,id);
      audit.run(id,actor,now,'assigned',c.username,assignee,null);
    } else if (action === 'close') {
      if (c.status !== 'reviewed') return reject(409,'Record a decision before closing.');
      db.prepare("UPDATE cases SET status='closed', close_reason=? WHERE id=?").run(note.trim(),id);
      audit.run(id,actor,now,'closed',c.status,'closed',note.trim());
    } else {
      audit.run(id,actor,now,'commented',null,null,note.trim());
    }
    const result = caseDetails(db,id);
    db.exec('COMMIT');
    return res.json(result);
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
