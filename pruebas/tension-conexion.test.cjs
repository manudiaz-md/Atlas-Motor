'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const {crearSesionTension, fichaTensionDme, leerRespuestaDme, lectura, programacion}=require('../escritorio/voltaje.cjs');
const start=require('../app/iniciar.cjs');
const real = require('../escritorio/catalogo-rev6.cjs').modules;
const accion = {id:'senal-tension',tipo:'datos en vivo',trabajo:'STATUS_UBATT',args:'',ficha:{origen:'Job-Info'},campos:[{clave:'STAT_UBATT_WERT',alias:'STATUS_UBATT_WERT',unidadCampo:'STAT_UBATT_EINH'}]};
const catalog = {motor:{sgbd:'MS430DS0',acciones:{'senal-tension':accion}}};
const respuesta=(voltios, unidad='V', status='OKAY')=>({
  unit:'MS430DS0',job:accion.trabajo,exit:0,error:0,complete:true,lastSet:1,
  statuses:[{set:1,valor:status}],
  rows:[{set:0,campos:{}},{set:1,campos:{JOB_STATUS:status,STAT_UBATT_WERT:voltios,STAT_UBATT_EINH:unidad}}]
});

test('#25 la DME conserva una tensión válida cuando el otro campo está vacío',()=>{
  const f=fichaTensionDme(catalog);
  for(const [principal,alternativo,esperado] of [
    ['12,40','',12.4],['  ','12.4',12.4],['','',null],['12.4','error',null],
    ['12.4','13',null],['12.4',null,null],
  ]){
    const r=respuesta(principal);
    r.rows[1].campos.STATUS_UBATT_WERT=alternativo;
    assert.deepEqual(leerRespuestaDme(r,f),{contacto:true,tension:esperado===null?null:{valor:esperado,origen:'dme'}});
  }
});

test('solo una ficha de tensión válida y una respuesta en voltios dan un dato DME',async()=>{
  assert.deepEqual(fichaTensionDme(real),fichaTensionDme(catalog));
  assert.deepEqual(require('../escritorio/catalogo-rev6.cjs').physicalAction('motor','senal-tension'),
    { sgbd:'MS430DS0',hash:require('../escritorio/config.cjs').sgbd.variantes.MS430DS0,job:'STATUS_UBATT',args:'' });
  for (const cambia of [{trabajo:'STATUS_TEST'}, {args:'1'}, {campos:[{...accion.campos[0],alias:'OTRO'}]}]) {
    const inseguro=structuredClone(catalog);
    Object.assign(inseguro.motor.acciones['senal-tension'],cambia);
    assert.equal(fichaTensionDme(inseguro),null);
  }
  const s=crearSesionTension();
  const f=fichaTensionDme(catalog);
  assert.deepEqual(leerRespuestaDme(respuesta('12,2'),f),{contacto:true,tension:{valor:12.2,origen:'dme'}});
  assert.deepEqual(leerRespuestaDme(respuesta('12.2','mV'),f),{contacto:true,tension:null});
  assert.deepEqual(leerRespuestaDme(respuesta('12200',' mV '),f),{contacto:true,tension:{valor:12.2,origen:'dme'}});
  for (const n of [6,18]) assert.deepEqual(leerRespuestaDme(respuesta(String(n)),f),{contacto:true,tension:{valor:n,origen:'dme'}});
  for (const n of ['5.99','18.01']) assert.deepEqual(leerRespuestaDme(respuesta(n),f),{contacto:true,tension:null});
  assert.deepEqual(leerRespuestaDme(respuesta('12.2','unidades'),f),{contacto:true,tension:null});
  const alias = respuesta(' 12,20 ', ' Volt ');
  delete alias.rows[1].campos.STAT_UBATT_WERT;
  alias.rows[0].campos.STATUS_UBATT_WERT='12.2';
  assert.deepEqual(leerRespuestaDme(alias,f),{contacto:true,tension:{valor:12.2,origen:'dme'}});
  alias.rows[1].campos.STAT_UBATT_WERT=' 12,20 ';
  assert.deepEqual(leerRespuestaDme(alias,f),{contacto:true,tension:{valor:12.2,origen:'dme'}});
  alias.rows[0].campos.STAT_UBATT_EINH='mV';
  assert.deepEqual(leerRespuestaDme(alias,f),{contacto:true,tension:null});
  delete alias.rows[0].campos.STAT_UBATT_EINH;
  alias.rows[0].campos.STATUS_UBATT_WERT='13.2';
  assert.deepEqual(leerRespuestaDme(alias,f),{contacto:true,tension:null});
  assert.deepEqual(leerRespuestaDme(respuesta('1.407600E+001'),f),{contacto:true,tension:{valor:14.076,origen:'dme'}});
  assert.deepEqual(leerRespuestaDme(respuesta('0.000000E+000'),f),{contacto:true,tension:null});
  assert.deepEqual(leerRespuestaDme(respuesta('13.2abc'),f),{contacto:true,tension:null});
  assert.equal(leerRespuestaDme(respuesta('13.2','V','ERROR'),f),null);
  assert.equal(leerRespuestaDme({...respuesta('13.2'),origin:'sintetico'},f),null);
  assert.deepEqual(s.observar('A',{origen:'estado-ubatt',valor:14}),{valor:null,origen:'desconocida'});
  assert.equal(lectura(12.19),false);assert.equal(lectura(12.2),true);
  assert.equal(programacion(12.9,true),false);assert.equal(programacion(13,false),false);
  assert.equal(programacion(13,true),true);
});

