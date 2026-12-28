import assert from 'node:assert/strict';

// Standalone smoke test: synthetic input only. No database or agent tools.
const model = 'qwen2.5:7b';
const request = {
  model, stream: false, keep_alive: 0,
  options: { temperature: 0, num_ctx: 1024, num_predict: 64 },
  messages: [{ role: 'user', content:
    'Synthetic login timeline: failed, failed, failed, failed, failed, success. Count failures and identify the final outcome. Return only the requested JSON.' }],
  format: {
    type: 'object',
    properties: { failures: { type: 'integer' }, final: { type: 'string', enum: ['success','failed'] } },
    required: ['failures','final'], additionalProperties: false
  }
};

try {
  const start = performance.now();
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request), signal: AbortSignal.timeout(120000), redirect: 'error'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Ollama HTTP ' + response.status);
  assert.equal(data.done, true);
  console.log('Model:', data.model);
  console.log('Response:', data.message.content);
  console.log('Input tokens:', data.prompt_eval_count, 'Output tokens:', data.eval_count);
  console.log('Load (ms):', Math.round(data.load_duration / 1e6),
    'Round trip (ms):', Math.round(performance.now() - start));
  assert.deepEqual(JSON.parse(data.message.content), {failures:5, final:'success'});
  console.log('Local inference check passed');
} catch (error) {
  console.error('Local inference check failed:', error.cause?.code ?? error.message);
  process.exitCode = 1;
}
