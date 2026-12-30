import { createApp as app } from '../../src/app.js';

// Isolated route tests provide a known actor. Login and cookie tests use the real app.
export function createApp(db) {
  const username = 'test-analyst';
  if (!db.prepare('PRAGMA query_only').get().query_only)
    db.prepare("INSERT INTO users(username,password_hash) VALUES (?, '!')").run(username);
  const actor = db.prepare('SELECT id,username FROM users WHERE username=?').get(username);
  return app(db,(req,res,next)=>{
    if (req.path === '/session') return res.json({...actor,expiresAt:Date.now()+60000});
    req.analyst = actor;
    next();
  });
}
