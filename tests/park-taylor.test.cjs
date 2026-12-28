const test=require("node:test"),assert=require("node:assert/strict");
const {example,check}=require("../public/park-taylor.js");
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<t,`${a} ≠ ${b}`);
test("Eq.12,15,16 and independent quintic numeric fixture",()=>{
  const v=check(example);
  near(v.response,1.225);near(v.threshold,.975);near(v.dOutput,.05);near(v.dReal,.225);
  const expected=[-.22727272727272727,1.5886363636363636,-4.412121212121212,6.033838383838384,-3.980808080808081,1];
  v.coeff.forEach((a,i)=>near(a,expected[i]));near(v.fAtOne,v.identity);
  near(v.minSufficient,.00227272727272787);assert.equal(v.status,"certified");
});
test("Necessary condition failure, exact boundary, forward-looking special case",()=>{
  assert.equal(check({...example,phiPi:.8}).status,"necessary-fails");
  assert.equal(check({...example,phiPi:.975}).status,"boundary");
  assert.equal(check({...example,habit:0,indexation:0,smoothing:0}).status,"certified");
});
test("Necessary condition alone cannot certify a stable equilibrium",()=>{
  // Independent numpy roots: one inside, four outside the unit circle.
  const v=check({beta:.18564697804525188,kappa:.02938381551317504,frischInverse:2.3053500859757614,habit:.9618805831954813,indexation:.9950456534378267,smoothing:.9970649596052695,phiPi:2.29426227857872,phiY:1.3134294144934615,shock:1});
  assert.ok(v.margin>0);assert.ok(v.minSufficient<0);assert.equal(v.status,"unresolved");
});
test("Price indexation increases boundary, habit and smoothing leave long-run response unchanged",()=>{
  const a=check(example),b=check({...example,indexation:.9}),c=check({...example,habit:.1,smoothing:.1});
  assert.ok(b.threshold>a.threshold);near(a.response,c.response);
});
test("Reject missing, invalid, and nonfinite inputs, preserve zero shock",()=>{
  for(const p of [{kappa:0},{beta:1},{indexation:1},{habit:-1},{phiPi:-1},{shock:Infinity},{phiY:NaN}])
    assert.throws(()=>check({...example,...p}),RangeError);
  near(check({...example,shock:0}).dReal,0);
});
