'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const root=$('agente-planes'),state=$('agente-estado'),errors=$('agente-error'),refresh=$('agente-refrescar');
 const dialog=$('agente-dialogo'),form=$('agente-formulario'),pin=$('agente-pin'),send=$('agente-enviar'),cancel=$('agente-cancelar'),confirmError=$('agente-confirmacion-error');
 const session=document.querySelector('meta[name="titan-browser-session"]')?.content;
 const known={
  propuesto:'Propuesto',pendiente:'Pendiente','en-curso':'En curso',terminado:'Terminado',bloqueado:'Bloqueado',caducado:'Caducado',
  verificado:'Verificado',error:'Error'
 };
 const dt=new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeStyle:'medium',timeZone:'Atlantic/Canary'});
 let plans=[],inFlight=false,approval=null,approving=false,timer=null;
 function n(tag,txt){const el=document.createElement(tag);if(txt!=null)el.textContent=String(txt);return el;}
 function text(v,fallback='No consta'){
  return typeof v==='string'&&v.trim()?v.trim():fallback;
 }
 function date(v){
  const epoch=Date.parse(v);return Number.isFinite(epoch)?dt.format(epoch)+' (Canarias)':'No consta';
 }
 function labels(code){
  return Object.hasOwn(known,code)?known[code]:'Estado no reconocido';
 }
 function expired(plan){
  const t=Date.parse(plan.expira);
  return plan.estado==='caducado'||!Number.isFinite(t)||Date.now()>=t;
 }
 function stateOf(plan){
  return ['propuesto','pendiente'].includes(plan.estado)&&expired(plan)?'caducado':plan.estado;
 }
 function next(plan){return Array.isArray(plan.pasos)?plan.pasos.find(p=>p?.indice===plan.siguiente):null;}
 function allow(plan){
  const step=next(plan),steps=plan.pasos;
  return !!plan&&plan.modo==='demo'&&['propuesto','pendiente'].includes(stateOf(plan))&&typeof plan.id==='string'&&!!plan.id&&
   !!step&&step.estado==='pendiente'&&Array.isArray(steps)&&steps.length>0&&steps.every(p=>p&&text(p.riesgo,'')&&text(p.rollback,''));
 }
 function btn(value,fn,primary){
  const b=n('button',value);b.type='button';if(primary)b.className='primary';b.addEventListener('click',fn);return b;
 }
 function pill(code){
  const badge=n('span',labels(code));badge.className='tag';
  if(['caducado','bloqueado','error'].includes(code))badge.classList.add('warn');
  if(['verificado','terminado'].includes(code))badge.classList.add('good');
  return badge;
 }
 function facts(entries){
  const grid=n('dl');for(const [k,v] of entries)grid.append(n('dt',k),n('dd',v));return grid;
 }
 function renderSteps(plan){
  const box=n('div'),ol=n('ol');box.className='steps';ol.className='timeline';
  const steps=plan.pasos;if(!Array.isArray(steps)||!steps.length){box.append(n('p','No constan los pasos.'));return box;}
  for(const [i,p] of steps.entries()){
   if(!p||typeof p!=='object')continue;
   const li=n('li');if(Number.isInteger(p.indice)&&p.indice>0)li.value=p.indice;
   li.append(n('h3',text(p.titulo,'Paso '+(i+1))),pill(p.estado));
   li.append(facts([['Módulo',text(p.modulo)],['Tipo de trabajo',text(p.tipo)],['Riesgo',text(p.riesgo)],['Vuelta atrás',text(p.rollback)]]));
   const checks=Array.isArray(p.controles)?p.controles.filter(v=>typeof v==='string'&&v.trim()):[];
   if(checks.length){const ul=n('ul');for(const check of checks)ul.append(n('li',check));li.append(n('strong','Controles'),ul);}
   if(text(p.razon,'')){const reason=n('p',p.razon);reason.className='note';li.append(reason);}
   ol.append(li);
  }
  box.append(n('h3','Pasos en orden'),ol);return box;
 }
 function renderHistory(plan){
  const h=Array.isArray(plan.historial)?plan.historial:[];
  if(!h.length)return null;
  const details=n('details'),ol=n('ol');
  details.append(n('summary','Historial local'));
  for(const row of h){
   if(!row||typeof row!=='object')continue;
   ol.append(n('li',date(row.fecha)+(Number.isInteger(row.indice)?' · Paso '+row.indice:'')+' · '+text(row.mensaje,text(row.evento))));
  }
  details.append(ol);return details;
 }
 function render(){
  root.replaceChildren();
  if(!plans.length){state.textContent='No hay planes de simulación para revisar.';return;}
  const ready=plans.filter(allow).length;
  state.textContent=plans.length+(plans.length===1?' plan local':' planes locales')+' · '+ready+(ready===1?' disponible para revisar.':' disponibles para revisar.');
  for(const plan of plans){
   if(!plan||typeof plan!=='object'||plan.modo!=='demo')continue;
   const card=n('article'),header=n('div'),clock=n('div');
   card.className='card';header.className='plan-head';clock.className='field mono';
   header.append(n('h2','Plan simulado · '+text(plan.id,'sin referencia')),pill(stateOf(plan)));
   clock.append(facts([['Creado',date(plan.creado)],['Vence',date(plan.expira)],
    ['Próximo paso',Number.isInteger(plan.siguiente)?String(plan.siguiente):'Ninguno']]));
   card.append(header,clock);
   if(text(plan.razon,'')){const p=n('p',plan.razon);p.className='note';card.append(p);}
   card.append(renderSteps(plan));
   const hist=renderHistory(plan);if(hist)card.append(hist);
   if(allow(plan)){
    const controls=n('div');controls.className='actions';
    controls.append(btn('Aprobar plan simulado',()=>request(plan,'todo'),true),
     btn('Aprobar solo próximo paso',()=>request(plan,'paso')));
    card.append(controls);
   }else if(['propuesto','pendiente'].includes(plan.estado)&&!expired(plan)){
    const p=n('p','No hay una aprobación disponible sin próximo paso, riesgos y vuelta atrás documentados.');p.className='note';card.append(p);
   }
   root.append(card);
  }
 }
 async function call(path,body){
  if(!/^[a-f0-9]{64}$/.test(session||''))throw Error('Sesión local no disponible. Abre el panel desde TITÁN.');
  let response;
  try{
   response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Session':session},
    body:JSON.stringify(body),cache:'no-store',redirect:'error',credentials:'same-origin'});
  }catch{throw Error('No se pudo contactar con el panel local de TITÁN.');}
  let packet;
  try{packet=await response.json();}catch{throw Error('El panel local no devolvió una respuesta válida.');}
  if(!response.ok)throw Error(text(packet?.error,'TITÁN no pudo completar la solicitud.'));
  return packet;
 }
 function schedule(){
  clearTimeout(timer);
  if(plans.some(p=>p.estado==='en-curso')){timer=setTimeout(()=>reload(false),1800);return;}
  const until=plans.filter(p=>allow(p)).map(p=>Date.parse(p.expira)-Date.now());
  if(until.length)timer=setTimeout(()=>{render();schedule();},Math.min(60000,Math.max(20,Math.min(...until)+10)));
 }
 async function reload(announce=true){
  if(inFlight||approving)return;
  inFlight=true;refresh.disabled=true;
  if(announce){errors.textContent='';state.textContent='Comprobando planes locales.';}
  try{
   const data=await call('/agente/panel-list',{});
   if(!Array.isArray(data?.planes))throw Error('La lista local tiene un formato inesperado.');
   plans=data.planes.filter(p=>p&&p.modo==='demo');
   render();schedule();
  }catch(e){errors.textContent=text(e?.message);state.textContent='No se pudo actualizar la lista.';}
  finally{inFlight=false;refresh.disabled=false;}
 }
 function request(plan,alcance){
  const latest=plans.find(p=>p.id===plan.id);
  if(!latest||!allow(latest)){render();return;}
  approval={id:latest.id,siguiente:latest.siguiente,alcance};
  pin.value='';confirmError.textContent='';
  $('agente-confirmacion-plan').textContent='Plan '+latest.id+' · Vence: '+date(latest.expira)+'.';
  $('agente-confirmacion-alcance').textContent=alcance==='paso'?
   'Solo se aprueba el paso '+latest.siguiente+': '+text(next(latest)?.titulo)+'. El resto espera otra aprobación. Es una simulación.':
   'Se aprueba el plan simulado completo. Comenzará en el siguiente paso pendiente. No se enviará nada al vehículo.';
  dialog.showModal();pin.focus();
 }
 function closeClean(){
  pin.value='';confirmError.textContent='';approval=null;
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!approval||approving)return;
  const context=approval,latest=plans.find(p=>p.id===context.id);
  if(!latest||!allow(latest)||latest.siguiente!==context.siguiente){
   confirmError.textContent='El plan ha cambiado o ha vencido. Cancela y actualiza la lista.';
   pin.value='';return;
  }
  const supplied=pin.value;pin.value='';
  if(!supplied.trim()){confirmError.textContent='Introduce el PIN para confirmar.';pin.focus();return;}
  approving=true;send.disabled=cancel.disabled=pin.disabled=true;confirmError.textContent='';
  try{
   const data=await call('/agente/panel-aprobar',{id:context.id,pin:supplied,alcance:context.alcance});
   if(data?.plan?.id!==context.id||data.plan.modo!=='demo')throw Error('No se pudo verificar el resultado de la aprobación.');
   plans=plans.map(p=>p.id===context.id?data.plan:p);
   dialog.close();render();schedule();
   state.textContent='Resultado del plan simulado: '+labels(data.plan.estado)+'.';
  }catch(err){
   confirmError.textContent=text(err?.message).replaceAll(supplied,'[omitido]');
  }finally{
   approving=false;send.disabled=cancel.disabled=pin.disabled=false;
   if(dialog.open)pin.focus();
  }
 });
 cancel.addEventListener('click',()=>{if(!approving)dialog.close();});
 dialog.addEventListener('cancel',e=>{if(approving)e.preventDefault();});
 dialog.addEventListener('close',closeClean);
 refresh.addEventListener('click',()=>reload());
 window.addEventListener('pagehide',()=>{pin.value='';clearTimeout(timer);});
 void reload();
})();
