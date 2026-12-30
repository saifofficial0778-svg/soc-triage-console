import { z } from 'zod';
import defaults from '../../config.json' with { type: 'json' };

const port = z.int().min(1).max(65535);
const count = z.int().min(1).max(10000);
const schema = z.strictObject({
  ports: z.strictObject({ console: port, api: port, dev: port, ollama: port }),
  agent: z.strictObject({
    model: z.enum(['qwen2.5:7b', 'qwen2.5:3b']),
    deadlineMs: z.int().min(1000).max(1800000)
  }),
  rateLimits: z.strictObject({
    windowMs: z.int().min(1000).max(86400000),
    login: count, upload: count, sampleLoad: count
  }),
  sessionHours: z.int().min(1).max(168)
});

export function parseConfig(input, env = {}) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.') || 'root');
    throw Error('Invalid config.json fields: ' + fields.join(', '));
  }
  const settings = result.data;
  if (env.SOC_PORT !== undefined) {
    if (!/^[0-9]+$/.test(env.SOC_PORT) || !port.safeParse(Number(env.SOC_PORT)).success)
      throw Error('Invalid SOC_PORT. Expected a port from 1 to 65535.');
    settings.ports.console = Number(env.SOC_PORT);
  }
  const ports = Object.values(settings.ports);
  if (new Set(ports).size !== ports.length) throw Error('SOC service ports must be distinct');
  // Only fixed local destinations are accepted.
  const docker = env.SOC_RUNTIME === 'compose';
  const host = '127.0.0.1';
  const bundled = docker && env.SOC_OLLAMA_MODE !== 'host';
  return {
    ...settings, host,
    listenHost: docker ? '0.0.0.0' : host,
    ollamaUrl: bundled ? 'http://ollama:11434' :
      'http://' + (docker ? 'host.docker.internal' : host) + ':' + settings.ports.ollama,
    leaseMs: settings.agent.deadlineMs + 30000,
    sessionMs: settings.sessionHours * 3600000
  };
}

export const config = parseConfig(defaults, process.env);
