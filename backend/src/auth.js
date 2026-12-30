import { config } from './config.js';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, json } from 'express';
import { createRateLimiter } from './rate-limiter.js';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const ttl = config.sessionMs;
// Browser cookies are shared across ports. Keep the Docker login independent.
const cookie = process.env.SOC_RUNTIME === 'compose' ? 'sentra_docker_session' : 'sentra_session';
const flags = { httpOnly: true, sameSite: 'strict', path: '/api' };

export async function addAnalyst(db, username, password, firstOnly = false) {
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{1,48}$/.test(username))
    throw Error('Use 1-48 letters, digits, dots, underscores or hyphens.');
  if (typeof password !== 'string' || password.trim().length < 15 || password.length > 256)
    throw Error('Use a passphrase of 15 to 256 characters.');
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, options);
  const encoded = ['scrypt-v1', salt.toString('hex'), hash.toString('hex')].join(':');
  // Recheck inside the insert so concurrent first-use requests cannot both win.
  const result = db.prepare(`INSERT INTO users(username,password_hash)
    SELECT ?,? WHERE ?=0 OR NOT EXISTS(SELECT 1 FROM users)
    ON CONFLICT(username) DO NOTHING`)
    .run(username, encoded, Number(firstOnly));
  if (!result.changes) throw Error('Username already exists. No changes made.');
}

export function authentication(db, now = Date.now) {
  const router = Router();
  const sessions = new Map();
  const limit = createRateLimiter({ limit: config.rateLimits.login, windowMs: config.rateLimits.windowMs });
  router.use((req,res,next)=>{
    const time = now();
    for (const [key, session] of sessions) {
      if (session.expiresAt <= time) sessions.delete(key);
    }
    req.token = req.headers.cookie?.split(';').map(part => part.trim())
      .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1);
    next();
  });
  const empty = () => !db.prepare('SELECT 1 FROM users LIMIT 1').get();
  router.get('/setup', (req,res) => res.json({required:empty()}));
  router.post('/setup', limit, json({limit:'4kb'}), async (req,res)=>{
    if (!empty()) return res.status(409).json({error:'Setup complete. Sign in instead.'});
    try {
      await addAnalyst(db,req.body?.username,req.body?.password,true);
      res.status(201).json({created:true});
    } catch (error) {
      if (!empty()) return res.status(409).json({error:'Setup complete. Sign in instead.'});
      if (error.message.startsWith('Use ')) return res.status(400).json({error:error.message});
      throw error;
    }
  });
  router.post('/login', limit, json({limit:'4kb'}), async (req,res)=>{
    const {username,password} = req.body ?? {};
    const deny = () => res.status(401).json({error:'Invalid username or password.'});
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 256)
      return deny();
    const user = db.prepare('SELECT id,username,password_hash FROM users WHERE username=?').get(username);
    const match = user?.password_hash.match(/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/);
    // Unknown and legacy accounts also incur one password derivation.
    const salt = match ? Buffer.from(match[1],'hex') : randomBytes(16);
    const hash = await derive(password,salt,32,options);
    if (!match || !timingSafeEqual(hash,Buffer.from(match[2],'hex'))) return deny();
    sessions.delete(req.token);
    const token = randomBytes(32).toString('hex');
    const session = {id:user.id, username:user.username, expiresAt:now()+ttl};
    sessions.set(token,session);
    res.cookie(cookie,token,{...flags,maxAge:ttl}).json(session);
  });
  router.post('/logout',(req,res)=>{
    sessions.delete(req.token);
    res.clearCookie(cookie,flags).json({signedOut:true});
  });
  router.use((req,res,next)=>{
    const session = sessions.get(req.token);
    if (!session) return res.status(401).json({error:'Sign in required.'});
    req.analyst = session;
    next();
  });
  router.get('/session',(req,res)=>res.json(req.analyst));
  return router;
}
