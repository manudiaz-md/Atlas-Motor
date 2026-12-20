'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {unit,session,verify,allowed}=require('../escritorio/policy.cjs');
const bridge=require('../escritorio/bridge.cjs');
const id='IDENT',fs='FS_LESEN';
function good(job){return {unit,job,exit:0,error:0,status:'OKAY',complete:true,rows:job===id?[{BMW_NR:'1234567',VARIANTE:'MS43'}]:[{F_ANZAHL:'1'},{F_CODE:'0A'}]}}
for(const [u,j] of [[unit,'FS_LOESCHEN'],[unit,'CODIEREN'],[unit,'SCHREIBEN'],[unit,'PROGRAMMIEREN'],[unit,'IDENT '],[unit,'IDENT;exit'],['DSC_60',id],['EWS3',fs],['../MS430DS0',id],['MS430DS0.PRG',id],[unit,['IDENT']]]){
 test('rechaza '+u+' '+j,async()=>{
  a.equal(allowed(u,j),false);
  await a.rejects(bridge.run(u,j),/Bloqueado/);
  await a.rejects(session(a.fail,a.fail)(u,j),/bloqueada/);
 });
}
for(const bad of [{exit:1},{exit:null},{status:'ERROR'},{status:''},{complete:false},{error:10},{unit:'DSC_60'},{job:fs},{rows:[]},{rows:[{BMW_NR:'1234567',VARIANTE:'MS42'}]}]){
 test('sin validar '+JSON.stringify(bad),async()=>{
 const call=session(async()=>({...good(id),...bad}),()=>{});
 await a.rejects(call(unit,id),/sin verificar/);
 await a.rejects(call(unit,fs),/bloqueada/);
 });
}
test('fallos incompletos y memoria vacía',()=>{
 const d=good(fs);a.ok(verify(fs,d));d.rows.pop();a.ok(!verify(fs,d));d.rows[0].F_ANZAHL='0';a.ok(verify(fs,d));
});
test('secuencia y registro mínimo',async()=>{
 const log=[],call=session(async(u,j)=>{const d=good(j);d.rows[0].VIN='PRIVADO';return d},r=>log.push(r));
 await a.rejects(call(unit,fs));a.equal(log.length,0);
 a.ok(!JSON.stringify(await call(unit,id)).includes('PRIVADO'));
 await call(unit,fs);await a.rejects(call(unit,fs));
 a.equal(log.length,4);a.equal(log[3].exit,0);a.equal(log[3].port,'COM1');
 a.ok(!/VIN|PRIVADO|1234567/.test(JSON.stringify(log)));
});
test('caducidad',async()=>{
 let t=0;const call=session(async(u,j)=>good(j),()=>{},()=>t);
 await call(unit,id);t=90001;await a.rejects(call(unit,fs));
});
test('sin registro no se ejecuta',async()=>{
 let called=false;const call=session(()=>{called=true},()=>{throw Error('log')});
 await a.rejects(call(unit,id));a.equal(called,false);
});
test('HTTP local sin trabajos automáticos y sin parámetros libres',async t=>{
 const server=require('../iniciar.cjs')();t.after(()=>server.close());
 await require('node:events').once(server,'listening');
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
