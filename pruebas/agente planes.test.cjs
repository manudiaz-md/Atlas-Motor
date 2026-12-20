'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {crearMotor}=require('../escritorio/agente/planes.cjs');
const P='268453',inicio=Date.parse('2026-12-20T12:00:00Z');
const primer={tipo:'borrado-averias',modulo:'motor'},otro={tipo:'servicio',modulo:'cuadro'},vin='WBAAB123456789012';
const seguro=({paso})=>({conectado:true,contacto:true,velocidad:0,tension:13,cargador:true,copia:{verificada:true,mismaSesion:true,modulo:paso.modulo},
 banco:{pieza:false,verificado:false,enBanco:false},cable:'K+DCAN'});
function motor(extra={}){
 let time=inicio;const llamadas=[],registros=[];
 const engine=crearMotor({clock:()=>time,pin:P,readSafety:seguro,
  runStep:x=>{llamadas.push(x);return {esperado:{estado:'ficticio'},observado:{estado:'ficticio'}}},
  audit:x=>registros.push(x),...extra});
 return {engine,llamadas,registros,tiempo:t=>{time=t}};
}
test('propuesta inmutable, validación de pasos cerrada y riesgo de borrado sin reversión',()=>{
 const {engine}=motor(),steps=[{...primer}],p=engine.preparar(steps);steps[0].modulo='cuadro';
 a.equal(engine.estado(p.id).pasos[0].modulo,'motor');a.equal(p.modo,'demo');a.equal(p.estado,'propuesto');
 a.equal(p.siguiente,1);a.equal(Date.parse(p.expira)-Date.parse(p.creado),600000);
 a.match(p.pasos[0].rollback,/No es reversible/);
 a.throws(()=>{p.pasos[0].tipo='codificacion';},TypeError);
 a.throws(()=>engine.preparar([{...primer,comando:'FS_LOESCHEN'}]),/no permitido/);
 for(const x of [{tipo:'codificacion',modulo:'ews'},{tipo:'servicio',modulo:'motor'}, {tipo:'volcar-bin',modulo:'motor'}])
  a.throws(()=>engine.preparar([x]),/no permitido/);
 a.equal(engine.listar().length,1);
});
test('PIN incorrecto se limita tras cinco intentos, sin ejecución ni secreto en historial',async()=>{
 const {engine,tiempo,llamadas,registros}=motor(),p=engine.preparar([primer]);
 for(let i=0;i<5;i++)await a.rejects(engine.aprobar({id:p.id,pin:'999999',alcance:'todo'}),{code:'PIN_INCORRECTO'});
 await a.rejects(engine.aprobar({id:p.id,pin:P,alcance:'todo'}),{code:'PIN_LIMITADO'});
 a.equal(llamadas.length,0);
 tiempo(inicio+60001);
 const out=await engine.aprobar({id:p.id,pin:P,alcance:'todo'});
 a.equal(out.estado,'terminado');a.equal(llamadas.length,1);a.equal(llamadas[0].modo,'demo');
 for(const secret of [P,'999999'])a.ok(!JSON.stringify({out,registros}).includes(secret));
});
test('TTL de propuesta y de cada paso que siga sin aprobar',async()=>{
 const first=motor(),p=first.engine.preparar([primer]);
 first.tiempo(inicio+600000);
 const cad=await first.engine.aprobar({id:p.id,pin:P,alcance:'todo'});
 a.equal(cad.estado,'caducado');a.equal(first.llamadas.length,0);
 const m=motor(),q=m.engine.preparar([primer,otro]);
 const a1=await m.engine.aprobar({id:q.id,pin:P,alcance:'paso'});
 a.equal(a1.estado,'pendiente');a.equal(a1.siguiente,2);a.equal(m.llamadas.length,1);
 m.tiempo(inicio+600001);
 const a2=await m.engine.aprobar({id:q.id,pin:P,alcance:'paso'});
 a.equal(a2.estado,'caducado');a.equal(m.llamadas.length,1);
});
test('alcance paso solo ejecuta el siguiente y requiere aprobación adicional',async()=>{
 const {engine,llamadas}=motor(),p=engine.preparar([primer,otro]);
 const first=await engine.aprobar({id:p.id,pin:P,alcance:'paso'});
 a.deepEqual(first.pasos.map(x=>x.estado),['verificado','pendiente']);
 const last=await engine.aprobar({id:p.id,pin:P,alcance:'paso'});
 a.deepEqual(last.pasos.map(x=>x.estado),['verificado','verificado']);a.equal(last.estado,'terminado');a.equal(last.siguiente,null);
 a.deepEqual(llamadas.map(x=>x.indice),[1,2]);
});
test('desconexión, movimiento, ausencia de contacto, bajo voltaje, cable y copias incorrectas bloquean',async()=>{
 const casos=[
  [{conectado:false},/desconectado/],[{modo:'real'},/desconectado/],[{velocidad:1},/cero/],[{velocidad:'0'},/cero/],
  [{contacto:false},/contacto/],[{tension:12.9},/13,0/],[{cargador:false},/cargador/],[{cable:'otro'},/K\+DCAN/],
  [{copia:{verificada:true,mismaSesion:false,modulo:'motor'}},/sesión/],
  [{copia:{verificada:true,mismaSesion:true,modulo:'cuadro'}},/copia/],
  [{banco:{pieza:true,enBanco:false,verificado:false}},/banco/]
 ];
 for(const [delta,rx] of casos){
  const {engine,llamadas}=motor({readSafety:x=>({...seguro(x),...delta})}),p=engine.preparar([primer]);
  const result=await engine.aprobar({id:p.id,pin:P,alcance:'todo'});
  a.equal(result.estado,'bloqueado');a.match(result.razon,rx);a.equal(llamadas.length,0);
 }
});
test('si hay pieza deja simular antes en banco o con prueba de banco ya verificada',async()=>{
 for(const b of [{pieza:true,enBanco:true,verificado:false},{pieza:true,enBanco:false,verificado:true}]){
  const {engine,llamadas}=motor({readSafety:x=>({...seguro(x),banco:b})}),p=engine.preparar([primer]);
  a.equal((await engine.aprobar({id:p.id,pin:P,alcance:'todo'})).estado,'terminado');a.equal(llamadas.length,1);
 }
});
test('dos pasos: al error, lectura ausente o diferencia, se detiene el segundo y no guarda valores',async()=>{
 for(const outcome of [()=>{throw Error(P+' '+vin)},()=>({esperado:'ok'}),()=>({esperado:{x:1},observado:{x:2}})]){
  let llamadas=0;
  const {engine,registros}=motor({runStep:x=>{llamadas++;a.equal(x.modo,'demo');return outcome();}}),p=engine.preparar([primer,otro]);
  const out=await engine.aprobar({id:p.id,pin:P,alcance:'todo'});
  a.equal(out.estado,'bloqueado');a.deepEqual(out.pasos.map(x=>x.estado),['error','pendiente']);
  a.equal(llamadas,1);
  a.ok(!JSON.stringify({out,registros}).includes(P));a.ok(!JSON.stringify({out,registros}).includes(vin));
 }
});
test('cada paso relee condiciones y un fallo de registro evita o detiene ejecución',async()=>{
 const {engine,llamadas}=motor({readSafety:x=>({...seguro(x),velocidad:x.indice===1?0:4})}),p=engine.preparar([primer,otro]);
 const result=await engine.aprobar({id:p.id,pin:P,alcance:'todo'});
 a.equal(llamadas.length,1);a.equal(result.estado,'bloqueado');a.deepEqual(result.pasos.map(x=>x.estado),['verificado','error']);
 const w=motor({audit:()=>{throw Error('registro '+vin)}}),q=w.engine.preparar([primer]);
 const r=await w.engine.aprobar({id:q.id,pin:P,alcance:'todo'});
 a.equal(w.llamadas.length,0);a.equal(r.estado,'bloqueado');a.match(r.razon,/registro/);a.ok(!JSON.stringify(r).includes(vin));
});
test('sin PIN de inicio no se aprueba; sin ejecutor no se confirma una lectura',async()=>{
 a.throws(()=>crearMotor({pin:P+'\n'}),{code:'PIN_CONFIG'});
 const x=crearMotor({readSafety:seguro}),p=x.preparar([primer]);
 await a.rejects(x.aprobar({id:p.id,pin:P,alcance:'todo'}),{code:'PIN_NO_CONFIGURADO'});
 const y=crearMotor({pin:P,readSafety:seguro}),q=y.preparar([primer]);
 a.match((await y.aprobar({id:q.id,pin:P,alcance:'todo'})).razon,/ejecutor simulado/);
});
