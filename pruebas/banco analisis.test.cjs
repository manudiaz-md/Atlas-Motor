'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const t=require('../paginas/banco-analisis.js');
const meta={combustible:'gasolina 98',entorno:'rodillos',sha256:'b'.repeat(64)};
test('protocolos fijos: demos deterministas y ventanas medidas (no potencia)',()=>{
 a.deepEqual(Object.keys(t.PROTOCOLOS),['ralenti','crucero90','crucero120','aceleracion','frio']);
 for(const [p,min] of Object.entries({ralenti:120,crucero90:30,crucero120:30,aceleracion:10,frio:10})){
  const csv=t.demo(p),r=t.analizar(csv,p,meta);
  a.equal(csv,t.demo(p));a.equal(r.segmento.valido,true);a.ok(r.segmento.duracionS>=min);
  a.equal(r.frecuenciaHz,1);a.equal(r.condiciones.sha256,meta.sha256);
  a.equal(r.serie[0].t,0);a.equal(r.muestras,r.serie.length);a.equal(r.metricas.potencia,undefined);
 }
});
test('formato de escritorio: unidades en segunda fila y decimal español',()=>{
 const rows=Array.from({length:122},(_,i)=>[i,'715,5',0,87,'13,6'].join(';'));
 const r=t.analizar(['Tiempo;Régimen del motor;Velocidad;Temperatura de motor;Tensión','s;rpm;km/h;°C;V',...rows].join('\r\n'),'ralenti');
 a.equal(r.segmento.valido,true);a.equal(r.duracionS,121);a.equal(r.metricas.rpmMedia,715.5);
 a.equal(r.metricas.tensionMedia,13.6);a.equal(r.metricas.temperaturaInicial,87);
 a.match(r.avisos.join('\n'),/ausencia de averías/);
});
test('alias ASCII, unidades explícitas y huecos sin rellenar',()=>{
 const csv='time s,RPM,speed_kmh,coolant_c,battery_v,comentario\n0,750,0,85,13.2,"texto, ignorado"\n0.5,,0,86,13.3,"línea\nadicional"\n2,760,0,87,13.5,ok';
 const r=t.analizar(csv,'ralenti');a.equal(r.frecuenciaHz,1);a.equal(r.serie[1].rpm,null);
 a.equal(r.metricas.rpmMedia,755);a.equal(r.segmento.valido,false);
 a.deepEqual(Object.keys(r.serie[1]),['t','rpm','velocidad','temperatura','tension']);
 a.doesNotMatch(JSON.stringify(r),/ignorado|adicional/);
});
test('rechaza muestreo fuera de orden y no acredita datos de unidad desconocida',()=>{
 a.throws(()=>t.analizar('Tiempo;RPM\ns;rpm\n0;750\n0;751','ralenti'),/sin duplicados/);
 a.throws(()=>t.analizar('Tiempo;RPM\n0;750\n1;751','ralenti'),/unidad de tiempo/);
 a.throws(()=>t.analizar('Tiempo [s];RPM\nms;rpm\n0;750\n1;751','ralenti'),/unidad de tiempo/);
 const r=t.analizar('Tiempo [s];Régimen del motor\n0;750\n1;900','ralenti');
 a.equal(r.serie[0].rpm,null);a.equal(r.metricas.rpmMedia,null);
});
test('un hueco temporal no se cuenta como ralentí continuo',()=>{
 const header='Tiempo;RPM;Velocidad;Temperatura;Tensión\ns;rpm;km/h;°C;V';
 const row=i=>[i,750,0,85,13.5].join(';');
 const rows=Array.from({length:150},(_,i)=>row(i<75?i:i+60));
 const r=t.analizar([header,...rows].join('\n'),'ralenti');
 a.equal(r.segmento.valido,false);a.match(r.avisos.join(' '),/huecos/);
 a.equal(r.frecuenciaHz,0.713);
});
test('aceleración no acreditada en vía pública, sin marcha o con pedal insuficiente',()=>{
 const csv=t.demo('aceleracion');
 a.equal(t.analizar(csv,'aceleracion',{entorno:'vía pública'}).segmento.valido,false);
 const noGear=csv.trim().split('\r\n').map(l=>l.split(';').filter((_,j)=>j!==6).join(';')).join('\n');
 a.match(t.analizar(noGear,'aceleracion',meta).avisos.join(' '),/falta telemetría/);
 const low=csv.replace(/;98;3;0/g,';89;3;0');
 a.equal(t.analizar(low,'aceleracion',meta).segmento.valido,false);
 a.equal(t.analizar(csv,'aceleracion',{entorno:'circuito'}).segmento.valido,true);
});
test('comparación B − A: condiciones distintas se señalan y no se presume la huella',()=>{
 const csv=t.demo('ralenti'),first=t.analizar(csv,'ralenti',meta);
 const hot=t.analizar(csv.replace(/;88;13.4/g,';95;14.1'),'ralenti',{...meta,combustible:'gasolina 95',sha256:'a'.repeat(64)});
 const changed=t.comparar(first,hot);
 a.equal(changed.comparables,false);a.equal(changed.diferencias.temperaturaInicial,7);a.equal(changed.diferencias.tensionMedia,0.7);
 a.match(changed.avisos.join(' '),/combustible/);a.match(changed.avisos.join(' '),/huellas declaradas son distintas/);
 a.equal(t.comparar(first,first).comparables,true);
 a.equal(t.comparar(first,t.analizar(t.demo('crucero90'),'crucero90',meta)).comparables,false);
 const clean=t.analizar(csv,'ralenti',{...meta,sha256:'incompleta'});
 a.equal(clean.condiciones.sha256,null);a.match(clean.avisos.join(' '),/Sin huella/);
});

test('equivale el nombre completo del entorno controlado, sin aceptar nombres ambiguos',()=>{
 const csv=t.demo('aceleracion');
 for(const [input,canonical] of [['Banco de rodillos','rodillos'],['Circuito cerrado','circuito']]){
  const r=t.analizar(csv,'aceleracion',{entorno:input});
  a.equal(r.condiciones.entorno,canonical);
  a.equal(r.segmento.valido,true);
 }
 a.equal(t.analizar(csv,'aceleracion',{entorno:'carretera junto al circuito'}).segmento.valido,false);
});
