import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../src/config.js';
import settings from '../../config.json' with { type: 'json' };

test('default investigation allows five minutes plus a 30-second queue lease buffer', () => {
  const current = parseConfig(settings);
  assert.equal(current.agent.deadlineMs, 300000);
  assert.equal(current.leaseMs, 330000);
});

test('selecting 3B and a shorter deadline adjusts the queue lease', () => {
  const next = parseConfig({...settings, agent:{ model:'qwen2.5:3b', deadlineMs:180000 }});
  assert.equal(next.agent.model, 'qwen2.5:3b');
  assert.equal(next.leaseMs, 210000);
});

test('port override is local and leaves the input untouched', () => {
  const source = {...settings, ports:{console:4173, api:3000, dev:5173, ollama:11435}};
  const next = parseConfig(source, {SOC_PORT:'4174', SOC_PASSWORD:'ignored'});
  assert.equal(next.ports.console, 4174);
  assert.equal(source.ports.console, 4173);
  assert.equal(next.ollamaUrl, 'http://127.0.0.1:11435');
  assert.ok(!Object.hasOwn(next,'SOC_PASSWORD'));
  for (const SOC_PORT of ['0','65536','3000','1e3',''])
    assert.throws(()=>parseConfig(source, {SOC_PORT}), /SOC_PORT|distinct/);
});

test('invalid or remote settings fail before startup', () => {
  for (const change of [
    {host:'0.0.0.0'}, {password:'unexpected'},
    {ports:{...settings.ports, api:-1}},
    {agent:{...settings.agent, model:'remote:cloud'}},
    {agent:{...settings.agent, deadlineMs:0}},
    {agent:{...settings.agent, url:'https://example.invalid'}},
    {sessionHours:0}, {rateLimits:{...settings.rateLimits, upload:1.5}},
    {rateLimits:{...settings.rateLimits, windowMs:0}}
  ]) assert.throws(()=>parseConfig({...settings,...change}), /Invalid config/);
});

test('custom session lifetime and independent budgets survive validation', () => {
  const rateLimits = {windowMs:30000, login:2, upload:6, sampleLoad:1};
  const parsed = parseConfig({...settings, sessionHours:2, rateLimits});
  assert.equal(parsed.sessionMs,7200000);
  assert.deepEqual(parsed.rateLimits,rateLimits);
});

test('Compose reaches host Ollama while native listeners remain local', () => {
  const native = parseConfig(settings);
  const docker = parseConfig(settings, {SOC_RUNTIME:'compose'});
  assert.equal(native.listenHost,'127.0.0.1');
  assert.equal(docker.listenHost,'0.0.0.0');
  assert.equal(docker.ollamaUrl,'http://ollama:11434');
  assert.equal(parseConfig(settings,{SOC_RUNTIME:'compose',SOC_OLLAMA_MODE:'host'}).ollamaUrl,'http://host.docker.internal:'+settings.ports.ollama);
  assert.equal(docker.host,'127.0.0.1');
});
