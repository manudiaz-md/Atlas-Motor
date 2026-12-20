'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),a=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','agente/ui.js'),'utf8');
class Element{
 constructor(tag){this.tagName=tag;this.textContent='';this.value='';this.dataset={};this.children=[];this.handlers={};this.classList={add(){}};}
 setAttribute(name,value){(this.attrs??={})[name]=value;}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 addEventListener(name,fn){this.handlers[name]=fn}
 querySelectorAll(){return all(this).filter(e=>e.tagName==='textarea'&&e.dataset.diagnosticoId);}
}
const all=e=>[e,...e.children.flatMap(all)], tick=()=>new Promise(resolve=>setImmediate(resolve));
function fake(){
 const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Element('div'));return ids.get(id)};
 const calls=[];
 const p={id:'pregunta-1',modulo:'motor',tipo:'valor-vivo',pregunta:'¿Hay un valor?',estado:'pendiente',aprobable:false,planId:null,respuesta:null};
 const denied={id:'pregunta-2',modulo:'motor',tipo:'actuador',pregunta:'¿Reproducir un ensayo ficticio?',estado:'plan-pendiente',aprobable:true,planId:'no-autorizado'};
 const pendingPlan={id:'no-autorizado',modo:'demo',estado:'pendiente',expira:'2099-12-30T00:00:00Z',siguiente:1,pasos:[]};
 const v={activo:true,origen:'simulado',modulos:{motor:{ident:{variante:'MS430DS0'},averias:[{codigo:'P0128',presente:true,frecuencia:1}]}},copias:[]};
 get('virtual-caso').value='vanos';
 const fetch=async(route,opts)=>{
  const body=JSON.parse(opts.body);
  calls.push([route,body]);a.equal(opts.headers['X-Session'],'a'.repeat(64));
  if(route==='/agente/panel-list')return {ok:true,json:async()=>({planes:[pendingPlan],pruebas:[p,denied],notas:[{modulo:'motor',texto:'<literal> Nota'}],virtual:v})};
  if(route==='/agente/panel-virtual')return {ok:true,json:async()=>({virtual:body.accion==='quitar'?{activo:false}:v})};
  return {ok:true,json:async()=>({peticion:{...p,estado:'respondida',respuesta:body.respuesta}})};
 };
 const env={document:{getElementById:get,createElement:t=>new Element(t),querySelector:()=>({content:'a'.repeat(64)})},
  window:{addEventListener(){}},fetch,TextEncoder,setTimeout:()=>({}),clearTimeout(){}};
 vm.runInNewContext(src,env);
 return {get,calls};
}
test('coche virtual y guía respetan selección, texto literal y respuesta solo autorizada',async()=>{
 const {get,calls}=fake();await tick();
 a.match(get('virtual-estado').textContent,/datos simulados/);
 a.ok(all(get('virtual-resumen')).some(e=>e.textContent.includes('P0128')));
 a.ok(all(get('diagnostico-notas-lista')).some(e=>e.textContent.includes('<literal> Nota')));
 const inputs=all(get('diagnostico-pruebas')).filter(e=>e.tagName==='textarea');
 a.equal(inputs.length,1);a.equal(inputs[0].dataset.diagnosticoId,'pregunta-1');
 a.ok(all(get('diagnostico-pruebas')).some(e=>e.textContent.includes('No se admite respuesta')));
 inputs[0].value='Observación simulada';
 await all(get('diagnostico-pruebas')).find(e=>e.tagName==='form').handlers.submit({preventDefault(){}});
 a.deepEqual(calls.at(-1),['/agente/panel-responder',{id:'pregunta-1',respuesta:'Observación simulada'}]);
 a.equal(all(get('diagnostico-pruebas')).filter(e=>e.tagName==='textarea').length,0);
 get('virtual-quitar').handlers.click();await tick();
 a.deepEqual(calls.at(-1),['/agente/panel-virtual',{accion:'quitar'}]);
 a.match(get('virtual-estado').textContent,/No hay una captura/);
 get('virtual-armar-caso').handlers.click();await tick();
 a.deepEqual(calls.at(-1),['/agente/panel-virtual',{accion:'caso',id:'vanos'}]);
 get('virtual-json').value='{"formato":"titan-virtual/1"}';get('virtual-cargar').handlers.click();await tick();
 a.deepEqual(calls.at(-1),['/agente/panel-virtual',{accion:'cargar',captura:{formato:'titan-virtual/1'}}]);
 a.equal(get('virtual-json').value,'');
 a.ok(calls.every(([route])=>!route.includes('/mcp')));
});
