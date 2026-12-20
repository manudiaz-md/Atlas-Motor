'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const m=require('../escritorio/codificacion-simulada.cjs');
const orden={entorno:'simulado',formato:'FA',modelo:'E46-DEMO',caja:'automática',opciones:['LAB-CONFORT']};
const f=(modulo,hex)=>({modulo,bytes:Buffer.from(hex,'hex'),origen:'simulado',completa:true});
const refs=[f('LAB-CUADRO-ORIG','fac1040a'),f('LAB-DSC-ORIG','fad9010a')];
const donor=[f('LAB-GM5','fa910000'),f('LAB-LCM','fa524000')];
const opts={origen:'simulado',confirmado:true,voltaje:13,cargador:true};
test('el ejemplo binario es ficticio y coincide con dos patrones independientes conocidos',()=>{
 a.equal(m.verificaOriginales(orden,refs).valido,true);
 a.equal(m.calcula(orden,'LAB-GM5').bytes.toString('hex'),'fa910800');
 a.equal(m.calcula(orden,'LAB-LCM').bytes.toString('hex'),'fa520200');
 a.throws(()=>m.calcula({...orden,entorno:'fisico'},'LAB-GM5'),/demostración/);
 a.throws(()=>m.calcula(orden,'EWS'),/no admitida/);
});
test('un byte distinto, una captura parcial o un módulo faltante bloquean el ensayo de escritura',()=>{
 let r=[refs[0],f('LAB-DSC-ORIG','fad9010d')];
 a.deepEqual(m.verificaOriginales(orden,r).detalle[1].cambios,[{indice:3,antes:13,despues:10}]);
 a.equal(m.verificaOriginales(orden,[refs[0]]).valido,false);
 a.equal(m.verificaOriginales(orden,[refs[0],{...refs[1],completa:false}]).valido,false);
 const s=m.sesionSimulada({orden,referencias:r,donantes:donor});
 a.throws(()=>s.aplicar('LAB-GM5',{...opts,copia:s.guardar('LAB-GM5')}),/comparación/);
});
test('aplicar y restaurar exige copia de la misma sesión, módulo y estado y confirmación con cargador',()=>{
 const s=m.sesionSimulada({orden,referencias:refs,donantes:donor}),other=m.sesionSimulada({orden,referencias:refs,donantes:donor});
 const id='LAB-GM5',copia=s.guardar(id),backup=s.leer(id);
 for(const wrong of [undefined,s.guardar('LAB-LCM'),other.guardar(id)])a.throws(()=>s.aplicar(id,{...opts,copia:wrong}),/copia/);
 a.throws(()=>s.aplicar(id,{...opts,copia,voltaje:12.9}),/13,0/);
 a.throws(()=>s.aplicar(id,{...opts,copia,cargador:false}),/cargador/);
 a.equal(s.aplicar(id,{...opts,copia}).despues.toString('hex'),'fa910800');
 a.throws(()=>s.aplicar(id,{...opts,copia}),/copia/);
 a.deepEqual(s.restaurar(id,{...opts,copia}).despues,backup);
});
test('la conversión ficticia a manual solo afecta los dos módulos de demostración previstos',()=>{
 const p=m.candidatoManual(orden);
 a.equal(p.antes.caja,'automática');a.equal(p.despues.caja,'manual');
 a.deepEqual(p.modulos.map(x=>x.modulo),['LAB-CUADRO-ORIG','LAB-DSC-ORIG']);
 a.ok(p.modulos.every(x=>x.cambios[0].indice===3));
});
