const {test}=require('node:test');
const assert=require('node:assert/strict');
const {requireExactPoint,selectSnapshot,createHistoricalSelection,finiteInput}=require('../public/historical-data.js');
const point={year:2008,quarter:4,metrics:{unemp:3.1}};
test('only exact static checkpoints accepted',()=>{
  assert.equal(selectSnapshot({'2008-4':point},2008,4),point);
  assert.throws(()=>selectSnapshot({'2008-4':point},2000,1),/정적 스냅샷/);
  assert.throws(()=>selectSnapshot({'2008-4':point},2008,1),/정적 스냅샷/);
  assert.throws(()=>requireExactPoint(point,2008,1),/일치/);
});
test('date/mode change clears data and ignores late responses',()=>{
  const state=createHistoricalSelection();
  const one=state.clear();
  assert.equal(state.accept(one,point,2008,4),true);
  assert.equal(state.get(2008,4),point);
  const two=state.clear();
  assert.equal(state.get(2008,4),null);
  assert.equal(state.accept(one,point,2008,4),false);
  assert.equal(state.isCurrent(two),true);
  assert.equal(state.get(2000,1),null);
});
test('zero inputs are not treated as missing',()=>{
  assert.equal(finiteInput('0',3),0);
  assert.equal(finiteInput('',3),3);
  assert.equal(finiteInput('NaN',3),3);
});
