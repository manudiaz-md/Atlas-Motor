'use strict';
const { bastidorFicticio } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict');
const {crearMotor}=require('../agente/planes.cjs');
const P='268453',inicio=Date.parse('2026-12-20T12:00:00Z');
const primer={tipo:'borrado-averias',modulo:'motor'},otro={tipo:'servicio',modulo:'cuadro'},vin=bastidorFicticio;
const seguro=({paso})=>({conectado:true,contacto:true,velocidad:0,tension:13,cargador:true,temperatura:80,averiaCritica:false,puerto:'COM1',enchufado:true,sinSuspension:true,copia:{verificada:true,mismaSesion:true,modulo:paso.modulo},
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
 for(const x of [{tipo:'codificacion',modulo:'ews'},{tipo:'servicio',modulo:'motor'}, {tipo:'volcar-bin',modulo:'motor'},{tipo:['actuador'],modulo:'motor'}])
  a.throws(()=>engine.preparar([x]),/no permitido/);
 a.equal(engine.listar().length,1);
});
test('PIN incorrecto activa la primera espera y el PIN correcto no borra el acumulado',async()=>{
 const {engine,tiempo,llamadas,registros}=motor(),p=engine.preparar([primer]);
 await a.rejects(engine.aprobar({id:p.id,pin:'999999',alcance:'todo'}),{code:'pin-incorrecto',retryAfterMs:60000});
 await a.rejects(engine.aprobar({id:p.id,pin:P,alcance:'todo'}),{code:'pin-en-espera',retryAfterMs:60000});
 a.equal(llamadas.length,0);
 tiempo(inicio+60001);
 const out=await engine.aprobar({id:p.id,pin:P,alcance:'todo'});
 a.equal(out.estado,'terminado');a.equal(llamadas.length,1);a.equal(llamadas[0].modo,'demo');
 a.equal(engine.pinEstado().fallos,1);
 for(const secret of [P,'999999'])a.ok(!JSON.stringify({out,registros}).includes(secret));
});
test('nueve esperas se duplican; intentos en espera no cuentan y diez fallos invalidan toda propuesta pendiente',async()=>{
 const {engine,tiempo,llamadas,registros}=motor(),parcial=engine.preparar([primer,otro]);
 await engine.aprobar({id:parcial.id,pin:P,alcance:'paso'});
 let ahora=inicio;
 for(let i=0;i<9;i++){
  const espera=60000*2**i,fin=ahora+espera;
  await a.rejects(engine.aprobar({id:'no-existe',pin:'999999',alcance:'todo'}),
   {code:'pin-incorrecto',retryAt:fin,retryAfterMs:espera});
  for(const pin of [P,'999999']){
   await a.rejects(engine.aprobar({id:'otra',pin,alcance:'paso'}),
    {code:'pin-en-espera',retryAt:fin,retryAfterMs:espera});
  }
  a.deepEqual(engine.pinEstado(),{fallos:i+1,bloqueado:true,permanente:false,retryAt:fin,retryAfterMs:espera});
  tiempo(fin-1);
  await a.rejects(engine.aprobar({id:parcial.id,pin:P,alcance:'paso'}),{code:'pin-en-espera',retryAfterMs:1});
  tiempo(ahora=fin);
  a.equal(engine.pinEstado().bloqueado,false);
 }
 const noAprobada=engine.preparar([primer]),parcialVigente=engine.preparar([primer,otro]);
 await engine.aprobar({id:parcialVigente.id,pin:P,alcance:'paso'});
 await a.rejects(engine.aprobar({id:noAprobada.id,pin:'999999',alcance:'todo'}),{code:'pin-deshabilitado',retryAt:null,retryAfterMs:0});
 a.deepEqual(engine.pinEstado(),{fallos:10,bloqueado:true,permanente:true,retryAt:null,retryAfterMs:0});
 a.deepEqual(engine.estado(parcialVigente.id).pasos.map(x=>x.estado),['verificado','invalidado']);
 a.equal(engine.estado(noAprobada.id).estado,'bloqueado');
 tiempo(ahora+86400000);
 await a.rejects(engine.aprobar({id:noAprobada.id,pin:P,alcance:'todo'}),{code:'pin-deshabilitado'});
 await a.rejects(engine.aprobar(null),{code:'pin-deshabilitado'});
 a.throws(()=>engine.preparar([primer]),{code:'pin-deshabilitado'});
 a.equal(llamadas.length,2);
 a.ok(!JSON.stringify({planes:engine.listar(),pin:engine.pinEstado(),registros}).includes(P));
 a.equal(motor().engine.pinEstado().permanente,false);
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
 for(const invalido of ['12345','１２３４５６','1234567890123',123456])a.throws(()=>crearMotor({pin:invalido}),{code:'PIN_CONFIG'});
 a.doesNotThrow(()=>crearMotor({pin:'000001234567'}));
 const x=crearMotor({readSafety:seguro}),p=x.preparar([primer]);
 await a.rejects(x.aprobar({id:p.id,pin:P,alcance:'todo'}),{code:'PIN_NO_CONFIGURADO'});
 const y=crearMotor({pin:P,readSafety:seguro}),q=y.preparar([primer]);
 a.match((await y.aprobar({id:q.id,pin:P,alcance:'todo'})).razon,/ejecutor simulado/);
});

