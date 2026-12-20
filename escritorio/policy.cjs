'use strict';
const unit='MS430DS0';
function allowed(u,j){return arguments.length===2&&u===unit&&(j==='IDENT'||j==='FS_LESEN')}
function verify(job,data){
 if(!allowed(unit,job)||data?.exit!==0||data.complete!==true||data.status!=='OKAY'||data.job!==job||data.unit!==unit||data.error!==0)return false;
 const rows=data.rows;
 if(!Array.isArray(rows)||!rows.length||!rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)))return false;
 if(job==='IDENT')return rows.every(r=>!r.VARIANTE||/^MS43[A-Z0-9_]*$/.test(r.VARIANTE))&&rows.some(r=>/^\d{7,11}$/.test(r.BMW_NR||r.BMW_TEILENUMMER||''));
 const counts=rows.flatMap(r=>[r.F_ANZAHL,r.FS_ANZAHL]).filter(x=>x!==undefined);
 const faults=rows.filter(r=>/^(?:0x)?[0-9A-F]{1,8}$/i.test(r.F_ORT||r.F_CODE||''));
 return counts.length>0&&counts.every(n=>/^\d{1,3}$/.test(n)&&Number(n)===faults.length);
}
function session(run,audit,clock=Date.now){
 let until=0,busy=false;
 return async(u,j,...extra)=>{
  if(extra.length||busy||!allowed(u,j)||j==='FS_LESEN'&&until<=clock())throw Error('Acción bloqueada. Identifica primero la DME.');
  busy=true;until=0;
  try{
   const meta={date:new Date(clock()).toISOString(),port:'COM1',sgbd:u,job:j};
   audit({...meta,exit:null,event:'inicio'});
   let result;
   try{result=await run(u,j)}catch{result={exit:-1}}
   const ok=verify(j,result);
   const error=Number.isInteger(result.error)?result.error:null;
   audit({...meta,exit:Number.isInteger(result.exit)?result.exit:-1,error,verified:ok});
   if(!ok)throw Error('Lectura sin verificar. '+(error?'EDIABAS '+error:({1:'Revisa la respuesta y la configuración EDIABAS.',2:'Falta FTDI en COM1.',3:'Cierra las herramientas BMW.',4:'Configuración no verificada.',5:'Tiempo agotado.'}[result.exit]||'Respuesta incompleta o JOB_STATUS distinto de OKAY.')));
   if(j==='IDENT')until=clock()+90000;
   return result.rows.map(row=>Object.fromEntries(Object.entries(row).filter(([k,v])=>/^(BMW_NR|BMW_TEILENUMMER|VARIANTE|F_ORT|F_CODE|F_ANZAHL|FS_ANZAHL|F_ORT_TEXT)$/.test(k)&&typeof v==='string'&&!/[A-HJ-NPR-Z0-9]{17}/i.test(v))));
  }finally{busy=false}
 };
}
module.exports={allowed,verify,session,unit};
