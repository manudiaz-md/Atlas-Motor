
const test=require('node:test'),a=require('node:assert/strict');
const {unit,session,checkResponse}=require('../escritorio/policy.cjs');
const id='IDENT',fs='FS_LESEN';
// Fixtures only: neither the status literal nor any set is a vehicle observation.
const ok='ESTADO_FICTICIO_DE_PRUEBA';
const last=Object.freeze({
 [id]:Object.freeze({estado:'ultimo',ident:2}),
 [fs]:Object.freeze({estado:'ultimo',contador:1,fallos:Object.freeze({desde:3,consecutivos:true})})
});
const profile=(job,overrides={})=>({JOB_STATUS_OK:ok,ESQUEMA_CONJUNTOS:{...last,[job]:{...last[job],...overrides}}});
const row=(set,campos={})=>({set,campos});
const base=(job,rows,lastSet)=>({job,unit,exit:0,error:0,complete:true,rows,lastSet,statuses:[{set:lastSet,valor:ok}]});
function ident(){return base(id,[row(2,{ID_BMW_NR:'0123456'}),row(4,{JOB_STATUS:ok})],4)}
function faults(n){
 const rows=[row(1,{F_ANZ_NR:String(n)}),...Array.from({length:n},(_,i)=>row(3+i,{F_ORT_NR:String(i+1)}))];
 return base(fs,[...rows,row(3+n,{JOB_STATUS:ok})],3+n);
}
const why=(d,p=profile(d.job))=>checkResponse(d.job,d,p).reason;
test('reglas físicas con captura ficticia IDENT y estado en el último conjunto',()=>a.equal(why(ident()),null));
for(const n of [0,1,3])test('reglas físicas con '+n+' fallos consecutivos',()=>a.equal(why(faults(n)),null));
test('estado fuera del último conjunto, incluido último conjunto sin campos admitidos',()=>{
 const d=faults(1);d.statuses[0].set=1;a.equal(why(d),'estado');
 const i=ident();i.lastSet++;a.equal(why(i),'estado');
});
test('FS_LESEN rechaza un hueco o un primer fallo fuera de desde',()=>{
 for(const index of [1,2]){
  const d=faults(3);d.rows[index].set=2;a.equal(why(d),'fallos');
 }
});
test('FS_LESEN rechaza contador en otro conjunto incluso si coincide y ya existe en el correcto',()=>{
 const d=faults(1);d.rows[1].campos.F_ANZ_NR='1';a.equal(why(d),'contador');
 delete d.rows[0].campos.F_ANZ_NR;a.equal(why(d),'contador');
});
test('FS_LESEN rechaza F_ANZ_NR distinto del número de fallos',()=>{
 const d=faults(3);d.rows[0].campos.F_ANZ_NR='2';a.equal(why(d),'fallos');
});
test('un resultado sintético no entra por el perfil físico',()=>{
 for(const d of [ident(),faults(1)])a.equal(why({...d,origin:'sintetico'}),'origen');
});
test('el perfil de fábrica no acepta capturas con la forma física',()=>{
 for(const d of [ident(),faults(0),faults(1),faults(3)])
  a.deepEqual(checkResponse(d.job,d),{valid:false,reason:'pendiente-paso-2'});
});
test('reglas de estado por número y todos respetan lugar y valor de cada estado',()=>{
 const d=ident();a.equal(why(d,profile(id,{estado:4})),null);a.equal(why(d,profile(id,{estado:2})),'estado');
 d.statuses.push({set:2,valor:ok});
 a.equal(why(d,profile(id,{estado:'todos'})),null);
 a.equal(why(d,profile(id,{estado:4})),'estado');
 d.statuses[1].valor='NO';a.equal(why(d,profile(id,{estado:'todos'})),'estado');
});
test('contador en cada fallo debe aparecer en todos, nunca fuera y no se presume cero',()=>{
 const p=profile(fs,{contador:'en-cada-fallo'}),d=faults(3);
 delete d.rows[0].campos.F_ANZ_NR;
 for(const r of d.rows.slice(1,4))r.campos.F_ANZ_NR='3';
 a.equal(why(d,p),null);
 d.rows[0].campos.F_ANZ_NR='3';a.equal(why(d,p),'contador');
 delete d.rows[0].campos.F_ANZ_NR;delete d.rows[1].campos.F_ANZ_NR;
 a.equal(why(d,p),'contador');
 const z=faults(0);delete z.rows[0].campos.F_ANZ_NR;a.equal(why(z,p),'contador');
});
test('el identificador debe estar únicamente en el conjunto indicado',()=>{
 const d=ident();d.rows.push(row(1,{ID_BMW_NR:'0123456'}));
 a.equal(why(d),'ident');
});
test('una IDENT física verificada por el validador pero no entregada no abre la ventana de fallos',async()=>{
 const audit=[],called=[],d=ident(),p=profile(id);
 a.equal(why(d,p),null);
 const call=session((u,j)=>{called.push(j);return d},r=>audit.push(r),()=>1000,p);
 await a.rejects(call(unit,id),/Lectura física bloqueada/);
 a.equal(audit.at(-1).verified,true);
 await a.rejects(call(unit,fs),/Identifica primero la DME/);
 a.deepEqual(called,[id]);
});
