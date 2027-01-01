import test from 'node:test';
import assert from 'node:assert/strict';
import { rawPercentage, passesGate } from '../src/progression.ts';

const gate = { type: 'Chapter Gate', graded: true, thresholdPct: 70, totalMarks: 100 };
for (const [marks,total,expected] of [[69995,100000,false],[7,10,false],[704,1000,true],[71,100,true],[100,100,true]]) {
  test('Raw gate '+marks+'/'+total, () => assert.equal(passesGate(gate,rawPercentage(marks,total),true),expected));
}
test('Invalid marks cannot qualify', () => {
  for (const args of [[0,0],[101,100],[-1,10],[NaN,1],[1,Infinity]]) assert.equal(rawPercentage(...args),null);
  for (const score of [NaN,Infinity,101]) assert.equal(passesGate(gate,score,true),false);
});
test('Only finalized graded chapter gates qualify', () => {
  assert.equal(passesGate(gate,100,false),false);
  for (const patch of [{graded:false},{type:'Unit Test'},{type:'Practice Quiz'},{totalMarks:0}])
    assert.equal(passesGate({...gate,...patch},100,true),false);
});
