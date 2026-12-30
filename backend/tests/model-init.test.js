import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureModel } from '../../scripts/init-model.mjs';

test('model init pulls a missing configured model and skips cached weights', async () => {
  let pulls = 0;
  const model = 'qwen2.5:7b';
  const request = async (url, options) => {
    if (url === 'http://ollama:11434/api/tags')
      return Response.json({models:pulls ? [{name:model}] : []});
    assert.equal(url,'http://ollama:11434/api/pull');
    assert.deepEqual(JSON.parse(options.body),{model,stream:true});
    pulls++;
    return new Response('{"status":"pulling"}\n{"status":"success"}\n');
  };
  await ensureModel(model, request);
  await ensureModel(model, request);
  assert.equal(pulls,1);
});

test('incomplete and rejected pulls fail instead of marking the model ready', async ()=>{
  for (const line of ['{"status":"pulling"}','{"error":"out of space"}']) {
    await assert.rejects(ensureModel('qwen2.5:3b',async url=>
      url.endsWith('/tags') ? Response.json({models:[]}) : new Response(line)));
  }
});
