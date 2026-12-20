'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {unit,session,verify,allowed,simulate,demoSession}=require('../escritorio/policy.cjs');
const bridge=require('../escritorio/bridge.cjs'),contract=require('../escritorio/contrato.cjs');
const id='IDENT',fs='FS_LESEN';
const identity={ID_BMW_NR:'1234567',ID_HW_NR:1,ID_SW_NR:'0100',ID_COD_INDEX:'02',ID_DIAG_INDEX:'03'};
const fault={F_ORT_NR:17,F_ORT_TEXT:'Fallo ficticio',F_HFK:2,F_VORHANDEN:1,F_ART1_TEXT:'Intermitente'};
function good(job,count=1){
 const meta={origin:'sintetico',unit,job,exit:0,error:0,JOB_STATUS:'SIM_OK',complete:true};
 return job===id?{...meta,identity:{...identity}}:
  {...meta,F_ANZ_NR:count,faults:Array.from({length:count},(_,i)=>({...fault,F_ORT_NR:17+i}))};
}
for(const [u,j] of [[unit,'FS_LOESCHEN'],[unit,'CODIEREN'],[unit,'SCHREIBEN'],[unit,'PROGRAMMIEREN'],[unit,'IDENT '],[unit,'IDENT;exit'],['DSC_60',id],['EWS3',fs],['../MS430DS0',id],['MS430DS0.PRG',id],[unit,['IDENT']]]){
 test('rechaza '+u+' '+j,async()=>{
  a.equal(allowed(u,j),false);
  await a.rejects(bridge.run(u,j),/Bloqueado/);
  await a.rejects(session(a.fail,a.fail)(u,j),/bloqueada/);
 });
}
for(const bad of [{exit:1},{exit:null},{JOB_STATUS:'ERROR'},{JOB_STATUS:undefined},{JOB_STATUS:'OKAY'},{complete:false},{error:10},{unit:'DSC_60'},{job:fs},{identity:{}},{identity:{...identity,ID_HW_NR:'1'}},{origin:'vehiculo'}]){
 test('sin validar IDENT '+JSON.stringify(bad),()=>{
  a.equal(simulate(id,{...good(id),...bad}),null);
 });
}
test('IDENT simulado filtra identificadores y no verifica coche',()=>{
 const d=good(id); d.identity.VIN='PRIVADO';
 d.identity.ID_PROD_NR='PRIVADO';
 a.deepEqual(simulate(id,d),{origin:'sintetico',verified:false,job:id,identity});
 a.equal(verify(id,d),false);
});
for(const count of [0,1,3])test('FS_LESEN simulado con '+count+' fallos',()=>{
 const d=good(fs,count); for(const f of d.faults)f.VIN='PRIVADO';
 const r=simulate(fs,d);
 a.equal(r.F_ANZ_NR,count);a.equal(r.faults.length,count);a.equal(r.verified,false);
 a.ok(!JSON.stringify(r).includes('PRIVADO'));
 if(count)a.deepEqual(r.faults[0],fault);
});
test('FS_LESEN rechaza contador incoherente, datos incompletos y estado no conocido',()=>{
 const d=good(fs);
 a.equal(simulate(fs,{...d,F_ANZ_NR:2}),null);
 a.equal(simulate(fs,{...d,JOB_STATUS:'DESCONOCIDO'}),null);
 a.equal(simulate(fs,{...d,JOB_STATUS:undefined,JOBSTATUS:'SIM_OK'}),null);
 a.equal(simulate(fs,{...d,faults:[{...fault,F_HFK:-1}]}),null);
 a.equal(simulate(fs,{...d,faults:[{...fault,F_ORT_TEXT:'VIN: WBAAA11000AA12345'}]}),null);
 const optional={...fault,F_ART8_TEXT:'Tipo simulado'};
 a.equal(simulate(fs,{...d,faults:[optional]}).faults[0].F_ART8_TEXT,'Tipo simulado');
});
test('contrato fisico pendiente para todos los campos, incluido JOB_STATUS',async()=>{
 for(const j of [id,fs]){
  a.equal(contract.real[j].estadoValido,null);a.equal(contract.completo(j),false);
  a.deepEqual(Object.keys(contract.real[j].conjuntos),bridge.fields[j]);
  a.ok(Object.values(contract.real[j].conjuntos).every(x=>x===null));
  a.equal(verify(j,{...good(j),origin:'vehiculo'}),false);
  await a.rejects(bridge.run(unit,j),/Bloqueado/);
 }
 let calls=0,logs=[];
 const call=session(()=>{calls++;return good(id)},r=>logs.push(r));
 await a.rejects(call(unit,id),/sin verificar/);
 await a.rejects(call(unit,fs),/bloqueada/);
 a.equal(calls,0);a.equal(logs.at(-1).verified,false);
});
test('secuencia y registro minimo solo en simulacion',async()=>{
 const log=[],call=demoSession(async(u,j)=>good(j),r=>log.push(r));
 await a.rejects(call(unit,fs));a.equal(log.length,0);
 a.equal((await call(unit,id)).verified,false);
 a.equal((await call(unit,fs)).F_ANZ_NR,1);await a.rejects(call(unit,fs));
 a.equal(log.length,4);a.equal(log[3].exit,0);a.equal(log[3].port,null);
 a.ok(log.every(x=>x.synthetic));a.ok(!/VIN|PRIVADO|1234567/.test(JSON.stringify(log)));
});
test('caducidad de la sesion simulada',async()=>{
 let t=1;const call=demoSession(async(u,j)=>good(j),()=>{},()=>t);
 await call(unit,id);t=90002;await a.rejects(call(unit,fs));
});
test('sin registro no se ejecuta',async()=>{
 let called=false;const call=demoSession(()=>{called=true},()=>{throw Error('log')});
 await a.rejects(call(unit,id));a.equal(called,false);
});
test('HTTP local sin trabajos fisicos ni parametros libres',async t=>{
 const server=require('../iniciar.cjs')();t.after(()=>server.close());
 if(!server.listening)await require('node:events').once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const html=await (await fetch(origin)).text();a.ok(!html.includes('navigator.usb'));
 const key=html.match(/'X-Session':'([a-f0-9]{64})'/)[1];
 for(const url of ['/scanner','/dme/ident','/dme/fallos','/dme/ident?cmd=f','/registro-local.jsonl','/api/bmw/leer/DSC_60']){
  const r=await fetch(origin+url,{method:'POST',headers:{origin,'X-Session':key}});a.equal(r.status,403);
 }
 const r=await fetch(origin+'/dme/ident',{method:'POST',headers:{origin,'X-Session':key,'X-Confirm':'K+DCAN-IDENT'},body:'FS_LOESCHEN'});a.equal(r.status,403);
});
test('sin argumentos extra',async()=>{
 a.equal(allowed(unit,id,'x'),false);
 await a.rejects(bridge.run(unit,id,'x'),/Bloqueado/);
 await a.rejects(session(a.fail,a.fail)(unit,id,'x'));
});

