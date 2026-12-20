'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const {crearSesionTension, leerPin16, lectura, programacion}=require('../escritorio/voltaje.cjs');
const start=require('../app/iniciar.cjs');

test('STD:OBD sin ADC verificable no devuelve un voltaje; no se confunde UBATT con voltios',async()=>{
  assert.deepEqual(await leerPin16(),{capacidad:'sin-medicion-analogica-verificada'});
  const s=crearSesionTension();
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
  assert.deepEqual(s.observar('A',{origen:'pin16-analogico',valor:11.5}),{valor:11.5,origen:'medida'});
  assert.deepEqual(s.observar('B',null),{valor:null,origen:'desconocida'});
  assert.equal(s.declarar(12.2).tension.valor,12.2);
  assert.deepEqual(s.observar(null,null),{valor:null,origen:'desconocida'});
  assert.deepEqual(s.observar('B',null),{valor:null,origen:'desconocida'});
  assert.equal(s.declarar(Infinity).status,400);
});

test('HTTP de TITÁN aplica la tensión de conexión y nunca arrastra la del cuerpo al cambiar el cable',async t=>{
  const temp=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(temp,'titan-tension-'));
  let id='A', muestra=null;
  const seen=[];
  const server=start({root,store:{},readState:async()=>[{k:id?0:null,idK:id},true],readSignals:async()=>muestra,
    workshop:{async action(data){seen.push(data.tension);return {modo:'fisico'};}}});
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
  assert.deepEqual((await post('/estado'))[1].tension,{valor:null,origen:'desconocida'});
  assert.deepEqual((await post('/tension/manual',{valor:13.1}))[1].tension,{valor:13.1,origen:'manual'});
  assert.equal((await post('/tension/manual',{valor:14}))[0],409);
  await post('/dme/ident',idMotor);
  muestra={tension:{origen:'pin16-analogico',valor:11.9}};
  await post('/dme/ident',idMotor);
  assert.deepEqual((await post('/estado'))[1].tension,{valor:11.9,origen:'medida'});
  assert.equal((await post('/tension/manual',{valor:14}))[0],409);
  muestra=null;id='B';
  await post('/dme/ident',idMotor);
  assert.deepEqual(seen,[13.1,11.9,null]);
  assert.deepEqual((await post('/estado'))[1].tension,{valor:null,origen:'desconocida'});
});