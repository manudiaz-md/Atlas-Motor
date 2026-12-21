'use strict';
const { bastidorFicticio } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict');
const {crearVirtual,FORMATO}=require('../agente/virtual.cjs');
const reloj=()=>Date.parse('2026-12-20T12:00:00Z'),sha='a'.repeat(64),vin=bastidorFicticio;
const lectura=(x,tiempos=[0,1,2])=>({muestras:x.map((valor,i)=>({t:tiempos[i],valor}))});
function ejemplo(){
 return {formato:FORMATO,origen:'aportado',modulos:{motor:{ident:{variante:'MS430DS0',numeroBMW:'0123456'},
  averias:[{codigo:'P0123',presente:true,frecuencia:3},{codigo:42}],canales:{rpm:lectura([750,800,860])}}},
  copias:[{modulo:'motor',sha256:sha,fecha:'2026-12-20T11:00:00Z',variante:'MS430DS0'}]};
}
test('carga y retira una captura aportada, no verificada, sin persistir ni mutar la entrada',()=>{
 const v=crearVirtual({clock:reloj}),input=ejemplo(),r=v.cargar(input);
 a.equal(r.origen,'aportado');a.equal(r.verificada,false);a.equal(r.disponible,true);a.match(r.procedencia,/sin verificación/);
 input.modulos.motor.ident.numeroBMW='1234567';
 a.equal(v.leer('ident','motor').datos.numeroBMW,'0123456');
 a.throws(()=>{r.modulos[0].modulo='otro'},TypeError);
 a.equal(v.quitar().disponible,false);a.equal(v.leer('ident','motor').datos,null);
});
test('series por defecto agregadas; proyección detallada solo explícita, sin rutas ni bytes',()=>{
 const v=crearVirtual({clock:reloj});v.cargar(ejemplo());
 const {datos}=v.leer('canales','motor');
 a.deepEqual(datos.rpm,{unidad:'rpm',muestras:3,desde:0,hasta:2,min:750,max:860,mediana:800,cambio:110,hz:1});
 a.ok(!Object.hasOwn(datos.rpm,'serie'));
 a.equal(v.leer('canales','motor',{soloResumen:false}).datos.rpm.serie.length,3);
 a.deepEqual(v.leer('averias','motor').datos,{total:2,presentes:1,noPresentesDeclarados:0,sinDatoPresencia:1});
 a.equal(v.leer('averias','motor',{soloResumen:false}).datos[0].codigo,'P0123');
 a.deepEqual(v.versiones().copias,[{modulo:'motor',sha256:sha,integridadVerificada:false,fecha:'2026-12-20T11:00:00.000Z',variante:'MS430DS0'}]);
 a.throws(()=>v.leer('contenido','motor'),{code:'CONSULTA_NO_VALIDA'});
 a.throws(()=>v.leer('ident','ews'),{code:'MODULO_NO_VALIDO'});
});
test('rechaza VIN, rutas, campos libres, módulos no permitidos y datos de captura inválidos sin eco',()=>{
 const v=crearVirtual({clock:reloj});v.cargar(ejemplo());
 const cambios=[
  s=>s.modulos.motor.ident.vin=vin,
  s=>s.modulos.motor.ident.variante=vin,
  s=>s.modulos.motor.averias[0].textoLibre=vin,
  s=>s.modulos.motor.averias[0].codigo=vin,
  s=>s.modulos.ews={ident:{variante:'EWS3'}},
  s=>s.copias[0].archivo='C:\\Temp\\capture.bin',
  s=>s.copias[0].datos=[1,2,3],
  s=>s.copias[0].sha256=vin,
  s=>s.copias[0].fecha='2026-02-31T12:00:00Z',
  s=>s.modulos.motor.canales.rpm.unidad='km',
  s=>s.modulos.motor.canales.rpm.muestras[1].t=0,
  s=>s.modulos.motor.canales.rpm.muestras[1].valor=Infinity,
  s=>s.modulos.motor.canales.no_observado=lectura([1,2,3]),
  s=>s.origen='verificado'
 ];
 for(const mutate of cambios){
  const s=ejemplo();mutate(s);
  a.throws(()=>v.cargar(s),e=>e.code==='CAPTURA_NO_VALIDA'&&!e.message.includes(vin));
 }
 a.equal(v.resumen().disponible,true);a.ok(!JSON.stringify(v.resumen()).includes(vin));
 a.throws(()=>v.cargar('C:\\Temp\\captura.json'),{code:'CAPTURA_NO_VALIDA'});
});
test('falta de pares exactos y de canales se comunica; octanaje solo si se aporta',()=>{
 const v=crearVirtual({clock:reloj}),s=ejemplo();
 s.modulos.motor.canales.vanosAdmisionConsigna=lectura([30,31,32]);
 s.modulos.motor.canales.vanosAdmisionReal=lectura([10,11,12],[0.2,1.2,2.2]);
 v.cargar(s);let salud=v.salud();
 a.ok(salud.faltantes.includes('vanos-admision'));a.equal(salud.octanaje,null);a.match(salud.avisoOctanaje,/no se estima/);
 s.modulos.motor.canales.octanaje=lectura([95,95,95]);
 v.cargar(s);salud=v.salud();a.equal(salud.octanaje.mediana,95);a.equal(salud.octanaje.estado,'aportado');
 a.match(salud.avisoOctanaje,/no se ha verificado/);
});

test('huecos largos no acreditan una tendencia sostenida entre puntos aislados',()=>{
 const v=crearVirtual({clock:reloj}),s=ejemplo(),c=s.modulos.motor.canales;
 c.rpm=lectura([1600,1640,1720,1700],[0,60,120,600]);
 c.velocidad=lectura([35,35,40,40],[0,60,120,600]);
 c.refrigerante=lectura([65,68,70,72],[0,60,120,600]);
 c.vanosAdmisionConsigna=lectura([30,31,32],[0,1,25]);
 c.vanosAdmisionReal=lectura([10,11,12],[0,1,25]);
 v.cargar(s);
 a.ok(v.salud().faltantes.includes('vanos-admision'));
 a.ok(v.salud().faltantes.includes('temperatura'));
});
test('las tres hipótesis ficticias activan criterios diferenciados sin diagnóstico real',()=>{
 const v=crearVirtual({clock:reloj});
 const c=v.casos();a.deepEqual(c.map(x=>x.id),['vanos','toma-aire','termostato']);
 for(const [id,target] of [['vanos','vanos-admision'],['toma-aire','mezcla-ralenti'],['termostato','temperatura']]){
  const r=v.ejecutarCaso(id);
  a.equal(r.origen,'simulado');a.equal(r.verificada,false);a.equal(r.resumen.caso,id);a.ok(r.criterio);
  a.deepEqual(r.salud.indicadores.filter(x=>x.estado==='indicio').map(x=>x.id),[target]);
  a.match(r.salud.nota,/No confirman/);
  a.equal(r.salud.octanaje,null);
 }
 a.throws(()=>v.ejecutarCaso('otro'),{code:'CASO_NO_VALIDO'});
});
