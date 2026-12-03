(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (x, digits = 4) => {
    if (!Number.isFinite(x)) return '—';
    if (Object.is(x, -0) || x === 0) return '0';
    if (Math.abs(x) >= 1e5 || Math.abs(x) < 1e-3) return x.toExponential(2).replace('.', ',').replace('-', '−');
    return new Intl.NumberFormat('ca-ES', { maximumSignificantDigits: digits }).format(x).replace('-', '−');
  };
  const mi = s => `<mi>${esc(s)}</mi>`, mn = n => `<mn>${esc(Number(n.toPrecision(4)))}</mn>`;
  const op = s => `<mo>${esc(s)}</mo>`, row = s => `<mrow>${s}</mrow>`;
  const sub = (a,b) => `<msub>${a}${b}</msub>`, sup = (a,b) => `<msup>${a}${b}</msup>`;
  const frac = (a,b) => `<mfrac>${row(a)}${row(b)}</mfrac>`;
  const par = s => op('(')+s+op(')'), fn = (s,arg) => mi(s)+par(mi(arg));
  const G = approx => (approx ? sub(mi('G'),mi('a')) : mi('G'))+par(mi('s'));
  const math = s => `<math display="block">${row(s)}</math>`;
  const S = mi('s'), T = mi('t'), K = mi('k'), tau = mi('τ'), xi = mi('ξ'), wn = sub(mi('ω'),mi('n'));
  const exp = s => sup(mi('e'),row(s));
  const psub = n => sub(mi('p'),mn(n));
  let state = { ...LTI.DEFAULTS };
  const ranges = Object.fromEntries(Object.entries(LTI.DEFAULT_RANGES).map(([k,v])=>[k,[...v]]));
  const options = { percent:false, normalized:false, auto:false, end:20, fixedY:false, yMin:-0.2, yMax:5.5 };
  const excitation = {kind:'step',amplitude:1};
  const horizons = {1:20,2:20};
  const views = {1:'detail',2:'full'};
  let poleLimits = LTI.envelope(2,ranges), trail = [], previousSignature = '', lastSeries, lastModel, scheduled = false;
  let cursorTime = 2, timeFrame = null, trailContext = '';
  const yViews = new Map();let yViewKey='2:raw';
  const pathModes={1:'tau',2:'xi'};
  function syncYView(percent){
    const stableStep=state.order===1&&state.tau>0&&state.k!==0&&excitation.kind==='step'&&excitation.amplitude!==0;
    const key=state.order+':'+(percent?'percent':stableStep?'step':'raw');
    if(key!==yViewKey){
      yViews.set(yViewKey,{fixedY:options.fixedY,yMin:options.yMin,yMax:options.yMax});
      Object.assign(options,yViews.get(key)||{fixedY:stableStep&&!percent,yMin:percent?-3:-.2,yMax:percent?105:5.5});yViewKey=key;
    }
  }
  const initialTheme = (()=>{ try{return localStorage.getItem('lti-theme')}catch{return null} })();
  const definitions = {
    k:{name:'Guany estàtic k',unit:'',step:0.1}, tau:{name:'Constant de temps τ',unit:'s',step:0.05},
    wn:{name:'Freqüència natural ωₙ',unit:'rad/s',step:0.1}, xi:{name:'Factor d’amortiment ξ',unit:'',step:0.05}
  };
  function showError(text) { $('input-error').textContent=text; $('input-error').hidden=!text; }
  function applyParameters(changes) {
    const candidate={...state,...changes};
    try {LTI.validate(candidate)} catch(e){showError(e.message);return false}
    if(candidate.order!==state.order){
      horizons[state.order]=options.end; options.end=horizons[candidate.order];
      trail=[];previousSignature=''; state=candidate; setPoleView(views[state.order],false);
    } else state=candidate;
    for(const key of Object.keys(ranges)){ranges[key][0]=Math.min(ranges[key][0],state[key]);ranges[key][1]=Math.max(ranges[key][1],state[key]);}
    showError(''); syncControls(); requestRender(); return true;
  }
  function createParameters(){
    $('parameters').innerHTML=Object.entries(definitions).map(([key,d])=>`<div class="parameter" id="parameter-${key}"><div class="parameter-top"><label for="${key}-number" id="${key}-label">${d.name}${d.unit?` <small>(${d.unit})</small>`:''}</label><input id="${key}-number" aria-labelledby="${key}-label" type="number" step="any" value="${state[key]}"></div><input id="${key}-range" aria-labelledby="${key}-label" type="range" min="${ranges[key][0]}" max="${ranges[key][1]}" step="${d.step}" value="${state[key]}"><div id="${key}-ticks" class="range-labels" aria-hidden="true"></div></div>`).join('');
    for(const key of Object.keys(definitions)){
      $(key+'-range').addEventListener('input',e=>applyParameters({[key]:Number(e.target.value)}));
      $(key+'-number').addEventListener('input',e=>{if(Number.isFinite(e.target.valueAsNumber))applyParameters({[key]:e.target.valueAsNumber})});
      $(key+'-number').addEventListener('change',e=>{if(!applyParameters({[key]:e.target.valueAsNumber})) e.target.setAttribute('aria-invalid','true');else {e.target.removeAttribute('aria-invalid');e.target.value=state[key]}});
    }
  }
  function syncControls(){
    const first=state.order===1, eligible=first&&state.tau>0&&state.k!==0&&excitation.kind==='step'&&excitation.amplitude!==0;
    syncYView(eligible&&options.percent);
    $('order1').setAttribute('aria-pressed',String(first));$('order2').setAttribute('aria-pressed',String(!first));
    $('parameter-tau').hidden=!first; $('parameter-wn').hidden=first;$('parameter-xi').hidden=first;
    $('k-label').textContent=first&&state.tau>0&&excitation.kind==='step'&&excitation.amplitude===1?'Valor final y∞ = k':'Guany estàtic k';
    $('plant-amplitude-label').textContent=LTIDynamics.INPUTS[excitation.kind].parameter;
    $('plant-input-help').textContent=LTIDynamics.INPUTS[excitation.kind].name+' · '+{step:'x(t) = A·u(t)',impulse:'x(t) = A·δ(t) · A és l’àrea, no l’altura.',ramp:'x(t) = A·t·u(t)',parabola:'x(t) = A·t²·u(t)/2'}[excitation.kind];
    for(const key of Object.keys(definitions)){
      if(document.activeElement!==$(key+'-number'))$(key+'-number').value=state[key];
      const slider=$(key+'-range'); slider.min=ranges[key][0];slider.max=ranges[key][1];slider.value=state[key];
      $(key+'-ticks').innerHTML=[ranges[key][0],(ranges[key][0]+ranges[key][1])/2,ranges[key][1]].map(v=>`<span>${fmt(v,3)}</span>`).join('');
    }
    $('first-controls').hidden=!eligible; $('auto-wrap').hidden=first;
    $('end-wrap').hidden=!first&&options.auto; $('end').value=options.end;
    $('fixed-wrap').hidden=false; $('y-limits').hidden=!options.fixedY;
    for(const [id,key] of [['y-min','yMin'],['y-max','yMax']])if(document.activeElement!==$(id))$(id).value=options[key];
    $('time-mode').value=options.normalized?'normalized':'seconds';$('percent').checked=options.percent;
    $('auto').checked=options.auto; $('fixed-y').checked=options.fixedY;
    const choices=first?[['Estable · τ = 0,5 s',0.5],['Estable · τ = 2 s',2],['Inestable · τ = −1 s',-1]]:
      [['Sobreamortit · ξ = 2',2],['Crític · ξ = 1',1],['Subamortit · ξ = 0,3',0.3],['No amortit · ξ = 0',0],['Inestable · ξ = −0,2',-0.2],['Pols reals positius · ξ = −2',-2]];
    $('preset').innerHTML='<option value="">Personalitzat</option>'+choices.map(([label,value])=>`<option value="${value}">${label}</option>`).join('');
    $('pole-view').value=views[state.order];
    $('pole-path').innerHTML=first?'<option value="tau">Recorregut de τ</option><option value="none">Només pols actuals</option>':'<option value="xi">Recorregut de ξ · ωₙ fix</option><option value="wn">Recorregut de ωₙ · ξ fix</option><option value="none">Només pols actuals</option>';
    $('pole-path').value=pathModes[state.order];
  }
  function canonicalParts(){
    return state.order===1?{n:K,d:tau+S+op('+')+mn(1)}:
      {n:K+sup(wn,mn(2)),d:sup(S,mn(2))+op('+')+mn(2)+xi+wn+S+op('+')+sup(wn,mn(2))};
  }
  function numericDen(d){
    if(state.order===1) return mn(state.tau)+S+op('+')+mn(1);
    const a=d.denominator[1];
    return sup(S,mn(2))+(a===0?'':op(a<0?'−':'+')+mn(Math.abs(a))+S)+op('+')+mn(d.denominator[2]);
  }
  function updateFormula(d){
    const c=canonicalParts();
    $('canonical').innerHTML=math(G(false)+op('=')+frac(c.n,c.d));
    $('numeric').innerHTML=math(G(false)+op('=')+(state.k===0?mn(0):frac(mn(d.numerator),numericDen(d))));
    $('approx-card').hidden=!d.approximate; $('transfer-grid').classList.toggle('has-approx',d.approximate);
    $('approx').innerHTML=d.approximate?math(G(true)+op('=')+frac(mn(state.k),mn(-1/d.approxPole)+S+op('+')+mn(1))):'';
    $('configured').textContent=state.order===1?`k = ${fmt(state.k)}   ·   τ = ${fmt(state.tau)} s`:`k = ${fmt(state.k)}   ·   ωₙ = ${fmt(state.wn)} rad/s   ·   ξ = ${fmt(state.xi)}`;
    $('model-caption').textContent=state.order===1?'Sistema de primer ordre':d.dominance!==null?`Segon ordre · Dominància D = ${fmt(d.dominance)}`:'Sistema de segon ordre';
    const badge=$('regime');badge.textContent=d.regime;badge.className='badge '+d.kind;
    $('poles-summary').textContent=d.poles.length?d.poles.map((v,i)=>`p${i===0?'₁':'₂'} = ${formatPole(v)} s⁻¹`).join('   ·   '):'G(s) = 0 · Sense pols de transferència';
    $('dominance').textContent=d.dominance!==null?`D = ${fmt(d.dominance)}${d.approximate?' > 5':''}`:'';
    $('settling-summary').textContent=d.settling?`tₛ (2 %) = ${fmt(d.settling.time)} s`:'';
    $('zero-note').textContent=state.k===0?'Transferència nul·la':'Sense zeros finits';
    $('laplace-formula').innerHTML=math(fn('Y','s')+op('=')+G(false)+fn('X','s')+op('=')+frac(c.n,S+par(c.d)));
    const y=fn('y','t')+op('='), ut=fn('u','t');
    let responseFormula, explanation;
    if(state.k===0){responseFormula=mn(0);explanation='El guany nul dona una sortida identicament nul·la.';}
    else if(state.order===1){responseFormula=K+par(mn(1)+op('−')+exp(op('−')+frac(T,tau)))+ut;explanation='Aplicant la descomposició en fraccions simples i l’antitransformada de Laplace. Vàlid per a τ positiu o negatiu, amb τ ≠ 0.';}
    else if(Math.abs(state.xi)===1){responseFormula=K+par(mn(1)+op('−')+par(mn(1)+op('+')+xi+wn+T)+exp(op('−')+xi+wn+T))+ut;explanation='Pol doble: l’antitransformada conté una exponencial i un terme t multiplicat per l’exponencial.';}
    else if(Math.abs(state.xi)<1){
      const wd=sub(mi('ω'),mi('d')), root=`<msqrt>${row(mn(1)+op('−')+sup(xi,mn(2)))}</msqrt>`;
      responseFormula=K+par(mn(1)+op('−')+exp(op('−')+xi+wn+T)+par(mi('cos')+par(wd+T)+op('+')+frac(xi,root)+mi('sin')+par(wd+T)))+ut;
      explanation=`ωd = ωₙ√(1 − ξ²) = ${fmt(state.wn*Math.sqrt(1-state.xi**2))} rad/s. L’antitransformada combina un terme sinusoidal i una envolupant exponencial.`;
    }else{
      responseFormula=K+par(mn(1)+op('+')+frac(psub(2)+exp(psub(1)+T)+op('−')+psub(1)+exp(psub(2)+T),psub(1)+op('−')+psub(2)))+ut;
      explanation='Dos pols reals diferents: la descomposició en fraccions simples dona dos termes exponencials.';
    }
    $('time-formula').innerHTML=math(y+responseFormula);$('derivation-note').textContent=explanation;
    const kind=excitation.kind,A=mi('A');
    const inputTime=kind==='step'?A+ut:kind==='impulse'?A+fn('δ','t'):kind==='ramp'?A+T+ut:frac(A+sup(T,mn(2)),mn(2))+ut;
    const inputLaplace=kind==='impulse'?A:frac(A,kind==='step'?S:sup(S,mn(kind==='ramp'?2:3)));
    const trace=[['Entrada · '+LTIDynamics.INPUTS[kind].name,fn('x','t')+op('=')+inputTime],['Transformada',fn('X','s')+op('=')+inputLaplace],['Sortida en Laplace',fn('Y','s')+op('=')+G(false)+fn('X','s')],['Antitransformada',fn('y','t')+op('=')+sup(mi('ℒ'),mn(-1))+op('{')+fn('Y','s')+op('}')]];
    $('plant-trace').innerHTML=trace.map(([label,formula],i)=>(i?'<b aria-hidden="true">⟹</b>':'')+`<div><span>${label}</span>${math(formula)}</div>`).join('');
    $('laplace-formula').innerHTML=math(fn('Y','s')+op('=')+G(false)+fn('X','s')+op('=')+frac(c.n,c.d)+inputLaplace);
    if(kind==='step')$('time-formula').innerHTML=math(y+A+par(responseFormula));
    else {
      let expression=sup(mi('ℒ'),mn(-1))+op('{')+frac(c.n,c.d)+inputLaplace+op('}');
      if(state.order===1)expression=kind==='impulse'?frac(A+K,tau)+exp(op('−')+frac(T,tau))+ut:kind==='ramp'?A+K+par(T+op('−')+tau+par(mn(1)+op('−')+exp(op('−')+frac(T,tau))))+ut:A+K+par(frac(sup(T,mn(2)),mn(2))+op('−')+tau+T+op('+')+sup(tau,mn(2))+par(mn(1)+op('−')+exp(op('−')+frac(T,tau))))+ut;
      $('time-formula').innerHTML=math(y+expression);
      $('derivation-note').textContent='Es multiplica la transformada de l’entrada pel model G(s) i s’aplica l’antitransformada. '+(kind==='impulse'?'L’impuls té una àrea A i no una altura finita.':'La sortida no té, en general, un valor final finit.');
    }
    $('plant-response-title').textContent={step:'Resposta a l’esglaó',impulse:'Resposta a l’impuls',ramp:'Resposta a la rampa',parabola:'Resposta a la paràbola'}[kind];
    if(kind!=='step'||excitation.amplitude===0)$('settling-summary').textContent='';
  }
  function formatPole(v){return `${fmt(v.re)}${v.im===0?'':`${v.im<0?' − ':' + '}${fmt(Math.abs(v.im))}j`}`;}
  function updateInformation(d){
    let blocks=[];
    if(state.k===0) blocks=['<strong>Sortida nul·la.</strong> G(s) = 0 no té pols observables de transferència. El percentatge del valor final no està definit perquè seria 0/0.'];
    else if(state.order===1&&d.stable) blocks=[`<strong>Convergència al valor final k = ${fmt(state.k)}.</strong> Un τ més petit dona una resposta més ràpida; un τ més gran, més lenta.`,`El pol és <strong>p = −1/τ = ${fmt(d.poles[0].re)} s⁻¹</strong>. A τ, 2τ i 3τ s’assoleix el 63,2 %, el 86,5 % i el 95,0 % del valor final.`];
    else if(state.order===1) blocks=[`<strong>Pol positiu: p = ${fmt(d.poles[0].re)} s⁻¹.</strong> La resposta creix en magnitud i no té valor final finit.`,`Quan τ s’acosta a zero, p = −1/τ s’allunya indefinidament. La vista completa cobreix el límit numèric admès |τ| ≥ 0,0001 s.`];
    else if(state.xi===0) blocks=['<strong>Oscil·lacions persistents.</strong> Els dos pols són imaginaris purs i l’esglaó és acotat.','<strong>No és estable BIBO:</strong> una entrada sinusoidal ressonant pot produir una sortida no acotada.'];
    else if(!d.stable) blocks=[`<strong>Pols amb part real positiva.</strong> ${d.poles.some(v=>v.im!==0)?'Les oscil·lacions tenen una amplitud creixent.':'La resposta conté exponencials creixents.'}`,'El sistema és inestable: una entrada acotada pot generar una sortida no acotada.'];
    else if(state.xi<1) blocks=['<strong>Dos pols complexos conjugats amb part real negativa.</strong> La resposta oscil·la amb amplitud decreixent.','La part real dels pols governa el decaïment; la part imaginària determina la freqüència d’oscil·lació amortida.'];
    else if(state.xi===1) blocks=['<strong>Pol real doble negatiu.</strong> La resposta convergeix a k sense oscil·lacions.','És el límit entre els règims subamortit i sobreamortit. La resposta inclou un terme t·e^(−ωₙt).'];
    else blocks=[`<strong>Dos pols reals negatius.</strong> p₁ és el pol lent, més proper a l’origen. D = |p₂|/|p₁| = <strong>${fmt(d.dominance)}</strong>.`,d.approximate?`<strong>D &gt; 5: es mostra l’aproximació pel pol dominant.</strong> Conserva el guany k i omet el transitori ràpid. τ₁ = ${fmt(-1/d.approxPole)} s.`:'D ≤ 5: no es mostra l’aproximació de primer ordre. Tots dos pols contribueixen al transitori.'];
    if(d.settling){const b=d.settling.band;blocks.push(`<strong>Temps d’establiment (2 %): tₛ = ${fmt(d.settling.time)} s.</strong> A partir d’aquest instant, la resposta es manté dins ${state.order===1?'la franja del 98 al 100 % de k':'la banda de k ± 2 % de |k|'}: [${fmt(b[0])}, ${fmt(b[1])}].`);}
    $('interpretation').innerHTML='<div class="interpretation-grid">'+blocks.map(b=>`<p>${b}</p>`).join('')+'</div>';
    let headers, rows;
    if(state.order===1&&d.stable&&state.k!==0&&excitation.kind==='step'&&excitation.amplitude!==0){
      headers=['Temps','t (s)','y(t)','% valor final'];rows=[1,2,3,4,5].map(n=>{const t=n*state.tau,y=excitation.amplitude*LTI.response(state,t,d);return [`${n===1?'':n}τ`,fmt(t),fmt(y,5),`${fmt(100*y/(state.k*excitation.amplitude),4)} %`]});
    }else{
      headers=['Pol','Re(p) (s⁻¹)','Im(p) (s⁻¹)','−1/Re(p) (s)'];rows=d.poles.map((v,i)=>[`p${i===0?'₁':'₂'}`,fmt(v.re,5),fmt(v.im,5),v.re<0?fmt(-1/v.re,5):'—']);
    }
    $('data-table').querySelector('thead').innerHTML='<tr>'+headers.map(s=>`<th scope="col">${esc(s)}</th>`).join('')+'</tr>';
    $('data-table').querySelector('tbody').innerHTML=rows.length?rows.map(r=>'<tr>'+r.map(s=>`<td>${esc(s)}</td>`).join('')+'</tr>').join(''):`<tr><td colspan="4">Transferència nul·la: sense pols observables.</td></tr>`;
    if(excitation.kind==='step'){
      $('interpretation').innerHTML=$('interpretation').innerHTML.replace(/valor final k = [^<]+\./,`valor final A·k = ${fmt(excitation.amplitude*state.k)}.`).replace(/convergeix a k/g,'convergeix a A·k').replace(/guany k i/g,'guany k i');
      if(d.settling){const b=d.settling.band.map(v=>v*excitation.amplitude).sort((a,b)=>a-b);const nodes=$('interpretation').querySelectorAll('p');nodes[nodes.length-1].innerHTML=excitation.amplitude===0?'Entrada nul·la: la resposta és zero; no es defineixen percentatges del valor final.':`<strong>Temps d’establiment (2 %): tₛ = ${fmt(d.settling.time)} s.</strong> Banda respecte del valor final A·k = ${fmt(excitation.amplitude*state.k)}: [${fmt(b[0])}, ${fmt(b[1])}].`;}
    }else{
      $('interpretation').innerHTML=`<div class="interpretation-grid"><p><strong>${esc(LTIDynamics.INPUTS[excitation.kind].name)}.</strong> ${excitation.kind==='impulse'?'L’entrada ideal es representa pel seu pes A. En un sistema estable, la resposta impulsional tendeix a zero.':'Una entrada creixent pot produir una sortida creixent encara que el sistema sigui estable.'}</p><p><strong>${esc(d.regime)}.</strong> L’estabilitat es determina pels pols; els percentatges i la banda relativa d’establiment de l’esglaó no s’apliquen a aquesta entrada.</p></div>`;
    }
    if(d.oscillation){
      const o=d.oscillation,peak=excitation.kind==='step'?LTI.stepPeak(state,excitation.amplitude,d):null;
      $('interpretation').querySelector('.interpretation-grid').insertAdjacentHTML('beforeend',`<p><strong>Freqüència angular amortida: ωd = ωₙ√(1 − ξ²) = ${fmt(o.omegaD)} rad/s.</strong> És el mòdul de la part imaginària dels pols. El període és Td = 2π/ωd = ${fmt(o.period)} s.</p>`+(peak?`<p><strong>Sobrepic Mₚ = ${fmt(peak.percent)} %.</strong> Mₚ = 100·exp(−πξ/√(1 − ξ²)). Es mesura respecte de |A·k|. El primer extrem és a tₚ = π/ωd = ${fmt(peak.time)} s, amb y(tₚ) = ${fmt(peak.value,5)}; prem el sobrepic del gràfic per consultar aquest punt.</p>`:''));
    }
  }
  function colors(){const c=getComputedStyle(document.body);return Object.fromEntries(['text','muted','grid','accent','orange','blue','trail','surface'].map(k=>[k,c.getPropertyValue('--'+k).trim()]));}
  function chartFrame(host,id,xRange,yRange,xLabel,yLabel,title,xTicks,yTicks){
    const c=colors(),width=Math.max(270,host.clientWidth),height=Math.max(160,host.clientHeight);
    const m={left:64,right:18,top:18,bottom:51},w=width-m.left-m.right,h=height-m.top-m.bottom;
    const X=v=>m.left+(v-xRange[0])/(xRange[1]-xRange[0])*w,Y=v=>m.top+h-(v-yRange[0])/(yRange[1]-yRange[0])*h;
    const line=(x1,y1,x2,y2,stroke=c.grid,extra='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" ${extra}/>`;
    const text=(x,y,label,extra='')=>`<text x="${x}" y="${y}" fill="${c.muted}" font-size="12" ${extra}>${esc(label)}</text>`;
    let content=`<title id="${id}-title">${esc(title)}</title><desc>Gràfic interactiu amb eixos etiquetats. Les dades numèriques estan disponibles a la taula inferior.</desc><defs><clipPath id="${id}-clip"><rect x="${m.left}" y="${m.top}" width="${w}" height="${h}"/></clipPath></defs>`;
    for(const t of xTicks) {const at=typeof t==='object'?t.at:t,label=typeof t==='object'?t.label:fmt(t,3);content+=line(X(at),m.top,X(at),m.top+h);content+=text(X(at),m.top+h+21,label,'text-anchor="middle"');}
    for(const t of yTicks){const at=typeof t==='object'?t.at:t,label=typeof t==='object'?t.label:fmt(t,3);content+=line(m.left,Y(at),m.left+w,Y(at));content+=text(m.left-10,Y(at)+4,label,'text-anchor="end"');}
    content+=line(m.left,m.top,m.left,m.top+h,c.muted)+line(m.left,m.top+h,m.left+w,m.top+h,c.muted);
    content+=text(m.left+w/2,height-8,xLabel,'text-anchor="middle" font-size="13"');
    content+=text(15,m.top+h/2,yLabel,`text-anchor="middle" font-size="13" transform="rotate(-90 15 ${m.top+h/2})"`);
    const path=(xs,ys,stroke,extra='')=>`<path d="${xs.map((v,i)=>(i?'L':'M')+X(v).toFixed(2)+','+Y(ys[i]).toFixed(2)).join(' ')}" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
    return {c,width,height,m,w,h,X,Y,line,text,path,content,finish(body){host.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="${id}-title" data-x-min="${xRange[0]}" data-x-max="${xRange[1]}" data-y-min="${yRange[0]}" data-y-max="${yRange[1]}" viewBox="0 0 ${width} ${height}" style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;background:${c.surface}">${content}${body}</svg>`;}};
  }
  function drawTime(s){
    const p={...state,k:state.k*excitation.amplitude},d={...s.model,settling:excitation.kind==='step'&&excitation.amplitude!==0&&s.model.settling?{...s.model.settling,band:s.model.settling.band.map(v=>v*excitation.amplitude).sort((a,b)=>a-b)}:null}, notes=[...s.notes];let yr;
    const input=s.t.map(t=>LTIDynamics.inputValue(excitation.kind,excitation.amplitude,s.normalized?t*state.tau:t)).map(v=>s.percent?100*v/p.k:v);
    if(options.fixedY&&options.yMin<options.yMax)yr=[options.yMin,options.yMax];
    else if(s.percent){const low=Math.min(0,...input),high=Math.max(100,...input);yr=[Math.min(-3,low-.03*(high-low)),Math.max(105,high+.05*(high-low))];}
    else{const values=[0,...s.exact,...s.approx,...input];if(d.stable&&excitation.kind==='step')values.push(p.k);const low=Math.min(...values),high=Math.max(...values),margin=Math.max((high-low)*0.08,0.05*Math.max(1,Math.abs(p.k)));yr=[low-margin,high+margin];}
    if(s.exact.some(y=>y<yr[0]||y>yr[1]))notes.push('Part de la resposta queda fora dels límits verticals fixats. Ajusta’ls o desactiva la fixació.');
    if(input.some(y=>y<yr[0]||y>yr[1]))notes.push('Part de l’entrada queda fora dels límits verticals fixats. Ajusta’ls o desactiva la fixació.');
    if(s.percent)notes.push('Entrada i sortida comparteixen l’escala: 100 % correspon al valor final de sortida A·k.');
    let xt=LTI.niceTicks(0,s.end,4).map(at=>({at,label:fmt(at,3)}));
    const first=p.order===1&&d.stable&&p.k!==0&&excitation.kind==='step';
    const marks=first?LTI.tauMarks(s.end,p.tau,s.normalized,Math.max(180,$('time-chart').clientWidth-82)):null;
    if(marks){const spacing=64*s.end/Math.max(180,$('time-chart').clientWidth-82);for(const mark of marks.labels){xt=xt.filter(v=>Math.abs(v.at-mark.at)>=spacing);xt.push({at:mark.at,label:s.normalized?String(mark.n):(mark.n===1?'τ':mark.n+'τ')});}xt.sort((a,b)=>a.at-b.at);}
    const yt=s.percent?LTI.niceTicks(...yr,5).map(at=>({at,label:fmt(at,3)+' %'})):LTI.niceTicks(...yr,5);
    const f=chartFrame($('time-chart'),'time',[0,s.end],yr,s.normalized?'Temps normalitzat t/τ':'Temps t (s)',s.percent?'Senyals (% de A·k)':'Entrada x(t) i sortida y(t)','Entrada i resposta temporal del sistema',xt,yt);
    const peak=excitation.kind==='step'?LTI.stepPeak(state,excitation.amplitude,d):null;
    $('plant-oscillation-metrics').hidden=!d.oscillation;
    $('plant-frequency').textContent=d.oscillation?`ωd = ${fmt(d.oscillation.omegaD)} rad/s`:'';
    $('plant-frequency').title=d.oscillation?`Freqüència angular amortida: ωd = ωₙ√(1 − ξ²) = |Im(p)|. Període Td = ${fmt(d.oscillation.period)} s.`:'';
    const peakButton=$('plant-peak');peakButton.hidden=!peak;
    if(peak){
      peakButton.textContent=`Sobrepic Mₚ = ${fmt(peak.percent)} %`;
      peakButton.disabled=peak.time>s.t.at(-1);
      peakButton.title=`Mₚ = 100·exp(−πξ/√(1 − ξ²)). Primer extrem: tₚ = ${fmt(peak.time)} s; y(tₚ) = ${fmt(peak.value,5)}; valor final A·k = ${fmt(peak.final)}. `+(peakButton.disabled?'El pic queda fora de la finestra; augmenta el temps final.':'Prem per situar el cursor al pic.');
    }
    let body=`<g clip-path="url(#time-clip)">`;
    if(d.settling){
      let band=[...d.settling.band];
      if(s.percent)band=band.map(v=>100*v/p.k).sort((a,b)=>a-b);
      const top=f.Y(band[1]),bottom=f.Y(band[0]);
      body+=`<rect class="settling-band" x="${f.m.left}" y="${top}" width="${f.w}" height="${Math.max(0,bottom-top)}" fill="${f.c.accent}" fill-opacity=".12"><title>${p.order===1?'Franja del 98 al 100 % de A·k':'Banda del ±2 % del valor final'}</title></rect>`;
      const threshold=p.order===1?(s.percent?98:.98*p.k):band[0];
      body+=f.line(f.m.left,f.Y(threshold),f.m.left+f.w,f.Y(threshold),f.c.accent,'stroke-dasharray="5 4" opacity=".7"');
      if(p.order===2)body+=f.line(f.m.left,f.Y(band[1]),f.m.left+f.w,f.Y(band[1]),f.c.accent,'stroke-dasharray="5 4" opacity=".7"');
      const at=s.normalized?d.settling.time/p.tau:d.settling.time;
      if(at<=s.end){
        const x=f.X(at),right=x>f.m.left+f.w*.6;
        body+=f.line(x,f.m.top,x,f.m.top+f.h,f.c.accent,'class="settling-time" stroke-dasharray="5 4" opacity=".7"');
        body+=f.text(x+(right?-6:6),f.m.top+13,`tₛ = ${fmt(d.settling.time)} s`,`text-anchor="${right?'end':'start'}" font-weight="600"`);
      }else notes.push(`tₛ (2 %) = ${fmt(d.settling.time)} s queda fora de la finestra fixa; augmenta el temps final per veure’l.`);
    }
    if(d.stable&&p.k!==0&&excitation.kind==='step'){const final=s.percent?100:p.k;body+=f.line(f.m.left,f.Y(final),f.m.left+f.w,f.Y(final),f.c.trail,'stroke-dasharray="3 4"');}
    if(marks)for(const v of marks.lines)body+=f.line(f.X(v),f.m.top,f.X(v),f.m.top+f.h,f.c.trail,'stroke-dasharray="3 4"');
    if(excitation.kind==='impulse'){
      const x=f.X(0)+4,start=f.Y(0),direction=excitation.amplitude<0?1:-1,tip=Math.max(f.m.top+24,Math.min(f.m.top+f.h-24,start+direction*f.h*.4));
      if(excitation.amplitude!==0)body+=f.line(x,start,x,tip,f.c.blue,'stroke-width="2"')+`<path class="input-impulse" d="M${x-4} ${tip-direction*7}L${x} ${tip}L${x+4} ${tip-direction*7}" fill="none" stroke="${f.c.blue}" stroke-width="2"/>`;
      body+=f.text(x+9,tip,`A = ${fmt(excitation.amplitude)} (àrea)`);notes.push('Impuls ideal: la fletxa en t = 0 indica l’àrea A; la seva altura és simbòlica.');
    }else{
      if(excitation.kind==='step')body+=f.line(f.X(0),f.Y(0),f.X(0),f.Y(input[0]),f.c.blue,'stroke-dasharray="7 5"');
      body+=f.path(s.t,input,f.c.blue,'class="input-curve" stroke-dasharray="7 5"');
    }
    body+=f.path(s.t,s.exact,f.c.accent,'class="response-curve"');
    if(d.approximate)body+=f.path(s.t,s.approx,f.c.orange,'stroke-dasharray="8 6"');
    if(marks&&marks.lines.length){for(let n=1;n<=3;n++){
      const physical=n*p.tau,at=s.normalized?n:physical;if(at>s.end)continue;
      const raw=LTI.response(p,physical,d),y=s.percent?100*raw/p.k:raw,percentage=100*raw/p.k;
      const title=`${n===1?'':n}τ: t = ${fmt(physical)} s · y(t) = ${fmt(raw,5)} · ${fmt(percentage)} % del valor final`;
      body+=`<g class="svg-point" tabindex="0" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><circle cx="${f.X(at)}" cy="${f.Y(y)}" r="4.7" fill="${f.c.surface}" stroke="${f.c.blue}" stroke-width="2"/></g>`;
      if(marks.labels.some(v=>v.n===n)) body+=f.text(f.X(at),f.Y(y)-12,fmt(percentage,3)+' %','text-anchor="middle"');
    }}
    if(peak&&peak.time<=s.t.at(-1)){
      const x=f.X(peak.time),y=f.Y(peak.value);
      body+=f.line(x,f.Y(peak.final),x,y,f.c.orange,'class="overshoot-height" stroke-width="2" stroke-dasharray="3 3"');
      body+=`<circle class="peak-marker" cx="${x}" cy="${y}" r="5" fill="${f.c.surface}" stroke="${f.c.orange}" stroke-width="2"><title>Primer extrem: tₚ = ${fmt(peak.time)} s · y(tₚ) = ${fmt(peak.value,5)} · Sobrepic = ${fmt(peak.percent)} %</title></circle>`;
    }
    body+='<g id="plant-response-cursor"></g></g>';f.finish(body);
    timeFrame={frame:f,series:s,yRange:[...yr]};updateTimeCursor();
    if(document.activeElement!==$('chart-end'))$('chart-end').value=Number(s.physicalEnd.toPrecision(8));
    $('chart-end').title=options.auto?'Horitzó automàtic; editar-lo activa la finestra fixa.':'Temps final en segons; els botons −/+ redueixen o amplien la finestra temporal.';
    $('time-y-auto').setAttribute('aria-pressed',String(!options.fixedY));
    $('time-y-unit').textContent=s.percent?'Unitats: % del valor final A·k':'Unitats: valor dels senyals';
    for(const button of document.querySelectorAll('[data-time-axis]')){
      const action=button.dataset.timeAxis;
      button.disabled=action==='x-in'?s.physicalEnd<=.001:action==='x-out'?s.physicalEnd>=100000:!Number.isFinite(yr[1]-yr[0])||yr[1]-yr[0]<1e-12&&action==='y-in';
    }
    if(peak&&peak.time>s.t.at(-1))notes.push(`El primer pic (tₚ = ${fmt(peak.time)} s) queda fora de la finestra temporal.`);
    $('time-legend').innerHTML='<span class="legend-item"><span class="swatch reference"></span>Entrada x(t)</span><span class="legend-item"><span class="swatch"></span>Resposta y(t)</span>'+(d.approximate?'<span class="legend-item"><span class="swatch approx"></span>Aproximació de 1r ordre</span>':'')+(d.settling?`<span class="legend-item"><span class="swatch band"></span>${p.order===1?'98–100 % de A·k':'Banda del ±2 %'}</span>`:'');
    $('time-subtitle').textContent=`${options.auto&&p.order===2?'Horitzó automàtic':'Finestra física fixa'}: 0–${fmt(s.physicalEnd)} s${first?` · Valor final A·k = ${fmt(p.k)}`:''}`;
    return notes;
  }
  function updateTimeCursor(){
    if(!timeFrame)return;
    const {frame:f,series:s}=timeFrame,group=$('plant-response-cursor');if(!group)return;
    const end=s.t.at(-1)*(s.normalized?state.tau:1),t=Math.max(0,Math.min(cursorTime,end));
    const raw=excitation.kind==='step'?excitation.amplitude*LTI.response(state,t,s.model):LTIDynamics.simulate(LTIDynamics.base(state),[t],excitation.kind,excitation.amplitude).y[0];
    const input=LTIDynamics.inputValue(excitation.kind,excitation.amplitude,t),scale=s.percent?100/(state.k*excitation.amplitude):1;
    const at=s.normalized?t/state.tau:t,x=f.X(at),y=f.Y(raw*scale),right=x>f.m.left+f.w*.6;
    let body=f.line(x,f.m.top,x,f.m.top+f.h,f.c.muted,'stroke-dasharray="4 4" opacity=".8"');
    if(Number.isFinite(y)){
      body+=`<circle cx="${x}" cy="${y}" r="4.5" fill="${f.c.surface}" stroke="${f.c.accent}" stroke-width="2"/>`;
      const labelY=Math.max(f.m.top+14,Math.min(f.m.top+f.h-6,y-11));
      body+=f.text(x+(right?-9:9),labelY,`y = ${fmt(raw,5)}`,`text-anchor="${right?'end':'start'}" font-weight="600" stroke="${f.c.surface}" stroke-width="3" paint-order="stroke"`);
    }
    if(excitation.kind!=='impulse')body+=`<circle cx="${x}" cy="${f.Y(input*scale)}" r="3.5" fill="${f.c.surface}" stroke="${f.c.blue}" stroke-width="2"/>`;
    group.innerHTML=body;
    const readout=$('plant-cursor-readout');
    readout.textContent=`t = ${fmt(t,5)} s${s.normalized?` · t/τ = ${fmt(at)}`:''} · ${excitation.kind==='impulse'?`Impuls: àrea A = ${fmt(excitation.amplitude)}`:`x(t) = ${fmt(input,5)}`} · y(t) = ${fmt(raw,5)}${s.percent?` (${fmt(raw*scale)} %)` : ''}`;
    readout.dataset.time=t;readout.dataset.output=raw;readout.dataset.input=excitation.kind==='impulse'?'':input;
  }
  const timeHost=$('time-chart');
  timeHost.tabIndex=0;timeHost.setAttribute('role','group');
  timeHost.setAttribute('aria-label','Cursor de la resposta: mou el punter o toca el gràfic. Amb el teclat: fletxes esquerra i dreta, Inici i Fi.');
  timeHost.title='Mou el punter o toca per consultar valors. Teclat: ← → · Inici · Fi.';
  const cursorPoint=e=>{
    if(!timeFrame)return;
    const {frame:f,series:s}=timeFrame,r=timeHost.getBoundingClientRect();
    const display=Math.max(0,Math.min(s.end,((e.clientX-r.left)*f.width/r.width-f.m.left)/f.w*s.end));
    cursorTime=display*(s.normalized?state.tau:1);updateTimeCursor();
  };
  timeHost.addEventListener('pointermove',cursorPoint);
  timeHost.addEventListener('pointerdown',e=>{if(e.button!==0)return;timeHost.setPointerCapture(e.pointerId);timeHost.focus({preventScroll:true});cursorPoint(e)});
  timeHost.addEventListener('keydown',e=>{
    if(!timeFrame||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const s=timeFrame.series,end=s.t.at(-1)*(s.normalized?state.tau:1);
    cursorTime=e.key==='Home'?0:e.key==='End'?end:Math.max(0,Math.min(end,cursorTime+(e.key==='ArrowRight'?1:-1)*s.physicalEnd/(e.shiftKey?500:100)));updateTimeCursor();
  });
  $('plant-peak').addEventListener('click',()=>{const peak=LTI.stepPeak(state,excitation.amplitude,lastModel);if(!peak)return;cursorTime=peak.time;updateTimeCursor();timeHost.focus({preventScroll:true})});
  function drawPoles(d){
    const lim=poleLimits,host=$('pole-chart');
    const f=chartFrame(host,'poles',lim.x,lim.y,'Part real Re(s) (s⁻¹)','Part imaginària Im(s) (s⁻¹)','Pla de pols i zeros',LTI.niceTicks(...lim.x,4),LTI.niceTicks(...lim.y,4));
    let body='<g clip-path="url(#poles-clip)">';
    if(lim.x[0]<=0&&lim.x[1]>=0)body+=f.line(f.X(0),f.m.top,f.X(0),f.m.top+f.h,f.c.trail,'stroke-dasharray="3 4"');
    if(lim.y[0]<=0&&lim.y[1]>=0)body+=f.line(f.m.left,f.Y(0),f.m.left+f.w,f.Y(0),f.c.trail,'stroke-dasharray="3 4"');
    const tr=LTI.trajectories(state,ranges);
    const mode=pathModes[state.order],branches=mode==='none'?[]:mode==='wn'?tr.radial:tr.locus;
    body+='<g class="pole-locus" opacity=".38">';
    for(const branch of branches)if(branch.length)body+=f.path(branch.map(v=>v.re),branch.map(v=>v.im),f.c.blue,'class="pole-locus-branch" style="stroke-width:1.6"');
    body+='</g>';
    if($('trail').checked){
      const visible=[];
      for(const v of trail){const x=f.X(v.re),y=f.Y(v.im);if(x<f.m.left||x>f.m.left+f.w||y<f.m.top||y>f.m.top+f.h||visible.some(q=>Math.hypot(x-q[0],y-q[1])<4))continue;visible.push([x,y]);}
      body+='<g class="pole-recent-trail" opacity=".3">'+visible.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.8" fill="${f.c.blue}"/>`).join('')+'</g>';
    }
    $('pole-path-key').hidden=mode==='none';
    $('trail').disabled=mode==='none';
    $('clear-trail').disabled=!$('trail').checked||trail.length===0;
    d.poles.forEach((v,i)=>{const x=f.X(v.re),y=f.Y(v.im),title=`p${i+1} = ${formatPole(v)} s⁻¹`;body+=`<g class="svg-point" tabindex="0" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><path d="M${x-5.5},${y-5.5} L${x+5.5},${y+5.5} M${x-5.5},${y+5.5} L${x+5.5},${y-5.5}" fill="none" stroke="${f.c.blue}" stroke-width="3"/></g>`;});
    if(d.approximate)body+=`<circle cx="${f.X(d.approxPole)}" cy="${f.Y(0)}" r="10" stroke="${f.c.orange}" stroke-width="2" fill="none"><title>Pol dominant p₁</title></circle>`;
    body+='</g>';f.finish(body);
    const outside=d.poles.some(v=>v.re<lim.x[0]||v.re>lim.x[1]||v.im<lim.y[0]||v.im>lim.y[1]);
    const full=LTI.envelope(state.order,ranges),partial=full.x[0]<lim.x[0]||full.x[1]>lim.x[1]||full.y[0]<lim.y[0]||full.y[1]>lim.y[1];
    let note=mode==='none'?'Només es mostren els pols actuals.':state.order===1?'p = −1/τ no és acotat quan τ → 0. Les branques de τ positiu i negatiu es representen separades.':mode==='wn'?`Recorregut blau: varia ωₙ mantenint ξ = ${fmt(state.xi)} fix.`:`Recorregut blau: varia ξ mantenint ωₙ = ${fmt(state.wn)} rad/s fix.`;
    if(d.approximate)note+=' Cercle taronja: pol dominant.';
    if($('trail').checked)note+=' Rastre recent limitat; es reinicia quan canvia la família del recorregut.';
    if(outside)note='Hi ha pols fora de la finestra. Prem «Enquadrar» per veure tot el rang. '+note;
    else if(views[state.order]==='full'&&partial)note='Els rangs s’han ampliat. Prem «Enquadrar» per incloure’ls. '+note;
    return note;
  }
  function setPoleView(view,render=true){
    views[state.order]=view;
    if(view==='full')poleLimits=LTI.envelope(state.order,ranges);
    if(view==='detail')poleLimits={x:[-5,5],y:state.order===1?[-1,1]:[-5,5]};
    $('pole-view').value=view;if(render)requestRender();
  }
  function requestRender(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;render()});}
  function render(){
    if($('plant-panel').hidden)return;
    let s;
    if(excitation.kind==='step'){
      s=LTI.series(state,{...options,percent:options.percent&&excitation.amplitude!==0,normalized:options.normalized&&excitation.amplitude!==0});
      if(!s.percent)s.exact=s.exact.map(v=>v*excitation.amplitude);s.approx=s.approx.map(v=>v*excitation.amplitude);
    }else{
      const d=LTI.model(state),h=LTI.horizon(state,d,options),r=LTIDynamics.openSeries(state,{end:h.end,input:excitation.kind,amplitude:excitation.amplitude});
      const approx=d.approximate?LTIDynamics.simulate({num:[state.k],den:[-1/d.approxPole,1]},r.t,excitation.kind,excitation.amplitude).y:[];
      s={model:d,t:r.t,exact:r.y,approx,end:h.end,physicalEnd:h.end,normalized:false,percent:false,notes:r.truncated?['La corba es trunca abans del desbordament; l’eix temporal es conserva.']:[]};
    }
    const d=s.model; lastSeries=s;lastModel=d;
    const mode=pathModes[state.order],context=JSON.stringify([state.order,mode,state.order===1?Math.sign(state.tau):mode==='wn'?state.xi:state.wn,state.k===0]);
    if(context!==trailContext){trail=[];previousSignature='';trailContext=context;}
    const signature=JSON.stringify(d.poles);
    if($('trail').checked&&signature!==previousSignature){trail.push(...d.poles);trail=trail.slice(-64);}
    previousSignature=signature;
    updateFormula(d);updateInformation(d);const notes=drawTime(s);notes.push(drawPoles(d));
    $('chart-notes').textContent=notes.join(' ');
  }
  function theme(dark){document.body.classList.toggle('dark',dark);$('theme').setAttribute('aria-label',dark?'Activar tema clar':'Activar tema fosc');$('theme').title=dark?'Activar tema clar':'Activar tema fosc';try{localStorage.setItem('lti-theme',dark?'dark':'light')}catch{}requestRender();}
  function exportSVG(id,name){
    const svg=$(id).querySelector('svg');if(!svg)return;
    const blob=new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n'+svg.outerHTML],{type:'image/svg+xml;charset=utf-8'}),url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function zoomPoles(factor,centerX,centerY){
    const current=poleLimits;
    const x=centerX??(current.x[0]+current.x[1])/2,y=centerY??(current.y[0]+current.y[1])/2;
    if((current.x[1]-current.x[0])*factor<1e-6||(current.x[1]-current.x[0])*factor>1e10)return;
    poleLimits={x:current.x.map(v=>x+(v-x)*factor),y:current.y.map(v=>y+(v-y)*factor)};
    views[state.order]='manual';$('pole-view').value='manual';requestRender();
  }
  const host=$('pole-chart');let drag=null;
  host.tabIndex=0;
  host.addEventListener('wheel',e=>{
    const r=host.getBoundingClientRect(),rx=Math.max(0,Math.min(1,(e.clientX-r.left-64)/(r.width-82))),ry=Math.max(0,Math.min(1,1-(e.clientY-r.top-18)/(r.height-69)));
    e.preventDefault();zoomPoles(Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.002),poleLimits.x[0]+rx*(poleLimits.x[1]-poleLimits.x[0]),poleLimits.y[0]+ry*(poleLimits.y[1]-poleLimits.y[0]));
  },{passive:false});
  host.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,limits:structuredClone(poleLimits)};host.setPointerCapture(e.pointerId)});
  host.addEventListener('pointermove',e=>{if(!drag)return;const dx=(e.clientX-drag.x)/(host.clientWidth-82)*(drag.limits.x[1]-drag.limits.x[0]),dy=(e.clientY-drag.y)/(host.clientHeight-69)*(drag.limits.y[1]-drag.limits.y[0]);poleLimits={x:drag.limits.x.map(v=>v-dx),y:drag.limits.y.map(v=>v+dy)};views[state.order]='manual';$('pole-view').value='manual';requestRender()});
  host.addEventListener('pointerup',()=>{drag=null});host.addEventListener('pointercancel',()=>{drag=null});
  host.addEventListener('keydown',e=>{if(e.key==='+'||e.key==='='){e.preventDefault();zoomPoles(.8)}if(e.key==='-'){e.preventDefault();zoomPoles(1.25)}if(e.key==='Home'){e.preventDefault();setPoleView('full')}});
  $('order1').addEventListener('click',()=>applyParameters({order:1}));$('order2').addEventListener('click',()=>applyParameters({order:2}));
  $('preset').addEventListener('change',e=>{if(e.target.value!=='')applyParameters({[state.order===1?'tau':'xi']:Number(e.target.value)})});
  $('plant-input').addEventListener('change',e=>{excitation.kind=e.target.value;syncControls();requestRender()});
  $('plant-amplitude').addEventListener('input',e=>{if(!e.target.checkValidity()||!Number.isFinite(e.target.valueAsNumber)){showError('Introdueix una amplitud entre −10000 i 10000.');return}excitation.amplitude=e.target.valueAsNumber;showError('');syncControls();requestRender()});
  $('time-mode').addEventListener('change',e=>{options.normalized=e.target.value==='normalized';syncControls();requestRender()});
  $('percent').addEventListener('change',e=>{options.percent=e.target.checked;syncControls();requestRender()});
  $('auto').addEventListener('change',e=>{options.auto=e.target.checked;syncControls();requestRender()});
  const updateEnd=e=>{if(!e.target.checkValidity()||!Number.isFinite(e.target.valueAsNumber)){showError('Introdueix un temps final positiu, fins a 100000 s.');return}options.end=e.target.valueAsNumber;horizons[state.order]=options.end;showError('');syncControls();requestRender()};
  $('end').addEventListener('input',updateEnd);
  $('end').addEventListener('change',updateEnd);
  $('fixed-y').addEventListener('change',e=>{options.fixedY=e.target.checked;syncControls();requestRender()});
  for(const [id,key] of [['y-min','yMin'],['y-max','yMax']]){
    const updateLimit=e=>{const value=e.target.valueAsNumber;const low=key==='yMin'?value:options.yMin,high=key==='yMax'?value:options.yMax;if(!Number.isFinite(value)||low>=high){showError('El mínim ha de ser menor que el màxim.');return}options[key]=value;options.fixedY=true;showError('');syncControls();requestRender()};
    $(id).addEventListener('input',updateLimit);$(id).addEventListener('change',updateLimit);
  }
  function setChartEnd(value){
    if(!Number.isFinite(value)||value<.001||value>100000){showError('El temps final ha d’estar entre 0,001 i 100000 s.');return;}
    options.auto=false;options.end=value;horizons[state.order]=value;showError('');syncControls();requestRender();
  }
  for(const name of ['input','change'])$('chart-end').addEventListener(name,e=>setChartEnd(e.target.valueAsNumber));
  document.querySelectorAll('[data-time-axis]').forEach(button=>button.addEventListener('click',()=>{
    if(!timeFrame)return;const action=button.dataset.timeAxis;
    if(action.startsWith('x-')){setChartEnd(Math.max(.001,Math.min(100000,timeFrame.series.physicalEnd*(action==='x-in'?.5:2))));return;}
    const [low,high]=timeFrame.yRange,center=low/2+high/2,half=(high-low)*(action==='y-in'?.25:1);
    if(!Number.isFinite(half)||half<=1e-14||half>1e150)return;
    options.yMin=center-half;options.yMax=center+half;options.fixedY=true;syncControls();requestRender();
  }));
  $('time-y-auto').addEventListener('click',()=>{options.fixedY=false;syncControls();requestRender()});
  document.addEventListener('click',e=>{if(!$('time-axis-details').contains(e.target))$('time-axis-details').open=false});
  $('time-axis-details').addEventListener('keydown',e=>{if(e.key==='Escape'){$('time-axis-details').open=false;$('time-axis-details').querySelector('summary').focus()}});
  $('pole-path').addEventListener('change',e=>{pathModes[state.order]=e.target.value;if(e.target.value==='none')$('trail').checked=false;trail=[];previousSignature='';requestRender()});
  $('pole-view').addEventListener('change',e=>setPoleView(e.target.value));$('fit-poles').addEventListener('click',()=>setPoleView('full'));
  $('trail').addEventListener('change',()=>{trail=[];previousSignature='';requestRender()});$('clear-trail').addEventListener('click',()=>{trail=[];previousSignature=JSON.stringify(lastModel.poles);requestRender()});
  $('theme').addEventListener('click',()=>theme(!document.body.classList.contains('dark')));
  $('expand').addEventListener('click',()=>{const v=document.body.classList.toggle('expanded');$('expand').setAttribute('aria-pressed',String(v));$('expand').textContent=v?'Sortir de la vista ampliada':'Ampliar gràfics';requestRender()});
  $('export-time').addEventListener('click',()=>exportSVG('time-chart','resposta-temporal.svg'));
  $('export-poles').addEventListener('click',()=>exportSVG('pole-chart','pols-i-zeros.svg'));
  $('reset').addEventListener('click',()=>{cursorTime=2;excitation.kind='step';excitation.amplitude=1;$('plant-input').value='step';$('plant-amplitude').value=1;options.percent=false;options.normalized=false;options.auto=false;options.end=20;yViews.clear();yViewKey='';options.fixedY=false;options.yMin=-.2;options.yMax=5.5;pathModes[1]='tau';pathModes[2]='xi';$('trail').checked=false;trailContext='';$('y-min').value=-.2;$('y-max').value=5.5;horizons[1]=20;horizons[2]=20;for(const k of Object.keys(ranges))ranges[k]=[...LTI.DEFAULT_RANGES[k]];applyParameters({...LTI.DEFAULTS,order:state.order});setPoleView(state.order===1?'detail':'full');trail=[];previousSignature='';requestRender()});
  new ResizeObserver(requestRender).observe($('main'));
  window.addEventListener('resize',requestRender);
  createParameters();syncControls();theme(initialTheme==='dark');requestRender();
  // API de lectura per a verificació i ús docent. Sense serveis remots.
  window.exploradorLTI={getState:()=>({parameters:{...state},options:{...options},excitation:{...excitation},model:lastModel,series:lastSeries,poleLimits:structuredClone(poleLimits)}),setParameters:applyParameters,render:requestRender};
  window.LTIView={chartFrame,fmt,formatPole,esc,mi,mn,op,row,sub,sup,frac,par,fn,math,exportSVG,colors};
})();
