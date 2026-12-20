'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','agente/ui.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'..','agente','panel.html'),'utf8');
class Element{
 constructor(){this.textContent='';this.value='';this.open=false;this.children=[];this.handlers={};this.classList={add(){}};}
 setAttribute(name,value){(this.attrs??={})[name]=value;}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 addEventListener(name,fn){this.handlers[name]=fn}
 showModal(){this.open=true}
 close(){this.open=false;this.handlers.close?.()}
 focus(){}
}
const all=e=>[e,...e.children.flatMap(all)];
function fake(failure={},initial={},url,clock,active,porModulo=false){
 const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Element());return ids.get(id)};
 const calls=[],pinClear=[],history=[];
 const p={id:'ENSAYO-1',modo:'demo',estado:'propuesto',creado:'2000-01-01T10:00:00Z',expira:'2099-12-30T00:00:00Z',siguiente:1,
  pasos:[{indice:1,tipo:'simular',titulo:'Revisión',modulo:'Motor',riesgo:'<literal> Riesgo',rollback:'Volver al estado ficticio',estado:'pendiente',controles:['Verificación']},
  {indice:2,tipo:'simular',titulo:'Confirmación',modulo:'Motor',riesgo:'Confusión de registro',rollback:'Revisar el registro ficticio',estado:'pendiente',controles:[]}],
  historial:[]};
 if(porModulo){p.aprobacionPorModulo=true;p.pasos[0].tipo='codificacion';p.pasos[0].modulo='Cuadro';p.pasos[1].tipo='codificacion';p.pasos[1].modulo='Luces';}
 const cad={...p,id:'VENCIDO',expira:'2000-01-02T10:00:00Z'};
 const nonDemo={...p,id:'NO-MOSTRAR',modo:'fisico'};
 let pinState=initial;
 const fetch=async(route,opts)=>{
  const body=JSON.parse(opts.body);
  calls.push([route,body]);
  a.equal(opts.headers['X-Session'],'a'.repeat(64));
  a.equal(opts.referrerPolicy,'no-referrer');
  if(route==='/agente/panel-list')return {ok:true,json:async()=>({
    planes:active ? [{...p,estado:'en-curso',siguiente:2,pasos:[
      {...p.pasos[0],estado:'verificado'}, {...p.pasos[1],estado:active==='incierto'?'sin-dato':'en-curso'}
    ]}] : [p,cad,nonDemo],pin:pinState
  })};
  pinClear.push(get('agente-pin').value);
  pinState=failure.pin??{};
  return {ok:false,json:async()=>({error:'PIN no aceptado.',...failure})};
 };
 const env={document:{getElementById:get,createElement:()=>new Element(),
  querySelector:()=>({content:'a'.repeat(64)})},window:{addEventListener(){},location:url,history:{replaceState(...args){history.push(args)}}},URLSearchParams,Date:clock??Date,fetch,setTimeout:()=>({local:true}),clearTimeout(){}};
 vm.runInNewContext(src,env);
 return {get,calls,pinClear,history};
}
test('panel local de simulación no guarda ni precarga el PIN',()=>{
 a.match(html,/<meta name="titan-browser-session" content="__BROWSER_SESSION__">/);
 a.match(html,/<input id="agente-pin" type="password"[^>]+autocomplete="off"/);
 a.doesNotMatch(html,/<input id="agente-pin"[^>]+\bvalue=/);
 a.doesNotMatch(src,/\b(?:localStorage|sessionStorage|indexedDB|innerHTML)\b/);
});
test('caducidad y modo físico sin botones; aprobar conserva alcance, limpia PIN y deja riesgos literales',async()=>{
 const {get,calls,pinClear}=fake();
 await new Promise(resolve=>setImmediate(resolve));
 a.deepEqual(calls,[['/agente/panel-list',{}]]);
 const wrap=all(get('agente-planes'));
 a.ok(wrap.some(x=>x.textContent==='<literal> Riesgo'));
 a.ok(!wrap.some(x=>x.textContent.includes('NO-MOSTRAR')));
 a.equal(get('agente-pendientes').hidden,false);
 a.equal(get('agente-pendientes').textContent,'1 plan pendiente');
 a.equal(wrap.filter(x=>x.textContent==='Aprobar todo').length,1);
 a.equal(wrap.filter(x=>x.textContent==='Caducado').length,1);
 const next=wrap.find(x=>x.textContent==='Aprobar el paso 1');
 next.handlers.click();a.equal(get('agente-dialogo').open,true);
 a.match(get('agente-confirmacion-alcance').textContent,/Solo se aprueba el paso 1/);
 get('agente-pin').value='123456';
 await get('agente-formulario').handlers.submit({preventDefault(){}});
 a.deepEqual(calls[1],['/agente/panel-aprobar',{id:'ENSAYO-1',pin:'123456',alcance:'paso'}]);
 a.deepEqual(pinClear,['']);
 a.equal(get('agente-pin').value,'');
 a.equal(get('agente-confirmacion-error').textContent,'PIN no aceptado.');
 get('agente-cancelar').handlers.click();a.equal(get('agente-dialogo').open,false);
});

