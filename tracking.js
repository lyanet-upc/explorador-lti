(function () {
  'use strict';
  const $=id=>document.getElementById(id),D=LTIDynamics,V=LTIView;
  const {fmt,esc,mi,mn,op,sup,sub,frac,par,fn,math}=V,S=mi('s'),K=mi('k'),tau=mi('τ'),xi=mi('ξ'),wn=sub(mi('ω'),mi('n')),Tz=sub(mi('T'),mi('z'));
  const defaults={order:1,k:1,tau:1,wn:1,xi:.5,type:0,tz:2,withZero:true};
  let state={...defaults},options={input:'step',amplitude:1,end:20},limits={x:[-12,3],y:[-8,8]},trail=[],lastSignature='',lastSeries=null,lastKey='',scheduled=false;
  let cursorTime=2,signalFrames=null;
  const signalY={response:null,error:null},signalRanges={response:null,error:null};
  function setSignalEnd(value){
    if(!Number.isFinite(value)||value<.01||value>10000){error('Cal un temps entre 0,01 i 10000 s.');return;}
    options.end=value;error('');sync();requestRender();
  }
  function createSignalAxes(){
    for(const key of ['response','error']){
      const name=key==='response'?'consigna i resposta':'error',prefix='cl-'+key;
      const toolbar=document.createElement('div');toolbar.className='time-axis-toolbar tracking-axis-toolbar';
      toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Temps i escala vertical: '+name);
      toolbar.innerHTML=`<div class="axis-group"><label for="${prefix}-end">Temps <small>(s)</small></label><button type="button" data-signal-axis="t-less" aria-label="Menys temps" title="Reduir a la meitat el temps de les dues gràfiques">−</button><input id="${prefix}-end" type="number" min="0.01" max="10000" step="any" value="20" aria-label="Temps final del gràfic en segons"><button type="button" data-signal-axis="t-more" aria-label="Més temps" title="Duplicar el temps de les dues gràfiques">+</button></div><div class="axis-group"><span>Escala</span><button type="button" data-signal-axis="y-out" aria-label="Allunyar l’escala vertical" title="Allunyar l’escala vertical">−</button><button type="button" data-signal-axis="y-in" aria-label="Ampliar l’escala vertical" title="Ampliar l’escala vertical">+</button><button id="${prefix}-y-auto" class="axis-auto" type="button" data-signal-axis="y-auto" title="Ajustar l’escala vertical a les dades d’aquesta gràfica">Auto</button></div><details id="${prefix}-axis-details" class="axis-details"><summary aria-label="Límits de l’escala vertical" title="Límits exactes de l’escala vertical">⋯</summary><div class="axis-popover"><strong>Límits de l’escala vertical</strong><small>${key==='response'?'Unitats: consigna i sortida':'Unitats: error de seguiment'}</small><label class="check"><input id="${prefix}-y-fixed" type="checkbox"> Fixar l’escala vertical</label><div id="${prefix}-y-limits" class="two-fields"><label for="${prefix}-y-min">Mínim<input id="${prefix}-y-min" type="number" step="any"></label><label for="${prefix}-y-max">Màxim<input id="${prefix}-y-max" type="number" step="any"></label></div><p>El temps és comú a les dues gràfiques. Els límits verticals manuals es mantenen en canviar els paràmetres.</p></div></details>`;
      const chart=$(prefix+'-chart');chart.before(toolbar);
      const end=$(prefix+'-end');for(const event of ['input','change'])end.addEventListener(event,e=>setSignalEnd(e.target.valueAsNumber));
      toolbar.querySelectorAll('[data-signal-axis]').forEach(button=>button.addEventListener('click',()=>{
        const action=button.dataset.signalAxis;
        if(action.startsWith('t-')){setSignalEnd(Math.max(.01,Math.min(10000,options.end*(action==='t-less'?.5:2))));return;}
        if(action==='y-auto'){signalY[key]=null;requestRender();return;}
        const bounds=signalRanges[key];if(!bounds)return;
        const [low,high]=bounds,center=low/2+high/2,half=(high-low)*(action==='y-in'?.25:1);
        if(!Number.isFinite(half)||half<=1e-14||half>1e150)return;
        signalY[key]=[center-half,center+half];requestRender();
      }));
      $(prefix+'-y-fixed').addEventListener('change',e=>{signalY[key]=e.target.checked?[...signalRanges[key]]:null;requestRender()});
      for(const [suffix,i] of [['min',0],['max',1]]){
        const field=$(prefix+'-y-'+suffix),update=e=>{
          const bounds=[...(signalY[key]||signalRanges[key])];bounds[i]=e.target.valueAsNumber;
          if(!bounds.every(Number.isFinite)||bounds[0]>=bounds[1]){error('El mínim ha de ser menor que el màxim.');e.target.setAttribute('aria-invalid','true');return;}
          signalY[key]=bounds;e.target.removeAttribute('aria-invalid');error('');requestRender();
        };field.addEventListener('input',update);field.addEventListener('change',update);
      }
      const details=$(prefix+'-axis-details');
      document.addEventListener('click',e=>{if(!details.contains(e.target))details.open=false});
      details.addEventListener('keydown',e=>{if(e.key==='Escape'){details.open=false;details.querySelector('summary').focus()}});
    }
  }
  function syncSignalAxes(){
    for(const key of ['response','error']){
      const prefix='cl-'+key,bounds=signalRanges[key],manual=signalY[key]!==null,end=$(prefix+'-end');
      if(document.activeElement!==end)end.value=Number(options.end.toPrecision(8));
      $(prefix+'-y-auto').setAttribute('aria-pressed',String(!manual));
      $(prefix+'-y-fixed').checked=manual;$(prefix+'-y-limits').hidden=!manual;
      for(const [suffix,i] of [['min',0],['max',1]]){const field=$(prefix+'-y-'+suffix);if(document.activeElement!==field)field.value=Number(bounds[i].toPrecision(8));}
      const toolbar=end.closest('.time-axis-toolbar');
      toolbar.querySelector('[data-signal-axis="t-less"]').disabled=options.end<=.01;
      toolbar.querySelector('[data-signal-axis="t-more"]').disabled=options.end>=10000;
      toolbar.querySelector('[data-signal-axis="y-in"]').disabled=bounds[1]-bounds[0]<1e-12;
    }
  }
  const definitions={k:{label:'Guany k',unit:'',range:[.01,10],bounds:[.0001,100],step:.01},tau:{label:'Constant de temps τ',unit:'s',range:[0,5],bounds:[0,5],step:.05},wn:{label:'Freqüència natural ωₙ',unit:'rad/s',range:[.1,15],bounds:[.01,30],step:.05},xi:{label:'Factor d’amortiment ξ',unit:'',range:[-3,5],bounds:[-3,5],step:.05},tz:{label:'Constant del zero Tz',unit:'s',range:[0,10],bounds:[0,20],step:.05}};
  const presets=[
    {id:'first0',label:'1r ordre · Tipus 0 · Esglaó',p:{order:1,k:1,tau:1,type:0},input:'step'},
    {id:'first1',label:'1r ordre · Tipus 1 · Rampa',p:{order:1,k:1,tau:1,type:1},input:'ramp'},
    {id:'first2',label:'1r ordre · Tipus 2 · Amb zero',p:{order:1,k:1,tau:1,type:2,withZero:true,tz:2},input:'parabola'},
    {id:'second0',label:'2n ordre · Tipus 0 · Esglaó',p:{order:2,k:1,wn:1,xi:.3,type:0},input:'step'},
    {id:'second1',label:'2n ordre · Tipus 1 · Estable',p:{order:2,k:.3,wn:1,xi:.3,type:1},input:'ramp'},
    {id:'second2',label:'2n ordre · Tipus 2 · Amb zero',p:{order:2,k:.1,wn:1,xi:.5,type:2,withZero:true,tz:2},input:'parabola'},
    {id:'unstable',label:'2n ordre · Tipus 1 · Inestable',p:{order:2,k:1,wn:1,xi:.3,type:1},input:'step'},
    {id:'nozero',label:'Tipus 2 · Sense zero · Inestable',p:{order:1,k:1,tau:1,type:2,withZero:false},input:'step'},
    {id:'static',label:'Límit τ = 0 · Model estàtic',p:{order:1,k:1,tau:0,type:0},input:'step'}
  ];
  function error(message){$('cl-input-error').textContent=message;$('cl-input-error').hidden=!message;}
  function apply(changes,custom=true){const candidate={...state,...changes};try{D.validate(candidate)}catch(e){error(e.message);return false;}state=candidate;error('');if(custom)$('cl-preset').value='';sync();requestRender();return true;}
  function createControls(){
    $('cl-preset').innerHTML='<option value="">Personalitzat</option>'+presets.map(p=>`<option value="${p.id}">${p.label}</option>`).join('');
    $('cl-parameters').innerHTML=Object.entries(definitions).map(([key,d])=>`<div class="parameter" id="cl-parameter-${key}"><div class="parameter-top"><label id="cl-${key}-label" for="cl-${key}-number">${d.label}${d.unit?` <small>(${d.unit})</small>`:''}</label><input id="cl-${key}-number" type="number" step="any" min="${d.bounds[0]}" max="${d.bounds[1]}" aria-labelledby="cl-${key}-label"></div><input id="cl-${key}-range" type="range" min="${d.range[0]}" max="${d.range[1]}" step="${d.step}" aria-labelledby="cl-${key}-label"><div class="range-labels" aria-hidden="true"><span>${fmt(d.range[0])}</span><span>${fmt(d.range[1])}</span></div></div>`).join('');
    for(const key of Object.keys(definitions)){
      $('cl-'+key+'-range').addEventListener('input',e=>apply({[key]:Number(e.target.value)}));
      const update=e=>{if(!Number.isFinite(e.target.valueAsNumber)){error('Introdueix un valor numèric finit.');return;}const valid=apply({[key]:e.target.valueAsNumber});e.target.setAttribute('aria-invalid',String(!valid));};
      $('cl-'+key+'-number').addEventListener('input',update);$('cl-'+key+'-number').addEventListener('change',update);
    }
  }
  function sync(){
    for(const [key,d] of Object.entries(definitions)){
      if(document.activeElement!==$('cl-'+key+'-number'))$('cl-'+key+'-number').value=state[key];
      const range=$('cl-'+key+'-range');range.min=Math.min(d.range[0],state[key]);range.max=Math.max(d.range[1],state[key]);range.value=state[key];
      $('cl-parameter-'+key).hidden=key==='tau'?state.order!==1:['wn','xi'].includes(key)?state.order!==2:key==='tz'?state.type!==2||!state.withZero:false;
    }
    $('cl-order1').setAttribute('aria-pressed',String(state.order===1));$('cl-order2').setAttribute('aria-pressed',String(state.order===2));
    $('cl-type').value=state.type;$('cl-with-zero').checked=state.withZero;$('cl-zero-controls').hidden=state.type!==2;
    $('cl-input').value=options.input;if(document.activeElement!==$('cl-amplitude'))$('cl-amplitude').value=options.amplitude;
    $('cl-amplitude-label').textContent=D.INPUTS[options.input].parameter;
    $('cl-input-help').textContent=D.INPUTS[options.input].name+' · '+{step:'r(t) = A·u(t)',impulse:'r(t) = A·δ(t) · A indica l’àrea.',ramp:'r(t) = A·t·u(t)',parabola:'r(t) = A·t²·u(t)/2'}[options.input];
    if(document.activeElement!==$('cl-end'))$('cl-end').value=options.end;
  }
  function polynomial(coefficients){
    const n=coefficients.length-1;let out='';coefficients.forEach((v,i)=>{if(v===0)return;const power=n-i;if(out)out+=op(v<0?'−':'+');else if(v<0)out+=op('−');if(Math.abs(v)!==1||power===0)out+=mn(Math.abs(v));if(power)out+=power===1?S:sup(S,mn(power));});return out||mn(0);
  }
  const transfer=tf=>frac(polynomial(tf.num),polynomial(tf.den));
  function updateFormulas(model){
    const first=state.order===1,baseNumerator=first?K:K+sup(wn,mn(2));
    const baseDenominator=first?(state.tau===0?mn(1):tau+S+op('+')+mn(1)):sup(S,mn(2))+op('+')+mn(2)+xi+wn+S+op('+')+sup(wn,mn(2));
    const integrators=state.type===0?'':(state.type===1?S:sup(S,mn(state.type)));
    const zero=state.type===2&&state.withZero&&state.tz!==0?par(mn(1)+op('+')+Tz+S):'';
    const denominator=integrators?(first&&state.tau===0?integrators:integrators+par(baseDenominator)):baseDenominator;
    const L=fn('L','s'),onePlusL=mn(1)+op('+')+L;
    const forwardFactor=frac(zero?mn(1)+op('+')+Tz+S:mn(1),sup(S,mi('ν')));
    const directResult=model.loop.den.length===1?mn(model.loop.num[0]/model.loop.den[0]):transfer(model.loop);
    $('cl-forward-composition').innerHTML=math(fn('G','s')+op('=')+forwardFactor+fn('F','s')+op('=')+directResult);
    $('cl-forward-note').textContent=`ν = ${state.type}${state.type===0?' · Sense integradors purs.':''}${zero?' · El factor 1 + Tz·s és el zero addicional del model.':''}`;
    $('cl-loop-formula').innerHTML=math(L+op('=')+fn('G','s')+fn('H','s')+op('=')+transfer(model.loop));
    const closedDenominator=mn(1)+op('+')+fn('G','s')+fn('H','s');
    $('cl-transfer-formula').innerHTML=math(frac(fn('Y','s'),fn('R','s'))+op('=')+frac(fn('G','s'),closedDenominator));
    $('cl-sensitivity-formula').innerHTML=math(frac(fn('E','s'),fn('R','s'))+op('=')+frac(mn(1),closedDenominator));
    $('cl-direct-formula').innerHTML=math(fn('G','s')+op('=')+(first&&state.tau===0&&state.type===0?K:frac(baseNumerator+zero,denominator)))+math(fn('H','s')+op('=')+mn(1));
    $('cl-transfer-result').innerHTML=math(frac(fn('Y','s'),fn('R','s'))+op('=')+frac(fn('G','s'),closedDenominator)+op('=')+transfer(model.transfer));
    $('cl-sensitivity-result').innerHTML=math(frac(fn('E','s'),fn('R','s'))+op('=')+frac(mn(1),closedDenominator)+op('=')+transfer(model.sensitivity));
    $('cl-sensitivity-definitions').innerHTML=math(fn('T','s')+op('=')+frac(L,onePlusL))+math(fn('S','s')+op('=')+frac(mn(1),onePlusL));
    $('cl-complementarity').innerHTML=math(fn('S','s')+op('+')+fn('T','s')+op('=')+mn(1));
    const A=mi('A'),t=mi('t'),u=fn('u','t'),kind=options.input;
    const input=kind==='step'?A+u:kind==='impulse'?A+fn('δ','t'):kind==='ramp'?A+t+u:frac(A+sup(t,mn(2)),mn(2))+u;
    const laplace=kind==='impulse'?A:frac(A,kind==='step'?S:sup(S,mn(kind==='ramp'?2:3)));
    $('cl-input-name').textContent='Consigna · '+D.INPUTS[kind].name;
    $('cl-input-amplitude').textContent=D.INPUTS[kind].parameter+' = '+fmt(options.amplitude);
    $('cl-input-time').innerHTML=math(fn('r','t')+op('=')+input);
    $('cl-input-laplace').innerHTML=math(fn('R','s')+op('=')+laplace);
    $('cl-base-formula').innerHTML=math(fn('F','s')+op('=')+(first&&state.tau===0?K:frac(baseNumerator,baseDenominator)))+`<span>${first&&state.tau===0?'Model estàtic: τ = 0.':`Model base de ${first?'primer':'segon'} ordre.`} G(s) inclou els integradors i, si escau, el zero.</span>`;
    $('cl-model-caption').textContent=`Model base: ${first?(state.tau===0?'estàtic':'primer ordre'):'segon ordre'} · Tipus ${state.type}`;
    $('cl-configured').textContent=`k = ${fmt(state.k)} · ${first?`τ = ${fmt(state.tau)} s`:`ξ = ${fmt(state.xi)} · ωₙ = ${fmt(state.wn)} rad/s`}${state.type===2&&state.withZero?` · Tz = ${fmt(state.tz)} s`:''} · H(s) = 1`;
  }
  function blockDiagram(){
    const c=V.colors(),blocks=[];if(state.type)blocks.push(state.type===1?'1/s':'1/s²');if(state.type===2&&state.withZero&&state.tz!==0)blocks.push('(1 + Tz·s)');blocks.push(state.order===1&&state.tau===0?'k':'F(s)');
    const n=blocks.length,gap=20,w=(450-gap*(n-1))/n;
    $('cl-block-diagram').innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 180" role="img" aria-label="Realimentació negativa unitària. El model directe inclou ${state.type} integrador${state.type===1?'':'s'} pur${state.type===1?'':'s'}."><defs><marker id="cl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="${c.text}"/></marker></defs><g stroke="${c.text}" fill="none" stroke-width="1.7"><path d="M30 60H118M162 60H240M690 60H842" marker-end="url(#cl-arrow)"/><circle cx="140" cy="60" r="22"/><rect x="230" y="22" width="470" height="76" rx="12" stroke="${c.grid}" fill="${c.accent}" fill-opacity=".04"/><path d="M800 60V146H523M407 146H140V84" marker-end="url(#cl-arrow)"/><rect x="407" y="126" width="116" height="40" rx="7" fill="${c.surface}"/>${blocks.map((label,i)=>`<rect x="${240+i*(w+gap)}" y="38" width="${w}" height="44" rx="7" fill="${c.surface}"/>${i<n-1?`<path d="M${240+i*(w+gap)+w} 60h${gap}" marker-end="url(#cl-arrow)"/>`:''}`).join('')}</g><g fill="${c.text}" font-family="system-ui,sans-serif" font-size="18" text-anchor="middle"><text x="64" y="43">r(t)</text><text x="197" y="43">e(t)</text><text x="813" y="43">y(t)</text><text x="465" y="153">H(s) = 1</text><text x="465" y="16" font-size="15" fill="${c.muted}">Model directe G(s)</text><text x="116" y="46">+</text><text x="153" y="104">−</text>${blocks.map((label,i)=>`<text x="${240+i*(w+gap)+w/2}" y="67">${label}</text>`).join('')}</g><circle cx="800" cy="60" r="3" fill="${c.text}"/></svg>`;
  }
  function metrics(s){
    const m=s.model,stable=m.stability==='stable';
    $('cl-type-result').textContent=`Tipus ${state.type}`;$('cl-order-result').textContent=`${state.type} integrador${state.type===1?'':'s'} de L(s) · Ordre tancat: ${m.order}`;
    $('cl-stability-result').textContent=stable?'Estable':m.stability==='marginal'?'Al límit d’estabilitat':'Inestable';
    $('cl-stability-result').className=stable?'result-stable':m.stability==='marginal'?'result-marginal':'result-unstable';
    $('cl-stability-detail').textContent=m.order===0?'Relació algebraica instantània.':stable?'Tots els pols tenen part real negativa.':m.stability==='marginal'?'No és asimptòticament estable.':'Hi ha pols al semiplà dret.';
    $('cl-ess').textContent=s.stationary.kind==='finite'?fmt(s.stationary.value,6):s.stationary.kind==='unbounded'?'No acotat (∞)':'No aplicable';
    $('cl-ess-detail').textContent=s.stationary.kind==='invalid'?'La taula requereix un llaç estable.':s.stationary.kind==='unbounded'?'La magnitud de l’error creix sense límit.':'Límit teòric quan t → ∞.';
  }
  function range(values,include=[]){let low=0,high=0;for(const v of [...values,...include])if(Number.isFinite(v)){low=Math.min(low,v);high=Math.max(high,v);}const margin=Math.max((high-low)*.1,.05);return [low-margin,high+margin];}
  function drawSignals(s){
    const m=s.model,finite=s.stationary.kind==='finite',notes=[],kind=options.input;
    const yf=kind==='step'&&finite?options.amplitude-s.stationary.value:null;
    const yr=signalY.response||range([...s.y,...s.reference],yf===null?[]:[yf]);
    const f=V.chartFrame($('cl-response-chart'),'cl-response',[0,s.end],yr,'Temps t (s)','Consigna i sortida','Consigna i resposta del llaç tancat',LTI.niceTicks(0,s.end,5),LTI.niceTicks(...yr,5));
    let b='<g clip-path="url(#cl-response-clip)">';
    const shaded=kind!=='impulse'&&$('cl-shade-error').checked;
    $('cl-shade-error').disabled=kind==='impulse';
    if(shaded){const outline=s.t.map((t,i)=>(i?'L':'M')+f.X(t).toFixed(2)+','+f.Y(s.reference[i]).toFixed(2));for(let i=s.t.length-1;i>=0;i--)outline.push('L'+f.X(s.t[i]).toFixed(2)+','+f.Y(s.y[i]).toFixed(2));b+=`<path class="tracking-error-area" d="${outline.join(' ')} Z" fill="${f.c.orange}" fill-opacity=".14" fill-rule="evenodd"><title>Diferència vertical e(t) = r(t) − y(t), amb H(s) = 1</title></path>`;}
    if(yf!==null&&yf!==0){const band=(m.order<=1?[.98*yf,yf]:[yf-.02*Math.abs(yf),yf+.02*Math.abs(yf)]).sort((a,b)=>a-b);b+=`<rect x="${f.m.left}" y="${f.Y(band[1])}" width="${f.w}" height="${Math.max(0,f.Y(band[0])-f.Y(band[1]))}" fill="${f.c.accent}" fill-opacity=".1"/>`+f.line(f.m.left,f.Y(yf),f.m.left+f.w,f.Y(yf),f.c.trail,'stroke-dasharray="3 4"');}
    if(state.order===1&&state.type===0&&state.tau>0&&kind==='step'&&options.amplitude!==0){const tc=state.tau/(1+state.k),marks=LTI.tauMarks(s.end,tc,false,f.w);for(const mark of marks.labels){b+=f.line(f.X(mark.at),f.m.top,f.X(mark.at),f.m.top+f.h,f.c.trail,'stroke-dasharray="3 4"');b+=f.text(f.X(mark.at),f.m.top+14,`${mark.n===1?'':mark.n}τₗ`,'text-anchor="middle"');}notes.push(`Constant de temps del llaç: τₗ = τ/(1+k) = ${fmt(tc)} s. Les marques τₗ pertanyen al llaç tancat.`);}
    if(kind!=='impulse'){if(kind==='step')b+=f.line(f.X(0),f.Y(0),f.X(0),f.Y(s.reference[0]),f.c.blue,'stroke-dasharray="7 5"');b+=f.path(s.t,s.reference,f.c.blue,'class="reference-curve" stroke-dasharray="7 5"');}
    b+=f.path(s.t,s.y,f.c.accent,'class="response-curve"');if(kind==='impulse'){b+=impulseArrow(f,options.amplitude,'A');if(s.impulseArea!==0)b+=f.text(f.m.left+f.w-5,f.m.top+15,`y(t): ${fmt(s.impulseArea)}·δ(t)`,'text-anchor="end" font-weight="600"');}b+='<g id="cl-response-cursor"></g></g>';f.finish(b);
    const er=signalY.error||range(s.error,finite&&$('cl-error-limit').checked?[s.stationary.value]:[]),e=V.chartFrame($('cl-error-chart'),'cl-error',[0,s.end],er,'Temps t (s)','Error e(t)','Error de seguiment',LTI.niceTicks(0,s.end,5),LTI.niceTicks(...er,5));
    let eb='<g clip-path="url(#cl-error-clip)">'+e.path(s.t,s.error,e.c.orange,'class="error-curve"');
    if(finite&&$('cl-error-limit').checked){const at=s.stationary.value;eb+=e.line(e.m.left,e.Y(at),e.m.left+e.w,e.Y(at),e.c.accent,'stroke-width="1.7" stroke-dasharray="7 5"');eb+=e.text(e.m.left+e.w-5,Math.min(e.m.top+e.h-5,Math.max(e.m.top+15,e.Y(at)-8)),`eₛₛ = ${fmt(at)}`,'text-anchor="end" font-weight="600"');}
    if(kind==='impulse'&&s.errorImpulseArea!==0)eb+=impulseArrow(e,s.errorImpulseArea,'Aₑ');eb+='<g id="cl-error-cursor"></g></g>';e.finish(eb);
    $('cl-error-legend').innerHTML=`<span class="legend-item"><span class="swatch error"></span>${kind==='impulse'?'Component regular de e(t), t > 0':'Error e(t)'}</span>`+(finite&&$('cl-error-limit').checked?'<span class="legend-item"><span class="swatch limit"></span>Límit teòric eₛₛ</span>':'');
    $('cl-time-caption').textContent=`Finestra fixa: 0–${fmt(s.end)} s · ${D.INPUTS[kind].name}${yf!==null?` · y∞ = ${fmt(yf)}`:''}`;
    $('cl-response-legend').innerHTML='<span class="legend-item"><span class="swatch reference"></span>Consigna r(t)</span><span class="legend-item"><span class="swatch"></span>Sortida y(t)</span>'+(shaded?'<span class="legend-item"><span class="swatch error-area"></span>Diferència r(t) − y(t)</span>':'')+(yf!==null&&yf!==0?`<span class="legend-item"><span class="swatch band"></span>${m.order<=1?'98–100 % de y∞':'Banda del ±2 % de y∞'}</span>`:'');
    if(s.truncated)notes.push(`L’avaluació s’atura a ${fmt(s.evaluationEnd)} s per evitar desbordaments; es conserva l’eix 0–${fmt(s.end)} s.`);
    if(s.undersampled)notes.push('Hi ha massa oscil·lacions per al detall del gràfic. Redueix el temps final per resoldre-les millor.');
    if(kind==='impulse')notes.push(`Les fletxes representen àrees d’impuls, no altures: A = ${fmt(options.amplitude)}, àrea singular de y(t) = ${fmt(s.impulseArea)}, àrea singular de e(t) = ${fmt(s.errorImpulseArea)}. Les corbes mostren la part regular.`);
    if(finite&&Math.abs(s.error.at(-1)-s.stationary.value)>.02*Math.max(1,Math.abs(options.amplitude),Math.abs(s.stationary.value)))notes.push('L’error al final de la finestra encara difereix del límit teòric. Pots augmentar el temps final.');
    if(signalY.response&&[...s.y,...s.reference].some(v=>v<yr[0]||v>yr[1]))notes.push('Hi ha valors de consigna o sortida fora dels límits verticals manuals. Prem «Auto» en aquesta gràfica per enquadrar-los.');
    if(signalY.error&&s.error.some(v=>v<er[0]||v>er[1]))notes.push('Hi ha valors d’error fora dels límits verticals manuals. Prem «Auto» a l’error per enquadrar-los.');
    signalRanges.response=[...yr];signalRanges.error=[...er];syncSignalAxes();
    $('cl-chart-notes').textContent=notes.join(' ');
    signalFrames={response:f,error:e,series:s};updateCursor();
  }
  function updateCursor(){
    if(!signalFrames)return;
    const {response:f,error:g,series:s}=signalFrames;
    const a=$('cl-response-cursor'),b=$('cl-error-cursor');if(!a||!b)return;
    if(s.input==='impulse'){a.innerHTML='';b.innerHTML='';$('cl-cursor-readout').textContent='Impuls ideal: la diferència en t = 0 pot contenir una delta de Dirac.';return;}
    const t=Math.max(0,Math.min(cursorTime,s.t.at(-1)));let lo=0,hi=s.t.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(s.t[mid]<=t)lo=mid;else hi=mid;}
    const alpha=(t-s.t[lo])/(s.t[hi]-s.t[lo]),y=s.y[lo]+alpha*(s.y[hi]-s.y[lo]),r=D.inputValue(s.input,s.amplitude,t),error=r-y;
    const x=f.X(t),ry=f.Y(r),yy=f.Y(y),top=Math.min(ry,yy),bottom=Math.max(ry,yy),right=x>f.m.left+f.w*.6;
    let vertical=f.line(x,ry,x,yy,f.c.orange,'stroke-width="2"');
    if(bottom-top>12)vertical+=`<path d="M${x-4} ${top+6}L${x} ${top}L${x+4} ${top+6}M${x-4} ${bottom-6}L${x} ${bottom}L${x+4} ${bottom-6}" stroke="${f.c.orange}" stroke-width="1.7" fill="none"/>`;
    a.innerHTML=f.line(x,f.m.top,x,f.m.top+f.h,f.c.trail,'stroke-dasharray="3 5" opacity=".55"')+vertical+`<circle cx="${x}" cy="${ry}" r="3" fill="${f.c.blue}"/><circle cx="${x}" cy="${yy}" r="3" fill="${f.c.accent}"/>`+f.text(x+(right?-8:8),Math.max(f.m.top+15,Math.min(f.m.top+f.h-5,top-9)),`e(t) = ${fmt(error,4)}`,`text-anchor="${right?'end':'start'}" font-weight="600"`)+`<title>t = ${fmt(t)} s; r = ${fmt(r)}; y = ${fmt(y)}; e = ${fmt(error)}</title>`;
    b.innerHTML=g.line(g.X(t),g.m.top,g.X(t),g.m.top+g.h,g.c.trail,'stroke-dasharray="3 5" opacity=".55"')+`<circle cx="${g.X(t)}" cy="${g.Y(error)}" r="4" stroke="${g.c.orange}" fill="${g.c.surface}" stroke-width="2"/>`;
    a.setAttribute('data-time',t);a.setAttribute('data-error',error);
    $('cl-cursor-readout').textContent=`Instant t = ${fmt(t)} s · e(t) = ${fmt(error,5)} · H(s) = 1`;
  }
  function impulseArrow(f,area,label){if(area===0)return '';const x=f.X(0)+4,start=f.Y(0),direction=area>0?-1:1,tip=Math.max(f.m.top+24,Math.min(f.m.top+f.h-24,start+direction*f.h*.42));return f.line(x,start,x,tip,f.c.blue,'stroke-width="2"')+`<path d="M${x-4} ${tip-direction*7}L${x} ${tip}L${x+4} ${tip-direction*7}" fill="none" stroke="${f.c.blue}" stroke-width="2"/>`+f.text(x+10,tip,`${label} = ${fmt(area)} (àrea)`);}
  function interpretation(s){
    const stable=s.model.stability==='stable',finite=s.stationary.kind==='finite',end=s.t.at(-1);
    $('cl-error-sample').textContent=`e(${fmt(end)} s) = ${fmt(s.error.at(-1),6)}`;
    const texts=[];
    if(!stable)texts.push('<strong>Primer, l’estabilitat.</strong> Aquest llaç no és asimptòticament estable. No s’aplica la taula d’error estacionari, encara que un límit algebraic sembli donar zero.');
    else if(s.stationary.kind==='unbounded')texts.push('<strong>Llaç estable, error no acotat (∞).</strong> Aquest tipus no pot seguir aquesta entrada amb un error finit. Una rampa o una paràbola són entrades no acotades: la seva sortida creixent no implica inestabilitat.');
    else texts.push(`<strong>Error estacionari teòric: ${fmt(s.stationary.value,6)}.</strong> ${s.stationary.value===0?'La diferència entre consigna i sortida tendeix a zero.':'La diferència tendeix a un valor constant; la sortida i la consigna poden semblar coincidir si es dibuixen a una escala gran.'}`);
    texts.push('<strong>Una mostra no és un límit.</strong> e(Tfinal) és el valor observat al final de la simulació; eₛₛ és el límit teòric quan t → ∞. La gràfica de l’error té una escala independent.');
    if(options.input!=='impulse')texts.push('<strong>La separació vertical és l’error instantani.</strong> Amb H(s)=1, e(t)=r(t)−y(t). El sombrejat ajuda a localitzar aquesta diferència; la marca vertical i el punt de la gràfica d’error comparteixen el mateix instant. El valor e(t) no és l’àrea total acumulada. Mou el punter, toca el gràfic o utilitza les fletxes del teclat per triar un instant.');
    if(state.order===1&&state.tau===0)texts.push('<strong>τ = 0.</strong> El model base és un guany estàtic. Es mantenen els integradors del model complet, però desapareix el pol −1/τ del model base.');
    else texts.push(`<strong>Transitori i precisió final.</strong> Canviar ${state.order===1?'τ':'ξ o ωₙ'} modifica la dinàmica i pot canviar l’estabilitat. Amb k i tipus fixos, la constant d’error finit es conserva mentre el llaç sigui estable.`);
    if(state.type===2)texts.push(state.withZero&&state.tz!==0?'El zero és una característica explícita del model d’estudi. El tipus continua sent 2 perquè el model té dos integradors purs.':'Dos integradors no garanteixen estabilitat. Els models base canònics sense zero no proporcionen un exemple de tipus 2 asimptòticament estable amb aquests paràmetres positius.');
    if(options.input==='impulse')texts.push('Per a t > 0, l’error regular és −y(t). En t = 0 pot contenir una delta de Dirac; no és un punt de valor finit. En un llaç estable, el límit final és zero.');
    $('cl-interpretation').innerHTML=texts.map(t=>`<p>${t}</p>`).join('');
    const L=fn('L','s');
    $('cl-derivation').innerHTML=math(L+op('=')+fn('G','s')+fn('H','s'))+math(fn('T','s')+op('=')+frac(L,mn(1)+op('+')+L))+math(fn('S','s')+op('=')+frac(mn(1),mn(1)+op('+')+L))+math(fn('E','s')+op('=')+fn('S','s')+fn('R','s'))+`<p>El tipus és el nombre de pols a l’origen de L(s)=G(s)H(s), sense cancel·lacions. L’ordre compta tots els pols. L’equació característica és 1+L(s)=0. H(s)=1 fa que l’error del comparador sigui també l’error de seguiment.</p><p>Amb un llaç asimptòticament estable, eₛₛ = lim<sub>s→0</sub> s·S(s)·R(s). Cal tenir en compte la transformada de l’entrada i comprovar les condicions del teorema del valor final.</p><p>${finite?'El límit actual s’obté de la constant d’error corresponent de L(s).':'El resultat actual requereix distingir un error no acotat (∞) d’un llaç inestable.'}</p>`;
  }
  function errorTable(s){
    const stable=s.model.stability==='stable',degree=D.INPUTS[options.input].degree,a=options.amplitude;
    const formula=[['A/(1 + Kₚ)','No acotat (∞)','No acotat (∞)'],['0','A/Kᵥ','No acotat (∞)'],['0','0','A/Kₐ']];
    $('cl-error-table').innerHTML='<caption class="sr-only">Error estacionari segons el tipus i l’entrada, condicionat a l’estabilitat del llaç</caption><thead><tr><th scope="col">Tipus</th><th scope="col">Esglaó<br>A·u(t)</th><th scope="col">Rampa<br>A·t·u(t)</th><th scope="col">Paràbola<br>A·t²·u(t)/2</th></tr></thead><tbody>'+formula.map((row,type)=>`<tr${type===state.type?' class="current-type"':''}><th scope="row">${type}</th>${row.map((v,col)=>{const selected=type===state.type&&col===degree;const val=a===0?0:type<col?null:type>col?0:a/(type===0?1+state.k:state.k);return `<td${selected?` class="selected-error${stable?'':' invalid-error'}" aria-current="true"`:''}><span>${v}</span>${selected?`<strong>${!stable?'No aplicable':val===null?'|e| → ∞':fmt(val,6)}</strong>`:''}</td>`;}).join('')}</tr>`).join('')+'</tbody>';
    $('cl-table-condition').textContent=stable?'Condició complerta: el llaç tancat és asimptòticament estable.':'Condició no complerta: el cas actual no admet la predicció de la taula.';
    $('cl-table-condition').className='table-condition '+(stable?'':'condition-invalid');
    const kp=state.type===0?fmt(state.k):'∞',kv=state.type===0?'0':state.type===1?fmt(state.k):'∞',ka=state.type===2?fmt(state.k):'0';
    $('cl-constants').innerHTML=`<span>Kₚ = ${kp}</span><span>Kᵥ = ${kv}</span><span>Kₐ = ${ka}</span><small>Kₚ = lim L(s) · Kᵥ = lim sL(s) · Kₐ = lim s²L(s), quan s → 0.</small>`;
    $('cl-impulse-note').textContent=options.input==='impulse'?'L’impuls no selecciona cap columna: el seu límit final és zero en els casos estables, però e(t) pot contenir una delta a t = 0.':'La cel·la ressaltada correspon al tipus i a l’entrada actuals. Els valors numèrics utilitzen l’amplitud configurada.';
  }
  function drawPoles(s){
    const m=s.model,c=V.colors(),f=V.chartFrame($('cl-pole-chart'),'cl-poles',limits.x,limits.y,'Part real Re(s) (s⁻¹)','Part imaginària Im(s) (s⁻¹)','Pols i zeros del llaç tancat',LTI.niceTicks(...limits.x,5),LTI.niceTicks(...limits.y,4));
    let b='<g clip-path="url(#cl-poles-clip)">';
    b+=f.line(f.X(0),f.m.top,f.X(0),f.m.top+f.h,c.trail,'stroke-dasharray="3 4"')+f.line(f.m.left,f.Y(0),f.m.left+f.w,f.Y(0),c.trail,'stroke-dasharray="3 4"');
    if($('cl-trail').checked){const visible=[];for(const p of trail){const x=f.X(p.re),y=f.Y(p.im);if(visible.some(q=>Math.hypot(x-q[0],y-q[1])<4))continue;visible.push([x,y]);b+=`<circle class="pole-recent-point" cx="${x}" cy="${y}" r="1.7" fill="${c.blue}" opacity=".3"/>`;}}
    m.poles.forEach((p,i)=>{const x=f.X(p.re),y=f.Y(p.im);b+=`<g class="svg-point" tabindex="0"><title>p${i+1} = ${V.formatPole(p)} s⁻¹</title><path d="M${x-5} ${y-5}L${x+5} ${y+5}M${x-5} ${y+5}L${x+5} ${y-5}" stroke="${c.blue}" stroke-width="2.8"/></g>`;});
    m.zeros.forEach((p,i)=>b+=`<circle cx="${f.X(p.re)}" cy="${f.Y(p.im)}" r="6" fill="${c.surface}" stroke="${c.orange}" stroke-width="2.5"><title>z${i+1} = ${V.formatPole(p)} s⁻¹</title></circle>`);b+='</g>';f.finish(b);
    const outside=[...m.poles,...m.zeros].filter(p=>p.re<limits.x[0]||p.re>limits.x[1]||p.im<limits.y[0]||p.im>limits.y[1]);
    $('cl-pole-note').textContent=(outside.length?`${outside.length} pol(s) o zero(s) fora de la finestra: ${outside.map(V.formatPole).join('; ')}. Pots enquadrar els actuals. `:'')+'Els eixos es mantenen fixos quan canvies paràmetres.'+(state.order===1?' Quan τ → 0⁺, un pol pot anar cap a −∞; a τ = 0 es redueix l’ordre.':'');
    $('cl-pole-data').innerHTML=[...m.poles.map((p,i)=>`<li>p${i+1} = ${esc(V.formatPole(p))} s⁻¹</li>`),...m.zeros.map((p,i)=>`<li>z${i+1} = ${esc(V.formatPole(p))} s⁻¹</li>`)].join('')?'<ul>'+[...m.poles.map((p,i)=>`<li>p${i+1} = ${esc(V.formatPole(p))} s⁻¹</li>`),...m.zeros.map((p,i)=>`<li>z${i+1} = ${esc(V.formatPole(p))} s⁻¹</li>`)].join('')+'</ul>':'Model estàtic: sense pols ni zeros finits.';
  }
  function fitPoles(){const points=lastSeries?[...lastSeries.model.poles,...lastSeries.model.zeros]:[];const x=points.map(p=>p.re),y=points.map(p=>p.im);limits={x:range(x),y:range(y)};if(limits.y[1]-limits.y[0]<2)limits.y=[-1,1];$('cl-pole-view').value='fit';requestRender();}
  function requestRender(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;render()});}
  function render(){
    if($('tracking-panel').hidden)return;
    try{
      const key=JSON.stringify([state,options]);if(key!==lastKey){lastSeries=D.closedSeries(state,options);lastKey=key;}
      const s=lastSeries,signature=JSON.stringify([state.order,state.type,s.model.poles]);
      if(signature!==lastSignature){if($('cl-trail').checked){trail.push(...s.model.poles);trail=trail.slice(-64);}lastSignature=signature;}
      blockDiagram();updateFormulas(s.model);metrics(s);drawSignals(s);interpretation(s);errorTable(s);drawPoles(s);
    }catch(e){error('No s’ha pogut avaluar el model: '+e.message);}
  }
  function selectTab(name){const tracking=name==='tracking';$('plant-panel').hidden=tracking;$('tracking-panel').hidden=!tracking;for(const id of ['plant','tracking']){$('tab-'+id).setAttribute('aria-selected',String(name===id));$('tab-'+id).tabIndex=name===id?0:-1;}if(tracking)requestRender();else exploradorLTI.render();}
  for(const name of ['plant','tracking']){
    $('tab-'+name).addEventListener('click',()=>selectTab(name));
    $('tab-'+name).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?'plant':e.key==='End'?'tracking':name==='plant'?'tracking':'plant';selectTab(next);$('tab-'+next).focus();}});
  }
  $('cl-order1').addEventListener('click',()=>{trail=[];apply({order:1})});$('cl-order2').addEventListener('click',()=>{trail=[];apply({order:2})});
  $('cl-type').addEventListener('change',e=>{trail=[];apply({type:Number(e.target.value)})});
  $('cl-with-zero').addEventListener('change',e=>apply({withZero:e.target.checked}));
  $('cl-preset').addEventListener('change',e=>{const preset=presets.find(p=>p.id===e.target.value);if(!preset)return;options.input=preset.input;trail=[];apply({...defaults,...preset.p},false);});
  $('cl-input').addEventListener('change',e=>{options.input=e.target.value;sync();requestRender()});
  for(const [id,key] of [['cl-amplitude','amplitude'],['cl-end','end']]){const update=e=>{if(!e.target.checkValidity()||!Number.isFinite(e.target.valueAsNumber)){error(key==='end'?'Cal un temps entre 0,01 i 10000 s.':'Cal una amplitud entre −10000 i 10000.');return;}options[key]=e.target.valueAsNumber;error('');sync();requestRender();};$(id).addEventListener('input',update);$(id).addEventListener('change',update);}
  $('cl-error-limit').addEventListener('change',requestRender);$('cl-trail').addEventListener('change',()=>{trail=[];lastSignature='';requestRender()});$('cl-clear-trail').addEventListener('click',()=>{trail=[];requestRender()});
  $('cl-shade-error').addEventListener('change',requestRender);
  for(const [id,key] of [['cl-response-chart','response'],['cl-error-chart','error']]){
    const chart=$(id);chart.tabIndex=0;chart.setAttribute('aria-label','Gràfic de seguiment: esquerra/dreta per seleccionar un instant');
    const point=e=>{if(!signalFrames||options.input==='impulse')return;const f=signalFrames[key],r=chart.getBoundingClientRect();cursorTime=Math.max(0,Math.min(options.end,((e.clientX-r.left)*f.width/r.width-f.m.left)/f.w*options.end));updateCursor();};
    chart.addEventListener('pointermove',point);chart.addEventListener('pointerdown',point);
    chart.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||options.input==='impulse')return;e.preventDefault();cursorTime=e.key==='Home'?0:e.key==='End'?options.end:Math.max(0,Math.min(options.end,cursorTime+(e.key==='ArrowRight'?1:-1)*options.end/50));updateCursor();});
  }
  $('cl-pole-view').addEventListener('change',e=>{if(e.target.value==='fit')fitPoles();else if(e.target.value==='reference'){limits={x:[-12,3],y:[-8,8]};requestRender();}});
  $('cl-pole-reset').addEventListener('click',()=>{limits={x:[-12,3],y:[-8,8]};$('cl-pole-view').value='reference';requestRender()});
  $('cl-fit-poles').addEventListener('click',fitPoles);
  const host=$('cl-pole-chart');let drag=null;
  function zoom(factor,x=(limits.x[0]+limits.x[1])/2,y=(limits.y[0]+limits.y[1])/2){if((limits.x[1]-limits.x[0])*factor<1e-7||(limits.x[1]-limits.x[0])*factor>1e8)return;limits={x:limits.x.map(v=>x+(v-x)*factor),y:limits.y.map(v=>y+(v-y)*factor)};$('cl-pole-view').value='manual';requestRender();}
  host.addEventListener('wheel',e=>{e.preventDefault();const r=host.getBoundingClientRect(),rx=Math.max(0,Math.min(1,(e.clientX-r.left-64)/(r.width-82))),ry=Math.max(0,Math.min(1,1-(e.clientY-r.top-18)/(r.height-69)));zoom(Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.002),limits.x[0]+rx*(limits.x[1]-limits.x[0]),limits.y[0]+ry*(limits.y[1]-limits.y[0]));},{passive:false});
  host.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,limits:structuredClone(limits)};host.setPointerCapture(e.pointerId)});
  host.addEventListener('pointermove',e=>{if(!drag)return;const dx=(e.clientX-drag.x)/(host.clientWidth-82)*(drag.limits.x[1]-drag.limits.x[0]),dy=(e.clientY-drag.y)/(host.clientHeight-69)*(drag.limits.y[1]-drag.limits.y[0]);limits={x:drag.limits.x.map(v=>v-dx),y:drag.limits.y.map(v=>v+dy)};$('cl-pole-view').value='manual';requestRender()});
  host.addEventListener('pointerup',()=>drag=null);host.addEventListener('pointercancel',()=>drag=null);host.addEventListener('keydown',e=>{if(['+','=','-','Home'].includes(e.key)){e.preventDefault();if(e.key==='Home'){$('cl-pole-reset').click();}else zoom(e.key==='-'?1.25:.8);}});
  $('cl-reset').addEventListener('click',()=>{signalY.response=null;signalY.error=null;state={...defaults};options={input:'step',amplitude:1,end:20};trail=[];lastSignature='';$('cl-preset').value='first0';$('cl-error-limit').checked=true;$('cl-shade-error').checked=true;cursorTime=2;$('cl-trail').checked=false;$('cl-pole-reset').click();sync();error('');requestRender()});
  for(const [id,hostId,name] of [['cl-export-response','cl-response-chart','seguiment.svg'],['cl-export-error','cl-error-chart','error-seguiment.svg'],['cl-export-poles','cl-pole-chart','pols-llac-tancat.svg']])$(id).addEventListener('click',()=>V.exportSVG(hostId,name));
  new ResizeObserver(requestRender).observe($('tracking-main'));new MutationObserver(requestRender).observe(document.body,{attributes:true,attributeFilter:['class']});
  createSignalAxes();createControls();sync();$('cl-preset').value='first0';
  window.exploradorSeguiment={getState:()=>({parameters:{...state},options:{...options},series:lastSeries,poleLimits:structuredClone(limits)}),setParameters:apply,selectTab,render:requestRender};
})();
