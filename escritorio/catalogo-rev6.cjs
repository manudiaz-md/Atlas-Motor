'use strict';
const catalog=require('./catalogo-e46.json');
const token=/^[A-Z0-9_]{1,48}$/;
const sha=/^[A-F0-9]{64}$/;
const supportedTypes=new Set(['lectura','datos en vivo','borrar averías','servicio','adaptación','lectura de codificación','lectura de memoria','codificación','programación']);
const readTypes=new Set(['lectura','datos en vivo','lectura de codificación']);
function deepFreeze(value){
 if(value&&typeof value==='object'){
  for(const item of Object.values(value))deepFreeze(item);
  Object.freeze(value);
 }
 return value;
}
const isExact=(pattern,value)=>typeof value==='string'&&pattern.exec(value)?.[0]===value;
const argsPattern=/^[A-Za-z0-9 ;:+.,_\-]{0,192}$/;
if(catalog.version!==1)throw Error('Versión del catálogo E46 desconocida.');
for(const [id,m] of Object.entries(catalog.modulos)){
 if(id!==m.id||typeof m.nombre!=='string'||typeof m.banco!=='boolean'||!Array.isArray(m.variantes)||
    m.variantes.some(x=>!isExact(token,x.sgbd)||!isExact(sha,x.sha256)))throw Error('Módulo del catálogo E46 inválido.');
 for(const [key,a] of Object.entries(m.acciones)){
  if(key!==a.id||typeof a.nombre!=='string'||!supportedTypes.has(a.tipo)||
     typeof a.disponible!=='boolean'||typeof a.explicacion!=='string'||
     (a.trabajo!==null&&!isExact(token,a.trabajo))||(a.args!==null&&!isExact(argsPattern,a.args)))
    throw Error('Acción del catálogo E46 inválida.');
  if(a.disponible&&(!readTypes.has(a.tipo)||m.seleccion!=='sgbd-fijo'||
      !m.variantes.some(v=>v.sgbd===m.sgbd&&v.sha256===m.sha256)||a.trabajo===null||a.args===null))
   throw Error('Acción física E46 sin evidencia suficiente.');
 }
}
const modules=deepFreeze(catalog.modulos);
function getModule(id){
 return typeof id==='string'&&Object.hasOwn(modules,id)?modules[id]:null;
}
function getAction(moduleId,actionId){
 const m=getModule(moduleId);
 return m&&typeof actionId==='string'&&Object.hasOwn(m.acciones,actionId)?m.acciones[actionId]:null;
}
function physicalAction(moduleId,actionId){
 const m=getModule(moduleId),a=getAction(moduleId,actionId);
 if(!m||!a||!a.disponible||!readTypes.has(a.tipo))throw Error('Trabajo físico no habilitado en el catálogo E46.');
 return {sgbd:m.sgbd,hash:m.sha256,job:a.trabajo,args:a.args};
}
function publicCatalog(){
 return Object.values(modules).map(m=>({id:m.id,nombre:m.nombre,banco:m.banco,
  acciones:Object.values(m.acciones).map(({id,nombre,tipo,disponible,explicacion})=>({id,nombre,tipo,disponible,explicacion}))}));
}
module.exports={modules,getModule,getAction,physicalAction,publicCatalog};