test('temperatura de fixture, averia critica, COM1 y condiciones de equipo se comprueban antes de cada bloque',async()=>{
 for(const [delta,rx] of [[{temperatura:undefined},/temperatura/],[{temperatura:111},/temperatura/],[{averiaCritica:true},/cr.ticas/],[{averiaCritica:undefined},/cr.ticas/],[{puerto:'COM5'},/COM1/],[{enchufado:false},/enchufado/],[{sinSuspension:false},/suspensi.n/]]){
  const m=motor({readSafety:x=>({...seguro(x),...delta})}),p=m.engine.preparar([primer]);
  const out=await m.engine.aprobar({id:p.id,pin:P,alcance:'todo'});a.equal(out.estado,'bloqueado');a.match(out.razon,rx);a.equal(m.llamadas.length,0);
 }
});
test('caida detectada tras el primer bloque impide ejecutar el siguiente',async()=>{
 const fases=[],m=motor({readSafety:x=>{fases.push(x.fase+':'+x.indice);return {...seguro(x),tension:x.fase==='despues'?12.8:13.4};}}),p=m.engine.preparar([primer,otro]);
 const out=await m.engine.aprobar({id:p.id,pin:P,alcance:'todo'});a.equal(out.estado,'bloqueado');a.match(out.razon,/13,0/);
 a.deepEqual(out.pasos.map(x=>x.estado),['verificado','pendiente']);a.deepEqual(fases,['antes:1','despues:1']);a.deepEqual(m.llamadas.map(x=>x.indice),[1]);
});
test('actuador y vuelta atras son simulados, con referencia acotada y sin secretos en la auditoria',async()=>{
 const m=motor(),version='version-demo-01',base={tipo:'vuelta-atras',modulo:'motor'};
 for(const paso of [base,{...base,version:'../../path'},{...base,version:vin},{...base,version,archivo:'mapa.bin'},{tipo:'actuador',modulo:'airbag'}])
  a.throws(()=>m.engine.preparar([paso]),/no permitido/);
 const p=m.engine.preparar([{tipo:'actuador',modulo:'motor'},{...base,version}]);
 a.equal(m.llamadas.length,0);
 const out=await m.engine.aprobar({id:p.id,pin:P,alcance:'todo'});a.equal(out.estado,'terminado');
 a.deepEqual(m.llamadas.map(x=>[x.modo,x.paso.tipo,x.paso.version]),[['demo','actuador',undefined],['demo','vuelta-atras',version]]);
 a.ok(!JSON.stringify(m.registros).includes(version));
});

test('un plan con codificación de dos módulos rechaza todo y relee el siguiente entre aprobaciones', async () => {
 const llamadas=[];
 const {engine}=motor({
  runStep:({paso})=>{llamadas.push('ensayo '+paso.modulo);return {esperado:{estado:1},observado:{estado:1}};},
  actualizarCopia:({modo,paso})=>{a.equal(modo,'demo');llamadas.push('copia '+paso.modulo);return true;}
 });
 const plan=engine.preparar([{tipo:'codificacion',modulo:'cuadro'},{tipo:'codificacion',modulo:'luces'}]);
 a.equal(plan.aprobacionPorModulo,true);
 await a.rejects(engine.aprobar({id:plan.id,pin:P,alcance:'todo'}),{code:'APROBACION_POR_MODULO',status:409});
 a.deepEqual(llamadas,[]);
 const first=await engine.aprobar({id:plan.id,pin:P,alcance:'paso'});
 a.equal(first.estado,'pendiente');
 a.deepEqual(llamadas,['ensayo cuadro','copia luces']);
 await a.rejects(engine.aprobar({id:plan.id,pin:P,alcance:'todo'}),{code:'APROBACION_POR_MODULO'});
 a.equal((await engine.aprobar({id:plan.id,pin:P,alcance:'paso'})).estado,'terminado');
 a.deepEqual(llamadas,['ensayo cuadro','copia luces','ensayo luces']);
});
test('el fallo de copia fresca impide ejecutar el siguiente módulo', async () => {
 const {engine,llamadas}=motor({actualizarCopia:()=>false});
 const p=engine.preparar([{tipo:'codificacion',modulo:'cuadro'},{tipo:'codificacion',modulo:'luces'}]);
 const r=await engine.aprobar({id:p.id,pin:P,alcance:'paso'});
 a.equal(r.estado,'bloqueado');
 a.match(r.razon,/copia nueva/);
 a.equal(llamadas.length,1);
});
