'use strict';
const catalog=require('./catalogo-e46.json'),pending=require('./fichas-pendientes-e46.json');
const token=/^[A-Z0-9_]{1,48}$/,sha=/^[A-F0-9]{64}$/,fixed=/^[A-Za-z0-9 ;:+.,_\-]{0,192}$/;
const types=new Set(['lectura','datos en vivo','borrar averías','servicio','adaptación','lectura de codificación','lectura de memoria']);
const exact=(re,v)=>typeof v==='string'&&re.exec(v)?.[0]===v;
function deepFreeze(value){
 if(value&&typeof value==='object'){
  for(const item of Object.values(value))deepFreeze(item);
  Object.freeze(value);
 }
 return value;
}
if(catalog.version!==2)throw Error('Versión del catálogo E46 desconocida.');
for(const [id,m] of Object.entries(catalog.modulos)){
 if(id!==m.id||typeof m.nombre!=='string'||typeof m.banco!=='boolean'||!Array.isArray(m.variantes)||
    m.variantes.some(x=>!exact(token,x.sgbd)||!exact(sha,x.sha256)))throw Error('Módulo del catálogo E46 inválido.');
 for(const [key,a] of Object.entries(m.acciones)){
  if(key!==a.id||typeof a.nombre!=='string'||!types.has(a.tipo)||
     !m.variantes.some(v=>v.sgbd===m.sgbd&&v.sha256===m.sha256)||
     !exact(token,a.trabajo)||!exact(fixed,a.args)||
     !a.ficha||typeof a.ficha.referencia!=='string'||!a.ficha.referencia.trim()||
     !['Job-Info','_JOBS'].includes(a.ficha.origen)||Object.hasOwn(a,'disponible')||
     (a.tipo==='datos en vivo'&&(!Array.isArray(a.campos)||!a.campos.length)))
   throw Error('Acción sin ficha completa del PRG en el catálogo E46.');
 }
}
const modules=deepFreeze(catalog.modulos);
function getModule(id){return typeof id==='string'&&Object.hasOwn(modules,id)?modules[id]:null;}
function getAction(moduleId,actionId){
 const m=getModule(moduleId);
 return m&&typeof actionId==='string'&&Object.hasOwn(m.acciones,actionId)?m.acciones[actionId]:null;
}
function physicalAction(moduleId,actionId){
 const m=getModule(moduleId),a=getAction(moduleId,actionId);
 if(!m||!a)throw Error('Trabajo fuera del catálogo E46: pendiente de ficha.');
 return {sgbd:m.sgbd,hash:m.sha256,job:a.trabajo,args:a.args};
}
function publicCatalog(){
 return Object.values(modules).map(m=>({id:m.id,nombre:m.nombre,banco:m.banco,
  acciones:Object.values(m.acciones).filter(x=>!x.id.startsWith('senal-')&&!['lectura de codificación','lectura de memoria'].includes(x.tipo)).map(({id,nombre,tipo,explicacion})=>({id,nombre,tipo,explicacion})),
  pendientes:(pending[m.id]||[]).map(({nombre,falta})=>({nombre,falta}))}));
}
module.exports={modules,getModule,getAction,physicalAction,publicCatalog};
