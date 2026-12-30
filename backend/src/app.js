import { systemHealth } from './health.js';
import { config } from './config.js';
import { createRateLimiter } from './rate-limiter.js';
import { authentication } from './auth.js';
import { dashboard } from './dashboard.js';
import express from 'express';
import multer from 'multer';
import { loadSamples } from './load-samples.js';
import { ingestFiles, InputError } from './ingest.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 3, fieldSize: 128 }
}).single('file');

function receive(req, res, next) {
  if (!req.is('multipart/form-data')) return res.status(415).json({ error: 'Use multipart/form-data' });
  upload(req, res, error => {
    if (!error) return next();
    const large = error.code === 'LIMIT_FILE_SIZE';
    res.status(large ? 413 : 400).json({ error: large ? 'Maximum file size is 10 MiB' : 'Invalid multipart upload' });
  });
}

export function createApp(db, access = authentication(db)) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!['127.0.0.1', 'localhost'].includes(req.hostname) ||
        (origin && origin !== 'http://' + req.get('host'))) {
      return res.status(403).json({ error: 'Local requests only' });
    }
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', access, dashboard(db));
  app.get('/api/health/system', async (req, res) => res.json(await systemHealth(db)));
  app.get('/api/health', (req, res) => {
    db.prepare('SELECT 1 FROM events LIMIT 1').get();
    res.json({ status: 'ok', database: 'ready' });
  });

  app.get('/api/events', (req, res) => {
    const { limit = '25', offset = '0' } = req.query;
    if (![limit, offset].every(v => typeof v === 'string' && /^\d{1,9}$/.test(v))
        || Number(limit) < 1 || Number(limit) > 100) {
      return res.status(400).json({ error: 'Use limit 1-100 and a nonnegative offset' });
    }
    const events = db.prepare('SELECT id, occurred_at_ms, platform, host, event_type, username, source_ip, source_file, line_number FROM events ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(Number(limit), Number(offset));
    res.json({ total: db.prepare('SELECT count(*) AS n FROM events').get().n, events });
  });

  // Separate windows per endpoint and analyst, shared across that analyst's sessions.
  const perAnalyst = limit => createRateLimiter({
    limit, windowMs: config.rateLimits.windowMs, key: req => req.analyst.id
  });
  app.post('/api/samples/load', perAnalyst(config.rateLimits.sampleLoad), (req, res) => {
    const result = loadSamples(db);
    res.json({ success: true, ...result,
      message: result.inserted ? 'Sample data loaded successfully' : 'Sample data already loaded' });
  });

  app.post('/api/uploads', perAnalyst(config.rateLimits.upload), receive, (req, res) => {
    if (!req.file) throw new InputError('Missing file');
    const name = req.file.originalname;
    const platform = req.body.platform ?? (/\.json$/i.test(name) ? 'windows' : 'linux');
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(req.file.buffer);
    } catch {
      throw new InputError('Expected UTF-8 text');
    }
    const options = { year: Number(req.body.year), offset: req.body.offset };
    const result = ingestFiles(db, [{ name, platform, text, options }]);
    res.json({ success: true, ...result });
  });

  app.use((error, req, res, next) => {
    if (error instanceof InputError) return res.status(400).json({ success: false, error: error.message });
    console.error('API error', error.code ?? error.name);
    res.status(500).json({ success: false, error: 'Internal server error' });
  });
  return app;
}
