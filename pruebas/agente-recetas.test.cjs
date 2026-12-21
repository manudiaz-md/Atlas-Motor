'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const contrato=require('../agente/contrato.cjs');
const {createSession}=require('../agente/servidor-mcp.cjs');
const expected=[
 ['diagnosticar-averia','Diagnosticar una avería'],
 ['plan-conversion-manual','Plan de conversión a manual'],
 ['codificar-gm5-y-luces','Codificar GM5 y luces'],
 ['mejorar-consumo','Mejorar consumo'],
 ['preparar-circuito','Preparar circuito'],
 ['revision-antes-itv','Revisión antes de la ITV']
];
const request=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
async function open(mode){
 const call=createSession({contract:contrato,mode,invoke:()=>assert.fail('Los prompts no llaman al taller ni al gateway.')});
 const initialized=await call(request(1,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'Prueba recetas',version:'1'}}));
 await call({jsonrpc:'2.0',method:'notifications/initialized'});
 return {call,initialized};
}
test('recetas: seis prompts locales con los títulos exactos y sin incluir el cuerpo en list',async()=>{
 const {call,initialized}=await open('local');
 assert.deepEqual(initialized.result.capabilities.prompts,{listChanged:false});
 const listed=await call(request(2,'prompts/list'));
 assert.deepEqual(listed.result.prompts.map(p=>[p.name,p.title]),[...expected,['puesta-en-marcha','Puesta en marcha'],['informe-diagnostico-vehiculo','Informe y diagnóstico del vehículo'],['diagnostico-completo','Diagnóstico completo'],['revisar-averias-modulo','Revisar averías de un módulo'],['preparar-codificacion-modulo','Preparar codificación de un módulo'],['comparar-informe-anterior','Comparar con el informe anterior']]);
 for(const p of listed.result.prompts){
  assert.deepEqual(p.arguments,[]);assert.ok(p.description);assert.equal(Object.hasOwn(p,'texto'),false);
  const loaded=await call(request(p.name,'prompts/get',{name:p.name,arguments:{}}));
  assert.deepEqual(loaded.result.messages,[{role:'user',content:{type:'text',text:contrato.prompts.find(x=>x.name===p.name).texto}}]);
 }
 assert.equal((await call(request(3,'prompts/get',{name:'preparar-circuito',arguments:{ruta:'file:///C:/Windows'}}))).error.code,-32602);
});
test('recetas: describen evidencia, riesgos y detienen cambios a la espera de aprobación local',()=>{
 const byName=Object.fromEntries(contrato.prompts.map(x=>[x.name,x.texto]));
 for(const [name] of expected.slice(1)){
  const s=byName[name];
  assert.match(s,/simulación/i);assert.match(s,/evidencia/i);assert.match(s,/riesgo y la vuelta atrás/i);
  assert.match(s,/sin ejecutarlo/i);assert.match(s,/panel local de TITÁN con PIN/i);assert.match(s,/no pidas ni recibas el PIN/i);
 }
 assert.match(byName['plan-conversion-manual'],/no intervengas en el inmovilizador EWS/i);
 assert.match(byName['codificar-gm5-y-luces'],/copia verificada de la sesión/i);
 assert.match(byName['mejorar-consumo'],/no prometas ahorros ni propongas parámetros de mapas/i);
 assert.match(byName['preparar-circuito'],/circuito cerrado o banco de rodillos, nunca a vía pública/i);
 assert.match(byName['revision-antes-itv'],/no ocultes testigos, no alteres monitores ni sugieras eludir la inspección/i);
 assert.match(byName['revision-antes-itv'],/no inventes umbrales de emisiones, requisitos legales/i);
});
test('recetas: el modo ChatGPT permanece de consulta y no anuncia prompts',async()=>{
 const {call,initialized}=await open('chatgpt');
 assert.equal(Object.hasOwn(initialized.result.capabilities,'prompts'),false);
 assert.equal((await call(request(2,'prompts/list'))).error.code,-32601);
 for(const [name] of expected)assert.equal((await call(request(name,'prompts/get',{name}))).error.code,-32601);
 const listed=await call(request(3,'tools/list'));
 assert.deepEqual(listed.result.tools.map(x=>x.name),contrato.tools.filter(x=>contrato.chatTools.includes(x.name)).map(x=>x.name));
 assert.ok(listed.result.tools.every(x=>x.annotations.readOnlyHint===true));
});
