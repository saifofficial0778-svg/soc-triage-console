import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSamples, score } from '../src/evaluate.js';

const expected = [{ scenario:'test', rule:'A', file:'x', lines:[1,2] }];
const hit = { id:1, rule:'A', evidence:[['x',2],['x',1]] };

test('all sample scenarios match exact evidence without extra alerts', () => {
  const r = evaluateSamples();
  assert.deepEqual([r.count,r.tp,r.fp,r.fn], [20000,3,0,0]);
  assert.deepEqual([r.precision,r.recall,r.f1], [1,1,1]);
});

test('duplicate counts as extra even when evidence is reordered', () => {
  const r = score(expected,[hit,{...hit,id:2}]);
  assert.deepEqual([r.tp,r.fp,r.fn,r.precision,r.recall,r.f1],[1,1,0,0.5,1,2/3]);
  assert.equal(r.extra[0].id,2);
});

test('wrong rule, file, missing or extra evidence cannot receive credit', () => {
  for (const change of [{rule:'B'}, {evidence:[['y',1],['y',2]]},
    {evidence:[['x',1]]}, {evidence:[...hit.evidence,['x',3]]}]) {
    const r = score(expected,[{...hit,...change}]);
    assert.deepEqual([r.tp,r.fp,r.fn,r.f1],[0,1,1,0]);
  }
});

test('no detections means undefined precision and zero recall', () => {
  const r = score(expected,[]);
  assert.deepEqual([r.fn,r.precision,r.recall,r.f1],[1,null,0,0]);
});
