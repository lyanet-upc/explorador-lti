(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTIDynamics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const INPUTS = Object.freeze({step:{name:'Esglaó (step)',parameter:'Amplitud A',degree:0},impulse:{name:'Impuls ideal',parameter:'Àrea A',degree:-1},ramp:{name:'Rampa',parameter:'Pendent A',degree:1},parabola:{name:'Paràbola',parameter:'Acceleració A',degree:2}});
  const trim = a => { let i=0; while(i<a.length-1&&a[i]===0)i++; return a.slice(i); };
  function addPoly(a,b) {const n=Math.max(a.length,b.length),r=Array(n).fill(0);a.forEach((v,i)=>r[n-a.length+i]+=v);b.forEach((v,i)=>r[n-b.length+i]+=v);return trim(r);}
  function convolve(a,b) {const r=Array(a.length+b.length-1).fill(0);a.forEach((v,i)=>b.forEach((w,j)=>r[i+j]+=v*w));return trim(r);}
  function base(p) {return p.k===0?{num:[0],den:[1]}:{num:[p.order===1?p.k:p.k*p.wn*p.wn],den:trim(p.order===1?[p.tau,1]:[1,2*p.xi*p.wn,p.wn*p.wn])};}
  function validate(p) {
    if(![1,2].includes(p.order)||![0,1,2].includes(p.type))throw new Error('Selecciona el model base i el tipus.');
    for(const key of ['k','tau','wn','xi','tz'])if(!Number.isFinite(p[key]))throw new Error('Introdueix paràmetres finits.');
    if(p.k<.0001||p.k>100)throw new Error('En aquest mòdul cal 0,0001 ≤ k ≤ 100.');
    if(p.tau<0||p.tau>5||p.tau>0&&p.tau<.0001)throw new Error('Cal τ = 0 o bé 0,0001 ≤ τ ≤ 5 s.');
    if(p.wn<.01||p.wn>30)throw new Error('Cal 0,01 ≤ ωₙ ≤ 30 rad/s.');
    if(p.xi< -3||p.xi>5)throw new Error('Cal −3 ≤ ξ ≤ 5.');
    if(p.tz<0||p.tz>20)throw new Error('Cal 0 ≤ Tz ≤ 20 s.');
  }
  // Complex arithmetic is only needed for the small (degree <= 4) characteristic polynomial.
  const z=(re,im=0)=>({re,im}), plus=(a,b)=>z(a.re+b.re,a.im+b.im), minus=(a,b)=>z(a.re-b.re,a.im-b.im);
  const times=(a,b)=>z(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
  const divide=(a,b)=>{const d=b.re*b.re+b.im*b.im;return z((a.re*b.re+a.im*b.im)/d,(a.im*b.re-a.re*b.im)/d);};
  const abs=a=>Math.hypot(a.re,a.im);
  function roots(coefficients) {
    const c=trim(coefficients),n=c.length-1;if(!n)return [];
    if(c.at(-1)===0)return [...roots(c.slice(0,-1)),z(0)];
    if(n===1)return [z(-c[1]/c[0])];
    if(n===2){
      const [a,b,d]=c,disc=b*b-4*a*d;
      if(disc<0)return [z(-b/(2*a),Math.sqrt(-disc)/(2*Math.abs(a))),z(-b/(2*a),-Math.sqrt(-disc)/(2*Math.abs(a)))];
      if(disc===0)return [z(-b/(2*a)),z(-b/(2*a))];
      const q=-(b+(b<0?-1:1)*Math.sqrt(disc))/2;
      return [z(q/a),z(d/q)].sort((a,b)=>b.re-a.re);
    }
    const monic=c.map(v=>v/c[0]);
    const scale=Math.max(...monic.slice(1).map((v,i)=>Math.abs(v)**(1/(i+1))));
    const a=monic.map((v,i)=>v/scale**i);
    let ps=Array.from({length:n},(_,i)=>z(1.7*Math.cos(2*Math.PI*(i+.37)/n),1.7*Math.sin(2*Math.PI*(i+.37)/n)));
    for(let iter=0;iter<1200;iter++){
      let movement=0;
      const next=ps.map((p,i)=>{
        let value=z(a[0]),derivative=z(0);
        for(let j=1;j<=n;j++){derivative=plus(times(derivative,p),value);value=plus(times(value,p),z(a[j]));}
        if(abs(value)<1e-30)return p;
        let newton=divide(value,derivative),sum=z(0);
        for(let j=0;j<n;j++)if(i!==j){const gap=minus(p,ps[j]);if(abs(gap)>1e-20)sum=plus(sum,divide(z(1),gap));}
        let correction=divide(newton,minus(z(1),times(newton,sum)));
        if(!Number.isFinite(correction.re)||!Number.isFinite(correction.im))correction=z(1e-9*(i+1),1e-9);
        movement=Math.max(movement,abs(correction));return minus(p,correction);
      });
      ps=next;if(movement<2e-14)break;
    }
    return ps.map(p=>z(p.re*scale,Math.abs(p.im*scale)<2e-8*Math.max(1,Math.abs(p.re*scale))?0:p.im*scale)).sort((a,b)=>b.re-a.re||b.im-a.im);
  }
  function stability(den,ps) {
    const a=trim(den).map(v=>v/den.find(v=>v!==0)),n=a.length-1;
    if(n===0)return 'stable';
    let conditions=a.slice(1).map(v=>({v,scale:Math.abs(v)}));
    if(n>=3)conditions.push({v:a[1]*a[2]-a[3],scale:Math.abs(a[1]*a[2])+Math.abs(a[3])});
    if(n===4)conditions.push({v:a[1]*a[2]*a[3]-a[3]**2-a[1]**2*a[4],scale:Math.abs(a[1]*a[2]*a[3])+a[3]**2+Math.abs(a[1]**2*a[4])});
    if(conditions.every(c=>c.v>1e-11*Math.max(1e-30,c.scale)))return 'stable';
    if(ps.some(p=>p.re>1e-7*Math.max(1,abs(p))))return 'unstable';
    if(conditions.some(c=>c.v< -1e-10*Math.max(1e-30,c.scale)))return 'unstable';
    return 'marginal';
  }
  function closedModel(p) {
    validate(p);const f=base(p);
    const num=p.type===2&&p.withZero?convolve(f.num,[p.tz,1]):f.num;
    const den=[...f.den,...Array(p.type).fill(0)],characteristic=addPoly(den,num),ps=roots(characteristic);
    return {base:f,loop:{num,den},transfer:{num,den:characteristic},sensitivity:{num:den,den:characteristic},poles:ps,zeros:roots(num),stability:stability(characteristic,ps),order:characteristic.length-1,type:p.type};
  }
  function realization(tf) {
    const den=trim(tf.den),num=trim(tf.num),n=den.length-1,lead=den[0],a=den.map(v=>v/lead),b=Array(n+1).fill(0);
    if(num.length>den.length)throw new Error('El model no és propi.');
    num.forEach((v,i)=>b[n+1-num.length+i]=v/lead);
    const D=b[0],A=Array(n*n).fill(0),B=Array(n).fill(0),C=Array(n).fill(0);
    for(let i=0;i<n-1;i++)A[i*n+i+1]=1;
    for(let i=0;i<n;i++){A[(n-1)*n+i]=-a[n-i];C[i]=b[n-i]-D*a[n-i];}
    if(n)B[n-1]=1;return {A,B,C,D,n};
  }
  const identity=n=>Array.from({length:n*n},(_,i)=>i%(n+1)===0?1:0);
  function multiply(a,b,n){const c=Array(n*n).fill(0);for(let i=0;i<n;i++)for(let k=0;k<n;k++){const v=a[i*n+k];if(v)for(let j=0;j<n;j++)c[i*n+j]+=v*b[k*n+j];}return c;}
  function combination(n,terms){const r=Array(n*n).fill(0);for(const [v,a] of terms)for(let i=0;i<r.length;i++)r[i]+=v*a[i];return r;}
  function solve(a,b,n){a=a.slice();b=b.slice();for(let j=0;j<n;j++){
    let pivot=j;for(let i=j+1;i<n;i++)if(Math.abs(a[i*n+j])>Math.abs(a[pivot*n+j]))pivot=i;
    if(!a[pivot*n+j])throw new Error('No es pot calcular l’evolució d’aquest model.');
    if(pivot!==j)for(let k=0;k<n;k++){[a[j*n+k],a[pivot*n+k]]=[a[pivot*n+k],a[j*n+k]];[b[j*n+k],b[pivot*n+k]]=[b[pivot*n+k],b[j*n+k]];}
    for(let i=j+1;i<n;i++){const f=a[i*n+j]/a[j*n+j];for(let k=j;k<n;k++)a[i*n+k]-=f*a[j*n+k];for(let k=0;k<n;k++)b[i*n+k]-=f*b[j*n+k];}
  }const x=Array(n*n).fill(0);for(let i=n-1;i>=0;i--)for(let j=0;j<n;j++){let v=b[i*n+j];for(let k=i+1;k<n;k++)v-=a[i*n+k]*x[k*n+j];x[i*n+j]=v/a[i*n+i];}return x;}
  // Higham scaling-and-squaring with [13/13] Padé: no integration-step stability restriction.
  function expm(a,n) {
    if(!n)return [];
    let norm=0;for(let j=0;j<n;j++){let v=0;for(let i=0;i<n;i++)v+=Math.abs(a[i*n+j]);norm=Math.max(norm,v);}
    const s=Math.max(0,Math.ceil(Math.log2(norm/5.371920351148152))),x=a.map(v=>v/2**s),I=identity(n);
    const x2=multiply(x,x,n),x4=multiply(x2,x2,n),x6=multiply(x4,x2,n);
    const b=[64764752532480000,32382376266240000,7771770303897600,1187353796428800,129060195264000,10559470521600,670442572800,33522128640,1323241920,40840800,960960,16380,182,1];
    const u=multiply(x,combination(n,[[1,multiply(x6,combination(n,[[b[13],x6],[b[11],x4],[b[9],x2]]),n)],[b[7],x6],[b[5],x4],[b[3],x2],[b[1],I]]),n);
    const v=combination(n,[[1,multiply(x6,combination(n,[[b[12],x6],[b[10],x4],[b[8],x2]]),n)],[b[6],x6],[b[4],x4],[b[2],x2],[b[0],I]]);
    let r=solve(combination(n,[[1,v],[-1,u]]),combination(n,[[1,v],[1,u]]),n);
    for(let j=0;j<s;j++)r=multiply(r,r,n);return r;
  }
  function inputValue(kind,amplitude,t){const m=INPUTS[kind].degree;return m<0?0:amplitude*(m===0?1:m===1?t:t*t/2);}
  function simulate(tf,times,kind='step',amplitude=1) {
    if(!INPUTS[kind]||!Number.isFinite(amplitude))throw new Error('Entrada no vàlida.');
    const r=realization(tf),m=INPUTS[kind].degree,extra=m<0?0:m+1,n=r.n+extra;
    const A=Array(n*n).fill(0);let state=Array(n).fill(0);
    for(let i=0;i<r.n;i++)for(let j=0;j<r.n;j++)A[i*n+j]=r.A[i*r.n+j];
    if(m<0)for(let i=0;i<r.n;i++)state[i]=r.B[i]*amplitude;
    else {for(let i=0;i<r.n;i++)A[i*n+r.n]=r.B[i];for(let i=0;i<extra-1;i++)A[(r.n+i)*n+r.n+i+1]=1;state[n-1]=amplitude;}
    const cache=new Map(),output=[];let previous=0;
    for(const t of times){
      if(t<previous||t<0||!Number.isFinite(t))throw new Error('Els instants han de ser finits i creixents.');
      const dt=t-previous;
      if(n&&dt>0){const key=dt.toPrecision(10);let transition=cache.get(key);if(!transition){transition=expm(A.map(v=>v*dt),n);cache.set(key,transition);}const next=Array(n).fill(0);for(let i=0;i<n;i++)for(let j=0;j<n;j++)next[i]+=transition[i*n+j]*state[j];state=next;}
      let y=m<0?0:r.D*inputValue(kind,amplitude,t);for(let i=0;i<r.n;i++)y+=r.C[i]*state[i];output.push(y);previous=t;
    }
    return {y:output,impulseArea:m<0?r.D*amplitude:0};
  }
  function timeGrid(end,ps=[],samples=900) {
    if(!Number.isFinite(end)||end<=0)throw new Error('El temps final ha de ser finit i positiu.');
    const growth=Math.max(0,...ps.map(p=>p.re));const evaluationEnd=growth*end>60?60/growth:end;
    const frequency=Math.max(0,...ps.map(p=>Math.abs(p.im))),desired=Math.max(samples,Math.ceil(evaluationEnd*frequency*12/(2*Math.PI))),count=Math.min(6000,desired);
    const values=Array.from({length:count+1},(_,i)=>evaluationEnd*i/count);
    const fast=Math.max(1/evaluationEnd,...ps.map(abs)),start=Math.min(evaluationEnd/100,1/(100*fast));
    for(let i=0;i<=150;i++)values.push(start*Math.exp(i/150*Math.log(evaluationEnd/start)));
    values.sort((a,b)=>a-b);return {t:values.filter((v,i)=>i===0||v-values[i-1]>1e-12*Math.max(1,evaluationEnd)),evaluationEnd,truncated:evaluationEnd<end,undersampled:desired>6000};
  }
  function stationary(model,p,kind,amplitude) {
    if(model.stability!=='stable')return {kind:'invalid',value:null};
    const degree=INPUTS[kind].degree;
    if(degree<0)return {kind:'finite',value:0};
    if(amplitude===0)return {kind:'finite',value:0};
    if(p.type<degree)return {kind:'unbounded',value:null};
    return {kind:'finite',value:p.type>degree?0:amplitude/(p.type===0?1+p.k:p.k)};
  }
  function closedSeries(p,options={}) {
    const model=closedModel(p),end=options.end??20,kind=options.input??'step',amplitude=options.amplitude??1;
    const grid=timeGrid(end,model.poles,options.samples),response=simulate(model.transfer,grid.t,kind,amplitude);
    const reference=grid.t.map(t=>inputValue(kind,amplitude,t)),error=reference.map((v,i)=>v-response.y[i]);
    return {...grid,end,model,input:kind,amplitude,reference,y:response.y,error,impulseArea:response.impulseArea,errorImpulseArea:kind==='impulse'?amplitude-response.impulseArea:0,stationary:stationary(model,p,kind,amplitude)};
  }
  function openSeries(p,options={}) {
    const tf=base(p),ps=roots(tf.den),grid=timeGrid(options.end??20,ps,options.samples);
    const out=simulate(tf,grid.t,options.input??'step',options.amplitude??1);
    return {...grid,...out,end:options.end??20};
  }
  return {INPUTS,addPoly,convolve,base,validate,roots,stability,closedModel,realization,expm,simulate,inputValue,timeGrid,stationary,closedSeries,openSeries};
});
