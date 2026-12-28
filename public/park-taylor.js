// Independent implementation of Bhattarai, Lee & Park, Dallas Fed WP 152 (2013),
// published in JEDC (2014), equations (1)-(3), (12)-(17).
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports) module.exports=api;
  else root.ParkTaylor=api;
})(typeof globalThis==="object"?globalThis:this,function(){
  const example=Object.freeze({beta:.99,kappa:.05,frischInverse:1,habit:.6,indexation:.5,smoothing:.75,phiPi:1.2,phiY:.5,shock:1});
  const add=(a,b)=>Array.from({length:Math.max(a.length,b.length)},(_,i)=>(a[i]||0)+(b[i]||0));
  const neg=a=>a.map(x=>-x);
  function mul(a,b){const c=Array(a.length+b.length-1).fill(0);a.forEach((x,i)=>b.forEach((y,j)=>c[i+j]+=x*y));return c;}
  // Substituting z^t into the homogeneous IS, Phillips and rule equations,
  // then multiplying each by z, gives this 3x3 polynomial determinant.
  // This derives the quintic without copying the authors' code.
  function polynomial(p){
    const {beta:b,kappa:k,frischInverse:f,habit:h,indexation:g,smoothing:r,phiPi:pp,phiY:py}=p;
    const A=[-h,1+h,-1], B=[0,0,-(1-h)], C=[0,1-h];
    const D=[k*h/(1-h),-k*(f+1/(1-h))], E=[-g,1+b*g,-b];
    const G=[0,-(1-r)*py], H=[0,-(1-r)*pp], I=[-r,1];
    return add(mul(I,add(mul(A,E),neg(mul(B,D)))),mul(C,add(mul(D,H),neg(mul(E,G))))).map(x=>x/b);
  }
  function roots2(a,b,c){
    const eps=Number.EPSILON*32*Math.max(1,Math.abs(a),Math.abs(b),Math.abs(c));
    if(Math.abs(a)<=eps) return Math.abs(b)<=eps?[]:[-c/b];
    const d=b*b-4*a*c, dtol=Number.EPSILON*64*Math.max(1,b*b,Math.abs(4*a*c));
    if(d < -dtol) return [];
    if(Math.abs(d)<=dtol)return [-b/(2*a)];
    const q=-.5*(b+(b>=0?1:-1)*Math.sqrt(d));
    return [q/a,c/q];
  }
  function check(p){
    const keys=Object.keys(example);
    if(!keys.every(k=>Number.isFinite(p[k])))throw new RangeError("모든 모수와 충격을 유한한 숫자로 입력하세요.");
    const {beta:b,kappa:k,frischInverse:f,habit:h,indexation:g,smoothing:r,phiPi:pp,phiY:py,shock}=p;
    if(!(b>0&&b<1&&k>0&&f>0&&h>=0&&h<1&&g>=0&&g<1&&r>=0&&r<1&&pp>=0&&py>=0))
      throw new RangeError("β는 0과 1 사이, κ와 ϕ는 양수, η·γ·ρ는 0 이상 1 미만, 반응계수는 0 이상이어야 합니다.");
    const weight=(1-g)*(1-b)/(k*(f+1));
    const response=pp+weight*py, margin=response-1;
    const coeff=polynomial(p);
    if(coeff.length!==6||![...coeff,weight,response,margin,weight*shock,response*shock,margin*shock].every(Number.isFinite))
      throw new RangeError("모수 범위가 너무 커서 안정적인 계산이 불가능합니다.");
    const [a0,a1,a2,a3,a4]=coeff;
    // Eq. 13: sin(w)=0, or quadratic in x=cos(w) (Eq.17).
    // Eq.14 is a cubic in x; evaluate it at all candidate cosine values.
    const qa=-4*a0,qb=2*(1-a1),qc=a4-a2+a0;
    const cubic=x=>(1+a1)*(2*x*x-1)+(a4+a2)*x+a0*(4*x*x*x-3*x)+a3;
    const scale=Math.max(1,coeff.reduce((s,x)=>s+Math.abs(x),0));
    const tol=1e-10*scale;
    let candidates=[-1,1];
    // If the imaginary part vanishes identically, Eq.14 must hold on the entire interval.
    if(Math.max(Math.abs(qa),Math.abs(qb),Math.abs(qc))<=1e-13*scale)
      candidates.push(...roots2(12*a0,4*(1+a1),a4+a2-3*a0).filter(x=>x>-1&&x<1));
    else candidates.push(...roots2(qa,qb,qc).filter(x=>Number.isFinite(x)&&x>-1&&x<1));
    const minSufficient=Math.min(...candidates.map(cubic));
    const fAtOne=coeff.reduce((s,x)=>s+x,0);
    const identity=(1-h)*(1-r)*k*(f+1)*margin/b;
    let status;
    if(Math.abs(margin)<=1e-10*Math.max(1,Math.abs(response))||Math.abs(fAtOne)<=tol||Math.abs(fAtOne-identity)>tol)status="boundary";
    else if(margin<0)status="necessary-fails";
    else if(minSufficient>tol&&a3>0)status="certified";
    else status="unresolved";
    return {weight,response,margin,threshold:1-weight*py,coeff,fAtOne,identity,minSufficient,status,
      dOutput:weight*shock,dNominal:response*shock,dReal:margin*shock};
  }
  return {example,check,polynomial};
});
