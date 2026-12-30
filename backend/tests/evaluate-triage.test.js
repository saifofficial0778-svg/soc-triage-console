import test from 'node:test';
import assert from 'node:assert/strict';
import { score } from '../src/evaluate.js';
import { summarizeTriage } from '../src/evaluate-triage.js';

const expected = ['A','B','C'].map(rule=>({rule,scenario:rule,file:rule,lines:[1]}));
const alerts = expected.map(({rule},i)=>({rule,id:i+1,evidence:[[rule,1]]}));

test('matches by alert ID and preserves zero confidence and missing direct evidence',()=>{
  const runs = new Map([
    [3,{verdict:'uncertain',confidence:0,direct:false}],
    [1,{verdict:'true_positive',confidence:0.9,direct:true}],
    [2,{verdict:'false_positive',confidence:0.7,direct:true}]
  ]);
  const detection = score(expected,alerts.toReversed());
  const result = summarizeTriage(detection,runs);
  assert.deepEqual(result.rows.map(r=>r.verdict),['true_positive','false_positive','uncertain']);
  assert.deepEqual([result.supported,result.dismissed,result.uncertain],[1,1,1]);
  assert.equal(result.rows[2].confidence,0);
  assert.equal(result.rows[2].direct,false);
  assert.equal(detection.fp,0);
});

test('distinguishes uncertain suggestions, model timeouts and missed detections',()=>{
  const runs = new Map([[1,{verdict:'uncertain'}],[2,{verdict:null,reason:'timeout'}]]);
  const result = summarizeTriage(score(expected,alerts.slice(0,2)),runs);
  assert.deepEqual([result.uncertain,result.untriaged,result.missed],[1,1,1]);
  assert.equal(result.rows[1].reason,'timeout');
  assert.equal(result.rows[2].verdict,'missed');
});

test('a duplicate detection cannot earn credit through its verdict',()=>{
  const detection=score(expected,[...alerts,{...alerts[0],id:4}]);
  const result=summarizeTriage(detection,new Map([[4,{verdict:'true_positive'}]]));
  assert.equal(detection.fp,1);
  assert.equal(result.supported,0);
  assert.equal(result.untriaged,3);
});