test('la tensión manual es una por cable/sesión; una medición acreditada prevalece incluso por debajo',()=>{
  const s=crearSesionTension();
  assert.equal(s.declarar(13).status,409);
  s.observar('A',null);
  assert.deepEqual(s.declarar(14),{tension:{valor:14,origen:'manual'}});
  assert.equal(s.declarar(15).status,409);
  assert.deepEqual(s.observar('A',{origen:'dme',valor:11.5}),{valor:11.5,origen:'dme'});
  assert.deepEqual(s.observar('B',null),{valor:null,origen:'desconocida'});
  assert.equal(s.declarar(12.2).tension.valor,12.2);
  assert.deepEqual(s.observar(null,null),{valor:null,origen:'desconocida'});
  assert.deepEqual(s.observar('B',null),{valor:null,origen:'desconocida'});
  assert.equal(s.declarar(Infinity).status,400);
});

test('HTTP de TITÁN: la tensión es solo un dato; ni leer ni borrar la miden ni la exigen',async t=>{
  const temp=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(temp,'titan-tension-'));
  let id='A', muestra=null, reloj=30000, sondas=0;
  const seen=[];
  const server=start({root,store:{},catalog,clock:()=>reloj,readState:async()=>[{k:id?0:null,idK:id},true],
    runCatalog:async(m,a)=>{assert.deepEqual([m,a],['motor','senal-tension']);sondas++;return muestra;},
    workshop:{async action(data){seen.push(data.tension);return {modo:'fisico',...(data.tension===13.1?{identidad:{pieza:'1234567'}}:{})};}}});
  if(!server.listening)await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');server.close();await done;
    if(path.dirname(root)===temp&&path.basename(root).startsWith('titan-tension-')) fs.rmSync(root,{recursive:true,force:true});
  });
  const url='http://127.0.0.1:'+server.address().port;
  const html=await (await fetch(url)).text();
  const key=html.match(/data-session="([a-f0-9]{64})"/)?.[1]??html.match(/[a-f0-9]{64}/)?.[0];
  const post=async(route,data)=>{
    const r=await fetch(url+route,{method:'POST',headers:{Origin:url,'X-Session':key,
      ...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):''});
    return [r.status,await r.json()];
  };
  const idMotor={modo:'fisico',modulo:'motor',accion:'identificar',tension:29,confirmado:true,destino:'coche'};
  const borrar={...idMotor,accion:'borrar-averias'};
  // Ni leer ni borrar gastan una consulta en medir la tensión, ni se paran por ella.
  assert.equal((await post('/dme/ident',idMotor))[0],200);
  assert.equal((await post('/taller/accion',borrar))[0],200);
  assert.equal(seen.length,2);assert.equal(sondas,0);
  assert.deepEqual((await post('/estado'))[1].tension,{valor:null,origen:'desconocida'});
  assert.deepEqual((await post('/tension/manual',{valor:13.1}))[1].tension,{valor:13.1,origen:'manual'});
  assert.equal((await post('/tension/manual',{valor:14}))[0],409);
  reloj+=10001;muestra=respuesta('11.9');
  muestra.rows[1].campos.STATUS_UBATT_WERT='';
  await post('/tension/medir',{destino:'coche'});
  assert.equal(sondas,2);
  assert.equal((await post('/taller/accion',borrar))[0],200);
  assert.deepEqual((await post('/estado'))[1].tension,{valor:11.9,origen:'dme'});
  assert.equal((await post('/estado'))[1].contacto,true);
  assert.equal(sondas,2);
  assert.equal((await post('/tension/manual',{valor:14}))[0],409);
  reloj+=10001; muestra=respuesta('13.2','V','ERROR');
  assert.deepEqual((await post('/estado'))[1].tension,{valor:11.9,origen:'dme'});
  assert.equal(sondas,2);
  assert.deepEqual((await post('/tension/medir',{destino:'coche'}))[1].tension,{valor:13.1,origen:'manual'});
  assert.equal(sondas,3);
  assert.equal((await post('/estado'))[1].contacto,undefined);
  muestra=null;id='B';
  assert.deepEqual((await post('/estado'))[1].tension,{valor:null,origen:'desconocida'});
  assert.equal(sondas,3);
  assert.equal((await post('/estado'))[1].contacto,undefined);
  id=null;
  assert.deepEqual((await post('/tension/medir',{destino:'banco'}))[1].tension,{valor:null,origen:'desconocida'});
  assert.deepEqual((await post('/tension/manual',{destino:'banco',valor:12.2}))[1].tension,{valor:12.2,origen:'manual'});
  assert.deepEqual((await post('/estado'))[1].tension,{valor:12.2,origen:'manual'});
  assert.equal(sondas,3);
});