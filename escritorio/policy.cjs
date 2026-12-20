'use strict';
const unit='MS430DS0';
function allowed(u,j){return arguments.length===2&&u===unit&&(j==='IDENT'||j==='FS_LESEN')}
const {fields}=require('./bridge.cjs');
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const safe=s=>typeof s==='string' && !!s.trim() && s.length<=180 &&
 !/[\x00-\x1f\x7f]|VIN|CHASIS|CHASSIS|FAHRGESTELL|FIN\b/i.test(s) &&
 !/[A-HJ-NPR-Z0-9]{17}/i.test(s.replace(/[\s.-]/g,''));
function filter(job,row){
 if(!allowed(unit,job)||!row||typeof row!=='object'||Array.isArray(row))return {};
 return Object.fromEntries(fields[job].filter(k=>k!=='JOB_STATUS'&&Object.hasOwn(row,k))
  .filter(k=>natural(row[k])||safe(row[k])).map(k=>[k,row[k]]));
}
// Modelo lógico de pruebas. No representa conjuntos físicos.
function validFields(job,data){
 if(!allowed(unit,job)||data?.exit!==0||data.complete!==true||data.job!==job||data.unit!==unit||data.error!==0)return false;
 if(job==='IDENT'){
  const r=filter(job,data.identity);
  return /^\d{7,11}$/.test(r.ID_BMW_NR)&&typeof r.ID_BMW_NR==='string'&&natural(r.ID_HW_NR)&&
   ['ID_SW_NR','ID_COD_INDEX','ID_DIAG_INDEX'].every(k=>safe(r[k]));
 }
 if(!natural(data.F_ANZ_NR)||!Array.isArray(data.faults)||data.F_ANZ_NR!==data.faults.length)return false;
 for(const raw of data.faults){
  const f=filter(job,raw);
  if(!natural(f.F_ORT_NR)||!safe(f.F_ORT_TEXT)||!natural(f.F_HFK)||![0,1].includes(f.F_VORHANDEN))return false;
  for(const k of fields[job].filter(k=>k.startsWith('F_ART')))
   if(Object.hasOwn(raw,k)&&!safe(f[k]))return false;
 }
 return true;
}
const contrato=require('./contrato.cjs');
function verify(job,data){
 if(!allowed(unit,job)||!contrato.completo(job)||data?.origin!=='vehiculo')return false;
 if(data.JOB_STATUS!==contrato.real[job].estadoValido||!validFields(job,data))return false;
 // Aun con el contrato rellenado falta validar la distribución real de conjuntos.
 return false;
}
function simulate(job,data){
 if(data?.origin!=='sintetico'||data.JOB_STATUS!=='SIM_OK'||!validFields(job,data))return null;
 const result={origin:'sintetico',verified:false,job};
 if(job==='IDENT')return {...result,identity:filter(job,data.identity)};
 return {...result,F_ANZ_NR:data.F_ANZ_NR,faults:data.faults.map(f=>filter(job,f))};
}
function makeSession(run,audit,clock,synthetic){
 let until=0,busy=false;
 return async(u,j,...extra)=>{
  if(extra.length||busy||!allowed(u,j)||j==='FS_LESEN'&&until<=clock())throw Error('Acción bloqueada. Identifica primero la DME.');
  busy=true;until=0;
  try{
   const meta={date:new Date(clock()).toISOString(),port:synthetic?null:'COM1',synthetic,sgbd:u,job:j};
   audit({...meta,exit:null,event:'inicio'});
   if(!synthetic&&!contrato.completo(j)){
    audit({...meta,exit:null,error:null,verified:false});
    throw Error('Lectura sin verificar. Contrato físico pendiente.');
   }
   let result;
   try{result=await run(u,j)??{exit:-1}}catch{result={exit:-1}}
   const demo=synthetic?simulate(j,result):null; const ok=synthetic?!!demo:verify(j,result);
   const error=Number.isInteger(result.error)?result.error:null;
   audit({...meta,exit:Number.isInteger(result.exit)?result.exit:-1,error,verified:!synthetic&&ok});
   if(!ok)throw Error('Lectura sin verificar. '+(error?'EDIABAS '+error:({1:'Revisa la respuesta y la configuración EDIABAS.',2:'Falta FTDI en COM1.',3:'Cierra las herramientas BMW.',4:'Configuración no verificada.',5:'Tiempo agotado.'}[result.exit]||'Respuesta incompleta o estado del trabajo sin confirmar.')));
   if(j==='IDENT')until=clock()+90000;
   if(synthetic)return demo; throw Error("Lectura física bloqueada");
  }finally{busy=false}
 };
}
const session=(run,audit,clock=Date.now)=>makeSession(run,audit,clock,false);
const demoSession=(run,audit,clock=Date.now)=>makeSession(run,audit,clock,true);
module.exports={allowed,verify,session,unit,filter,simulate,demoSession};