test('PIN con longitud mínima, rebote por demora y clave eliminada de la dirección',async()=>{
 const lock={fallos:1,bloqueado:true,permanente:false,retryAfterMs:5000,retryAt:5000};
 class Clock extends Date{static now(){return 100}}
 const {get,calls,history}=fake({code:'PIN_WAIT',pin:lock},{},{pathname:'/agente/panel',search:'?clave=una-clave'},Clock);
 await new Promise(resolve=>setImmediate(resolve));
 a.deepEqual(history,[[null,'','/agente/panel']]);
 const button=all(get('agente-planes')).find(x=>x.textContent==='Aprobar todo');
 button.handlers.click();
 const submit=()=>get('agente-formulario').handlers.submit({preventDefault(){}});
 get('agente-pin').value='12345';await submit();
 a.equal(calls.length,1);
 a.match(get('agente-confirmacion-error').textContent,/6 a 12/);
 get('agente-pin').value='123456';await submit();
 a.equal(calls.length,2);
 a.match(get('agente-confirmacion-error').textContent,/PIN no aceptado/);
 a.match(get('agente-pin-espera').textContent,/5 s/);
 a.equal(get('agente-enviar').disabled,true);
 a.equal(button.disabled,true);
 get('agente-pin').value='123456';await submit();
 a.equal(get('agente-pin').value,'');
 a.equal(calls.length,2);
});
test('refrescar no evita un bloqueo permanente confirmado por el servidor',async()=>{
 const hard={fallos:5,bloqueado:true,permanente:true,retryAfterMs:0};
 const {get}=fake({},hard);
 await new Promise(resolve=>setImmediate(resolve));
 await get('agente-refrescar').handlers.click();
 a.match(get('agente-pin-estado').textContent,/Reinicia TITÁN/);
 const button=all(get('agente-planes')).find(x=>x.textContent==='Aprobar todo');
 a.equal(button.disabled,true);
 button.handlers.click();
 a.equal(get('agente-dialogo').open,false);
});

test('barra común, navegación y aislamiento del panel local',()=>{
 a.match(html,/<body class="titan-app">/);
 a.match(html,/<header class="app-header">/);
 a.match(html,/<link rel="stylesheet" href="\/escritorio\/estilo\.css">/);
 a.match(html,/style-src 'self'; font-src 'self';/);
 a.doesNotMatch(html,/<style\b|\sstyle=|Detener el plan|Batería: \d/);
 a.match(html,/id="agente-pendientes"[^>]+hidden/);
 a.match(html,/id="contenido" tabindex="-1"/);
});

test('progreso activo solo con pasos informados y sin ofrecer aprobar o detener',async()=>{
 for(const mode of ['conocido','incierto']){
  const {get,calls}=fake({}, {}, undefined, undefined, mode);
  await new Promise(resolve=>setImmediate(resolve));
  a.equal(get('agente-pendientes').hidden,true);
  a.equal(get('agente-progreso-global').hidden,false);
  const bar=get('agente-progreso-global').children[1];
  a.equal(bar.attrs.role,'progressbar');
  if(mode==='conocido'){
   a.equal(bar.attrs['aria-valuenow'],'50');
   a.match(get('agente-progreso-global').children[0].textContent,/Paso 2 de 2/);
  }else{
   a.equal(bar.attrs['aria-valuenow'],undefined);
   a.match(get('agente-progreso-global').children[0].textContent,/Avance no informado/);
  }
  a.equal(all(get('agente-planes')).filter(x=>/^Aprobar|^Detener/.test(x.textContent)).length,0);
  a.deepEqual(calls,[['/agente/panel-list',{}]]);
 }
});

test('la interfaz no ofrece aprobar todo para un plan por módulos',async()=>{
 const {get}=fake({}, {},undefined,undefined,false,true);
 await new Promise(resolve=>setImmediate(resolve));
 const buttons=all(get('agente-planes'));
 a.equal(buttons.filter(x=>x.textContent==='Aprobar todo').length,0);
 a.equal(buttons.filter(x=>x.textContent==='Aprobar el paso 1').length,1);
});
