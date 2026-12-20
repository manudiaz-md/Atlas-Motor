'use strict';
const modulos=['motor','cuadro','dsc','clima','luces','confort','airbag','ews'];
const accion={type:'string',enum:['borrado-averias','servicio','adaptacion','codificacion']};
const modulo={type:'string',enum:modulos};
const id={type:'string',pattern:'^[a-zA-Z0-9-]{8,80}$'};
const sha={type:'string',pattern:'^[A-Fa-f0-9]{64}$'};
const schema=(properties={},required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const t=(name,description,inputSchema=schema(),propuesta=false)=>({name,description,inputSchema,annotations:{readOnlyHint:!propuesta,destructiveHint:false,openWorldHint:false}});
const tools=[
 t('estado-conexion','Estado local del agente. En esta fase las lecturas son simuladas.'),
 t('identificar-modulo','Identificación simulada y copia de la sesión.',schema({modulo})),
 t('leer-averias','Lee averías simuladas; nunca borra.',schema({modulo})),
 t('datos-en-vivo','Una muestra simulada, sin iniciar ningún registro.',schema({modulo})),
 t('listar-copias','Lista huellas e identificadores de copias de la sesión, no sus datos brutos.'),
 t('comparar-copias','Compara metadatos de dos copias de la sesión.',schema({primera:id,segunda:id})),
 t('analizar-prueba-banco','Analiza CSV de telemetría y devuelve métricas, sin muestras crudas.',schema({csv:{type:'string',minLength:2,maxLength:48000},protocolo:{type:'string',enum:['ralenti','crucero90','crucero120','aceleracion','frio']}})),
 t('historial-coche','Resumen de esta sesión simulada, sin bastidor.'),
 t('explicar-averia','Explicación orientativa de un término incluido en el glosario.',schema({termino:{type:'string',minLength:1,maxLength:100}})),
 t('leer-mapa','Consulta una tabla ficticia; nunca abre un BIN físico.',schema({tabla:{type:'string',enum:['avance-demo','mezcla-demo','regimen-demo','temperatura-demo','picado-demo']}})),
 t('comparar-bin','Compara solo dos huellas SHA-256 aportadas; no abre imágenes BIN.',schema({primera:sha,segunda:sha})),
 ...['borrado-averias','servicio','adaptacion','codificacion'].map(x=>t('preparar-'+x,'Crea una propuesta simulada para revisar riesgos en TITÁN.',schema({modulo}),true)),
 t('preparar-bin','Valida únicamente valores sintéticos; no produce un BIN grabable ni ejecuta firmware.',schema({tabla:{type:'string',enum:['avance-demo','mezcla-demo','regimen-demo','temperatura-demo','picado-demo']},valores:{type:'array',minItems:1,maxItems:64,items:{type:'number'}}}),true),
 t('preparar-plan','Crea pasos simulados y ordenados pendientes de revisión local.',schema({pasos:{type:'array',minItems:1,maxItems:8,items:schema({tipo:accion,modulo})}}),true),
 t('estado-operacion','Consulta el estado de una propuesta. No aprueba ni ejecuta.',schema({id}))
];
const resources=[
 ['catalogo','Catálogo E46 vigente'],['fichas','Fichas publicadas y pendientes'],['glosario','Glosario técnico en español'],
 ['expediente','Ficha sin matrícula ni bastidor'],['copias','Huellas de copias de sesión'],['bin','Estado de evidencia de firmware, sin bytes'],['banco','Último resumen de banco de sesión']
].map(([id,name])=>({name,uri:'titan://'+id,mimeType:'application/json'}));
const chatTools=['estado-conexion','leer-averias','explicar-averia'];
const chatResources=['titan://catalogo','titan://glosario'];
const instructions='TITÁN es el asistente de taller local para un BMW 330Ci E46 2001 M54B30 MS43 convertido a manual. Las respuestas de esta fase son simuladas. Explica en español el trabajo, sus riesgos, la vuelta atrás y la evidencia. No afirmes que una simulación se probó en coche. Claude puede proponer, pero solo el usuario puede aprobar localmente en TITÁN con PIN. Nunca pidas ni recibas el PIN, ni accedas al cable o a un BIN real. No ordenes escrituras ni inventes parámetros.';
function valid(s,v){
 if(!s)return false;
 if(s.type==='object'){
  if(!v||typeof v!=='object'||Array.isArray(v))return false;
  return Object.keys(v).every(k=>Object.hasOwn(s.properties,k)&&valid(s.properties[k],v[k]))&&s.required.every(k=>Object.hasOwn(v,k));
 }
 if(s.type==='array')return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>valid(s.items,x));
 if(s.type==='number')return typeof v==='number'&&Number.isFinite(v);
 if(s.type==='string')return typeof v==='string'&&v.length<= (s.maxLength??128)&&v.length>= (s.minLength??1)&&(!s.enum||s.enum.includes(v))&&(!s.pattern||new RegExp(s.pattern).test(v));
 return false;
}
module.exports={tools,resources,instructions,chatTools,chatResources,valid};
