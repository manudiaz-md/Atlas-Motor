'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','agente ui.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'..','escritorio','agente','panel.html'),'utf8');
class Element{
 constructor(){this.textContent='';this.value='';this.open=false;this.children=[];this.handlers={};this.classList={add(){}};}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 addEventListener(name,fn){this.handlers[name]=fn}
 showModal(){this.open=true}
 close(){this.open=false;this.handlers.close?.()}
 focus(){}
}
const all=e=>[e,...e.children.flatMap(all)];
function fake(){
 const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Element());return ids.get(id)};
 const calls=[],pinClear=[];
 const p={id:'ENSAYO-1',modo:'demo',estado:'propuesto',creado:'2000-01-01T10:00:00Z',expira:'2099-12-30T00:00:00Z',siguiente:1,
  pasos:[{indice:1,tipo:'simular',titulo:'Revisión',modulo:'Motor',riesgo:'<literal> Riesgo',rollback:'Volver al estado ficticio',estado:'pendiente',controles:['Verificación']},
  {indice:2,tipo:'simular',titulo:'Confirmación',modulo:'Motor',riesgo:'Confusión de registro',rollback:'Revisar el registro ficticio',estado:'pendiente',controles:[]}],
  historial:[]};
 const cad={...p,id:'VENCIDO',expira:'2000-01-02T10:00:00Z'};
 const nonDemo={...p,id:'NO-MOSTRAR',modo:'fisico'};
 const fetch=async(route,opts)=>{
  const body=JSON.parse(opts.body);
  calls.push([route,body]);
  a.equal(opts.headers['X-Session'],'a'.repeat(64));
  if(route==='/agente/panel-list')return {ok:true,json:async()=>({planes:[p,cad,nonDemo]})};
  pinClear.push(get('agente-pin').value);
  return {ok:false,json:async()=>({error:'PIN no aceptado.'})};
 };
 const env={document:{getElementById:get,createElement:()=>new Element(),
  querySelector:()=>({content:'a'.repeat(64)})},window:{addEventListener(){}},fetch,setTimeout:()=>({local:true}),clearTimeout(){}};
 vm.runInNewContext(src,env);
 return {get,calls,pinClear};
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
 a.equal(wrap.filter(x=>x.textContent==='Aprobar plan simulado').length,1);
 a.equal(wrap.filter(x=>x.textContent==='Caducado').length,1);
 const next=wrap.find(x=>x.textContent==='Aprobar solo próximo paso');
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
