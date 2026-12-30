import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { readFileSync } from 'node:fs';

export async function ensureModel(model, request = fetch) {
  if (!['qwen2.5:7b','qwen2.5:3b'].includes(model)) throw Error('Unsupported model in config.json');
  const base = 'http://ollama:11434/api/';
  const list = await request(base+'tags', {redirect:'error', signal:AbortSignal.timeout(15000)});
  if (!list.ok) throw Error('Cannot list Ollama models: '+list.status);
  if ((await list.json()).models.some(m=>m.name===model || m.model===model)) {
    console.log(model+' already installed');
    return;
  }
  console.log('Downloading '+model+' into the models volume');
  const result = await request(base+'pull', {
    method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({model,stream:true})
  });
  if (!result.ok) throw Error('Ollama pull failed: '+result.status);
  let status;
  for await (const line of createInterface({input:Readable.fromWeb(result.body)})) {
    if (!line.trim()) continue;
    const progress = JSON.parse(line);
    if (progress.error) throw Error(progress.error);
    if (status !== progress.status) console.log(progress.status);
    status = progress.status;
  }
  if (status !== 'success') throw Error('Model download incomplete');
  console.log(model+' installed');
}

if (import.meta.main) {
  const settings = JSON.parse(readFileSync('/config.json','utf8'));
  await ensureModel(settings.agent.model);
}
