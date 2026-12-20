'use strict';
const {fields}=require('./bridge.cjs');
// null = pendiente de captura. Incluye el conjunto de JOB_STATUS en cada trabajo.
// El JOBSTATUS de sistema no es una alternativa a JOB_STATUS.
const real=Object.freeze(Object.fromEntries(Object.entries(fields).map(([job,names])=>[
 job,Object.freeze({estadoValido:null,conjuntos:Object.freeze(Object.fromEntries(names.map(k=>[k,null])))})
])));
function completo(job){
 const c=real[job];
 return typeof c?.estadoValido==='string' && !!c.estadoValido.trim() &&
  fields[job].every(k=>Number.isSafeInteger(c.conjuntos[k])&&c.conjuntos[k]>=0);
}
module.exports=Object.freeze({real,completo});
