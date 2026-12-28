import { runToolPreview } from './agent/tool-preview.js';

try {
  const {result,...summary} = await runToolPreview(Number(process.argv[2] ?? 1));
  console.log(summary);
  console.log('Result fields:',Object.keys(result));
  if(result.events) console.log('Event IDs:',result.events.map(e=>e.id));
  if(result.nodes) console.log('Processes:',result.nodes.map(e=>e.name));
  if(result.reputation) console.log('Reputation:',result.reputation);
  if(result.cases) console.log('Earlier reviews:',result.cases.length);
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
