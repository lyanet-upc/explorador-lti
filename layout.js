(function () {
  'use strict';
  const $=id=>document.getElementById(id),modules=[],esc=LTIView.esc;
  let queued=false;
  const narrow=()=>matchMedia('(max-width:1023px)').matches||document.body.classList.contains('expanded');
  function element(tag,className,html=''){const e=document.createElement(tag);e.className=className;e.innerHTML=html;return e;}
  function repaint(){exploradorLTI.render();exploradorSeguiment.render();}
  function pane(module,key,label,nodes,reading=false){
    const p=element('section','workspace-view '+(reading?'reading-view':'live-view'));
    p.id=module.name+'-view-'+key;p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby',module.name+'-view-tab-'+key);p.hidden=module.views.length!==0;
    nodes.forEach(n=>{if(n)p.append(n)});module.deck.append(p);
    const short=module.name==='tracking'?(key==='response'?'Resposta':key==='model'?'Model':label):label;
    const button=element('button','',`<span class="view-label-full">${esc(label)}</span><span class="view-label-short">${esc(short)}</span>`);button.type='button';button.id=module.name+'-view-tab-'+key;button.setAttribute('role','tab');button.setAttribute('aria-controls',p.id);button.setAttribute('aria-label',label);button.title=label;
    button.setAttribute('aria-selected',String(module.views.length===0));button.tabIndex=module.views.length===0?0:-1;
    module.tabs.append(button);module.views.push({key,p,button});
    button.addEventListener('click',()=>selectView(module,key));
    button.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const i=module.views.findIndex(v=>v.key===key),n=module.views.length,index=e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowRight'?1:-1)+n)%n;selectView(module,module.views[index].key);module.views[index].button.focus();});
    return p;
  }
  function selectView(module,key){
    module.active=key;for(const view of module.views){const selected=view.key===key;view.p.hidden=!selected;view.button.setAttribute('aria-selected',String(selected));view.button.tabIndex=selected?0:-1;}
    module.root.dataset.activeView=key;repaint();schedule();
  }
  function chartPicker(module,grid,labels){
    const cards=[...grid.children],group=element('div','chart-picker');group.setAttribute('role','group');group.setAttribute('aria-label','Gràfic visible');
    cards.forEach((card,i)=>{card.id=module.name+'-live-chart-'+i;card.classList.toggle('live-chart-selected',i===0);const b=element('button','',labels[i]);b.type='button';b.setAttribute('aria-controls',card.id);b.setAttribute('aria-pressed',String(i===0));group.append(b);b.addEventListener('click',()=>{cards.forEach((c,j)=>c.classList.toggle('live-chart-selected',j===i));[...group.children].forEach((c,j)=>c.setAttribute('aria-pressed',String(j===i)));repaint();});});
    return group;
  }
  function frame(name,root,main){
    const m={name,root,main,aside:root.querySelector('.sidebar'),views:[],active:'response',selected:null};
    m.tabs=element('div','view-tabs');m.tabs.setAttribute('role','tablist');m.tabs.setAttribute('aria-label',name==='plant'?'Vistes de la planta':'Vistes del seguiment');
    m.configure=element('button','configure-button','<span aria-hidden="true">⚙</span><span class="configure-label">Configurar</span>');m.configure.type='button';m.configure.setAttribute('aria-label',name==='plant'?'Configurar la planta':'Configurar el seguiment');
    m.heading=element('div','view-heading');m.heading.append(m.tabs,m.configure);m.deck=element('div','view-deck');
    m.dialog=element('dialog','settings-dialog');m.dialog.setAttribute('aria-label',name==='plant'?'Configuració de la planta':'Configuració del seguiment');
    const dialogHeader=element('div','settings-dialog-header','<strong>Configurar experiment</strong>'),close=element('button','','Tancar');close.type='button';dialogHeader.append(close);m.dialogContent=element('div','settings-dialog-content');m.dialog.append(dialogHeader,m.dialogContent);root.append(m.dialog);
    m.configure.addEventListener('click',()=>{m.dialogContent.append(m.aside);m.dialog.showModal();});close.addEventListener('click',()=>m.dialog.close());
    m.dialog.addEventListener('close',()=>{root.insertBefore(m.aside,main);schedule();repaint();});
    const visual=m.aside.querySelector('.view-controls');if(visual){const d=element('details','settings-details','<summary>Eixos i visualització</summary>');visual.replaceWith(d);d.append(visual);}
    m.quick=element('section','quick-controls',`<span class="quick-heading">Control en directe</span><label class="sr-only" for="${name}-quick-select">Paràmetre en directe</label><select id="${name}-quick-select"></select><label class="sr-only" for="${name}-quick-number">Valor del paràmetre</label><input id="${name}-quick-number" type="number" step="any"><div class="quick-slider-row"><span class="quick-min"></span><input type="range" id="${name}-quick-range" aria-label="Ajustar el paràmetre en directe"><span class="quick-max"></span></div><div class="quick-message" role="alert" hidden></div>`);
    m.select=m.quick.querySelector('select');m.number=m.quick.querySelector('input[type=number]');m.slider=m.quick.querySelector('input[type=range]');
    m.select.addEventListener('change',()=>{m.selected=m.select.value;syncQuick(m)});
    const update=e=>{const f=fields(m).find(f=>f.key===m.selected);if(!f)return;const value=e.target.valueAsNumber;if(!Number.isFinite(value)){m.quick.querySelector('.quick-message').hidden=false;m.quick.querySelector('.quick-message').textContent='Introdueix un valor numèric finit.';return;}f.number.value=String(value);f.number.dispatchEvent(new Event('input',{bubbles:true}));schedule();};
    m.number.addEventListener('input',update);m.number.addEventListener('change',update);m.slider.addEventListener('input',update);
    modules.push(m);return m;
  }
  function fields(m){
    const tracking=m.name==='tracking',state=(tracking?exploradorSeguiment:exploradorLTI).getState(),prefix=tracking?'cl-':'',parent=tracking?'cl-parameter-':'parameter-';
    const list=[];
    for(const key of ['k','tau','wn','xi','tz']){const wrapper=$(parent+key),number=$(prefix+key+'-number'),range=$(prefix+key+'-range');if(!wrapper||wrapper.hidden||!number)continue;const label=$(prefix+key+'-label');list.push({key,label:label.textContent.trim(),number,range,value:state.parameters[key]});}
    const amplitude=$(tracking?'cl-amplitude':'plant-amplitude'),aLabel=$(tracking?'cl-amplitude-label':'plant-amplitude-label');
    list.push({key:'amplitude',label:aLabel.textContent,number:amplitude,value:tracking?state.options.amplitude:state.excitation.amplitude,limits:[-5,5],step:.05});
    if(tracking||!$('end-wrap').hidden)list.push({key:'end',label:'Temps final (s)',number:$(tracking?'cl-end':'end'),value:state.options.end,limits:[1,100],step:1});
    return list;
  }
  function syncQuick(m){
    const list=fields(m);if(!list.length)return;
    if(!list.some(f=>f.key===m.selected))m.selected=list.find(f=>f.key==='tau'||f.key==='xi')?.key||list[0].key;
    const signature=JSON.stringify(list.map(f=>[f.key,f.label]));
    if(m.fieldSignature!==signature){m.select.innerHTML=list.map(f=>`<option value="${f.key}">${esc(f.label)}</option>`).join('');m.fieldSignature=signature;}
    m.select.value=m.selected;const f=list.find(f=>f.key===m.selected);
    let min=f.range?Number(f.range.min):Math.min(f.limits[0],f.value),max=f.range?Number(f.range.max):Math.max(f.limits[1],f.value);
    if(f.number.min!=='')min=Math.max(min,Number(f.number.min));if(f.number.max!=='')max=Math.min(max,Number(f.number.max));
    m.slider.min=min;m.slider.max=max;m.slider.step=f.range?f.range.step:f.step;m.slider.value=f.value;
    m.slider.setAttribute('aria-label','Ajustar '+f.label);m.number.setAttribute('aria-label','Valor de '+f.label);
    m.number.min=f.number.min;m.number.max=f.number.max;
    if(document.activeElement!==m.number)m.number.value=f.value;
    m.quick.querySelector('.quick-min').textContent=LTIView.fmt(min,3);m.quick.querySelector('.quick-max').textContent=LTIView.fmt(max,3);
    const source=$(m.name==='tracking'?'cl-input-error':'input-error'),message=m.quick.querySelector('.quick-message');message.textContent=source.textContent;message.hidden=source.hidden;
  }
  function schedule(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;for(const m of modules){if(!narrow()&&m.dialog.open)m.dialog.close();syncQuick(m);}});}

  const plantMain=$('main'),plant=frame('plant',$('plant-panel'),plantMain);
  const plantCharts=plantMain.querySelector('.charts'),plantStatus=plantMain.querySelector('.status-strip');
  const plantReading=[plantMain.querySelector('#plant-trace'),plantMain.querySelector('[aria-label="Funcions de transferència"]'),plantMain.querySelector('.interpretation'),$('details'),plantMain.querySelector('.page-footer')];
  pane(plant,'model','Model i deducció',plantReading,true);
  pane(plant,'response','Resposta i pols',[chartPicker(plant,plantCharts,['Resposta','Pols']),plantCharts,$('chart-notes')]);
  plantMain.replaceChildren(plant.heading,plantStatus,plant.deck,plant.quick);

  const trackingMain=$('tracking-main'),tracking=frame('tracking',$('tracking-panel'),trackingMain);
  const charts=trackingMain.querySelector('.tracking-charts'),metrics=trackingMain.querySelector('.tracking-metrics'),bottom=trackingMain.querySelector('.tracking-bottom');
  const block=trackingMain.querySelector('.block-card'),transfer=trackingMain.querySelector('[aria-label="Model directe i llaç tancat"]'),reading=trackingMain.querySelector('.cl-reading'),derivation=trackingMain.querySelector('.details-card'),footer=trackingMain.querySelector('.page-footer');
  const poles=bottom.querySelector('.pole-card'),table=bottom.querySelector('.error-table-card');
  const meta=element('div','live-meta');meta.append($('cl-order-result'),$('cl-error-sample'));metrics.append(meta);
  pane(tracking,'model','Model i blocs',[$('cl-input-definition'),block,transfer],true);
  pane(tracking,'response','Resposta i error',[chartPicker(tracking,charts,['Consigna i sortida','Error']),charts,$('cl-chart-notes')]);
  pane(tracking,'poles','Pols',[poles]);
  pane(tracking,'errors','Tipus i error',[table,reading,derivation,footer],true);
  trackingMain.replaceChildren(tracking.heading,metrics,tracking.deck,tracking.quick);
  document.body.classList.add('experiment-layout');
  for(const m of modules){m.active='model';m.root.dataset.activeView='model';}
  for(const m of modules)new ResizeObserver(()=>{schedule();repaint()}).observe(m.root);
  const plotsObserver=new ResizeObserver(repaint);document.querySelectorAll('.chart-host').forEach(host=>plotsObserver.observe(host));
  document.addEventListener('input',schedule);document.addEventListener('change',schedule);document.addEventListener('click',schedule);
  new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
  for(const id of ['parameters','cl-parameters'])new MutationObserver(schedule).observe($(id),{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  window.addEventListener('resize',()=>{schedule();repaint()});
  schedule();repaint();
})();
