import test from 'node:test';
import assert from 'node:assert/strict';
import { suggest } from '../src/agent/verdict.js';

async function inspect(rule_id, steps) {
  let input;
  const model = { invoke(messages) {
    input = JSON.parse(messages[1][1]);
    return {content: JSON.stringify({verdict:'uncertain', confidence:0.5,
      summary:'Needs review.', evidence_event_ids:[1]})};
  }};
  const result = await suggest({stop:'finished',steps}, {rule_id,events:[{eventId:1}]},
    model, () => ({accepted:[{id:1}], rejected:[]}), new AbortController().signal);
  assert.equal(result.verdict,'uncertain');
  assert.ok(!JSON.stringify(input).includes('private-marker'));
  return input.events;
}

const logs = events => ({name:'log_search',result:{events}});
const tree = nodes => ({name:'process_tree',result:{nodes}});
const membership = JSON.stringify({EventID:4732,EventData:{
  TargetSid:'S-1-5-32-544',MemberName:'private-marker'
}});
const processLog = JSON.stringify({Event:{System:{EventID:4688},EventData:{
  NewProcessName:'pwsh.exe',CommandLine:'pwsh -enc private-marker'
}}});

test('ADM001 identifies the built-in group from direct SID evidence only', async()=>{
  const [direct,nearby,other] = await inspect('ADM001',[logs([
    {id:1,direct:1,raw_log:membership},
    {id:2,direct:0,raw_log:membership},
    {id:3,direct:1,raw_log:membership.replace('544','545')}
  ])]);
  assert.equal(direct.group,'Local Administrators');
  assert.equal(direct.memberAdded,true);
  assert.equal(nearby.group,undefined);
  assert.equal(other.group,undefined);
});

test('PS001 labels the linked process without attributing encoding to its parent', async()=>{
  const [parent,child] = await inspect('PS001',[tree([
    {eventId:2,raw:processLog},{eventId:1,raw:processLog}
  ])]);
  assert.equal(child.encodedPowerShell,true);
  assert.equal(child.direct,true);
  assert.equal(parent.encodedPowerShell,undefined);
});

test('PS001 preserves direct facts regardless of tool order', async()=>{
  const log = logs([{id:1,direct:1,raw_log:processLog}]);
  const chain = tree([{eventId:1,name:'pwsh.exe',pid:7}]);
  for (const steps of [[log,chain],[chain,log]]) {
    const [event] = await inspect('PS001',steps);
    assert.equal(event.encodedPowerShell,true);
    assert.equal(event.pid,7);
  }
});

test('clipped, malformed or plain command evidence cannot add an encoding claim', async()=>{
  for (const node of [{raw:processLog,clipped:true},{raw:'{'},{raw:processLog.replace('-enc','-File')}]) {
    const [event] = await inspect('PS001',[tree([{eventId:1,...node}])]);
    assert.equal(event.encodedPowerShell,undefined);
  }
});
