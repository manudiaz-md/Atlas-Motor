'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const v=require('../escritorio/voltaje.cjs');
test('Lectura sin cargador desde 12,2 V',()=>{
 for(const x of [12.2,'12,2','12.20'])assert.equal(v.lectura(x),true);
 for(const x of [12.19,null,'','NaN','12.2e1',Infinity])assert.equal(v.lectura(x),false);
});
test('Programación exige cargador y conserva el mínimo heredado',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../TITÁN.html'),'utf8');
 const fn=html.match(/function evaluarVoltajePrevio\(valor\)\{[\s\S]*?\n\}/)[0];
 const evaluar=require('node:vm').runInNewContext('('+fn+')');
 assert.equal(v.MIN_PROGRAMACION_V,13);
 for(const x of [12.9,13]){
   assert.equal(v.programacion(x,true),x===13);
   assert.equal(v.programacion(x,false),false);
   assert.equal(evaluar(x)[0].startsWith('Bloqueado'),x<13);
 }
});
test('Panel y servidor bloquean FS_LESEN y tensión insuficiente sin ejecutar EDIABAS',async t=>{
 const bridge=require('../escritorio/bridge.cjs');
 const run=t.mock.method(bridge,'run',async()=>{throw Error('simulado')});
 const read=t.mock.fn(async()=>[]);
 t.mock.method(require('../escritorio/policy.cjs'),'session',()=>read);
 const server=require('../iniciar.cjs')();t.after(()=>server.close());
 if(!server.listening)await require('node:events').once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const html=await (await fetch(origin)).text();
 assert.match(html,/tensión de batería de 12,2 V o más/);
 assert.match(html,/id="faults" disabled/);
 assert.doesNotMatch(html,/two.disabled=!first|cargador estable/);
 const key=html.match(/'X-Session':'([a-f0-9]+)'/)[1];

 assert.ok(key);
 for(const [path,job,valor,status] of [['banco','IDENT','13',403],['fallos','FS_LESEN','13',403],['ident','IDENT','12,1',422]]){
  const r=await fetch(origin+'/dme/'+path,{method:'POST',headers:{origin,'X-Session':key,'X-Confirm':'K+DCAN-'+job,'X-Voltaje':valor}});
  assert.equal(r.status,status);assert.equal(run.mock.callCount(),0);assert.equal(read.mock.callCount(),0);
 }
 const ok=await fetch(origin+'/dme/ident',{method:'POST',headers:{origin,'X-Session':key,'X-Confirm':'K+DCAN-IDENT','X-Voltaje':'12,2'}});
 assert.equal(ok.status,200);
 assert.equal(read.mock.callCount(),1);
 assert.deepEqual(read.mock.calls[0].arguments,['MS430DS0','IDENT']);
 assert.equal(run.mock.callCount(),0);
});
test('Perfil de banco aislado con fuente estabilizada',()=>{
 assert.equal(v.banco(12.2,true,true),true);
 assert.equal(v.banco(12.19,true,true),false);
 for(const dato of [false,undefined,'true','banco',1,{}]){
   assert.equal(v.banco(12.2,true,dato),false);
   assert.equal(v.banco(12.2,dato,true),false);
 }
 assert.equal(v.programacion(12.9,true),false);
});