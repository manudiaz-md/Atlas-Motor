'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {makeEnsayos}=require('../escritorio/ensayos-e46.cjs');
const {matchPolicy,isWrite,unimplementedPhysical}=require('../escritorio/seguridad-e46.cjs');
const ok={contacto:true,motorParado:true,zonaLibre:true,llano:true,quieto:true,ruedasRectas:true,ordenDelManual:true};
const q=(tipo,accion,opts={})=>({modo:'demo',tipo,accion,confirmado:true,condiciones:ok,...opts});
test('actuador simulado exige condiciones y confirmación; parada y expiración no envían trabajos',()=>{
 let time=1000;const h=makeEnsayos({clock:()=>time});
 a.throws(()=>h(q('actuador','iniciar',{confirmado:false})),/Confirma/);
 a.throws(()=>h(q('actuador','iniciar',{condiciones:{contacto:true,motorParado:true}})),/Faltan condiciones/);
 a.throws(()=>h(q('actuador','iniciar',{modo:'fisico'})),/solo funciona en simulación/);
 a.equal(h(q('actuador','iniciar')).paradaVisible,true);
 a.equal(h(q('actuador','parar')).estado,'detenido');
 a.equal(h(q('actuador','iniciar')).restanteMs,4000);
 time=5000;a.equal(h(q('actuador','estado')).estado,'finalizado');a.equal(h(q('actuador','estado')).paradaVisible,false);
});
test('calibración ficticia verifica llano, quieto y recto y muestra mediciones antes y después',()=>{
 const h=makeEnsayos();
 a.throws(()=>h(q('calibracion','iniciar',{condiciones:{llano:true,quieto:true}})),/Faltan condiciones/);
 const n=h(q('calibracion','iniciar'));a.equal(n.antes.valor,4);a.equal(n.despues,undefined);
 a.throws(()=>h(q('calibracion','paso',{condiciones:{...ok,quieto:false}})),/condiciones/);
 const out=h(q('calibracion','paso'));a.equal(out.antes.origen,'ficticio');a.equal(out.despues.valor,0);
});
test('purga ficticia sin orden de ruedas real: exige manual, no salta pasos y permite parar',()=>{
 const h=makeEnsayos();
 a.throws(()=>h(q('purga','iniciar',{condiciones:{}})),/Faltan condiciones/);
 let x=h(q('purga','iniciar'));a.equal(x.paso,0);a.doesNotMatch(JSON.stringify(x.pasos),/izquierd|derech|delanter|traser/);
 a.throws(()=>h(q('purga','paso',{paso:2})),/no se puede saltar/);
 x=h(q('purga','paso',{paso:0}));a.equal(x.paso,1);
 a.throws(()=>h(q('purga','paso',{paso:0})),/no se puede saltar ni repetir/);
 a.equal(h(q('purga','parar')).estado,'detenido');
 x=h(q('purga','iniciar'));for(let i=0;i<x.pasos.length;i++)h(q('purga','paso',{paso:i}));
 a.equal(h(q('purga','estado')).estado,'finalizado');
});
test('airbag: solo los tres trabajos exactos; EWS: diagnóstico ordinario sin escritura',()=>{
 const id={id:'identificar',trabajo:'IDENT',tipo:'lectura'},fault={id:'leer-averias',trabajo:'FS_LESEN',tipo:'lectura'};
 const clear={id:'borrar-averias',trabajo:'FS_LOESCHEN',tipo:'borrar averías'};
 for(const a0 of [id,fault,clear])a.equal(matchPolicy('airbag',a0),true);
 a.equal(matchPolicy('airbag',{...id,trabajo:'ACTUADOR'}),false);
 a.equal(matchPolicy('airbag',{...clear,trabajo:'OTRO_TRABAJO'}),false);
 a.equal(matchPolicy('airbag',{...clear,tipo:'lectura'}),false);
 a.equal(matchPolicy('ews',id),true);a.equal(matchPolicy('ews',fault),true);a.equal(matchPolicy('ews',clear),false);
 for(const tipo of ['prueba de actuadores','calibración','procedimiento guiado']){
  a.equal(isWrite({tipo}),true);a.equal(unimplementedPhysical({tipo}),true);
 }
});
test('la ruta de ensayo en bucle local jamás usa el puente ni el taller físico',async t=>{
 let called=0;
 const server=require('../app/iniciar.cjs')({store:{},readState:async()=>a.fail('No tocar hardware'),workshop:{async action(){called++;a.fail('No se llamó al motor de taller');}}});
 t.after(()=>server.close());if(!server.listening)await require('node:events').once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port,page=await (await fetch(url)).text();
 const key=page.match(/id="rev6-session">"([a-f0-9]{64})"/)[1];
 const post=(body,skey=key)=>fetch(url+'/taller/ensayo',{method:'POST',headers:{origin:url,'X-Session':skey,'Content-Type':'application/json'},body:JSON.stringify(body)});
 a.equal((await post(q('actuador','iniciar'),'otro')).status,403);
 a.equal((await post(q('actuador','iniciar',{modo:'fisico'}))).status,403);
 const live=await (await post(q('actuador','iniciar'))).json();a.equal(live.paradaVisible,true);
 a.equal((await (await post(q('actuador','parar'))).json()).estado,'detenido');
 a.equal(called,0);
});

test('menú de ocho módulos, candidatos con huella y acciones físicas solo en el SGBD con ficha',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const {modules,publicCatalog,physicalAction}=require('../escritorio/catalogo-rev6.cjs');
 const inv=require('../docs/fichas/inventario-ampliado.json');
 const expected=['motor','cuadro','dsc','clima','luces','confort','airbag','ews'];
 a.deepEqual(Object.keys(modules),expected);
 a.deepEqual(inv.fichasJobInfoConfirmadas,['MS430DS0.json']);
 for(const m of publicCatalog()){
  for(const candidate of inv.modulos[m.id].variantes)a.match(candidate.sha256,/^[A-F0-9]{64}$/);
  if(m.id!=='motor'){
   const permitidas = { luces: ['identificar','leer-averias'], confort: ['identificar','leer-averias'] }[m.id] || [];
   a.deepEqual(m.acciones.map(x=>x.id),permitidas);a.ok(m.pendientes.length);
   for (const x of m.acciones) {
    if(m.id==='luces' && x.id==='leer-averias'){
     a.equal(x.fisico,true);a.equal(x.demo,true);a.equal(x.estadoLectura,'sin confirmar en el coche');a.equal(x.tipo,'lectura');
    }else{
     a.ok(x.demo===true && x.soloSimulacion===true && x.fisico===false);
    }
   }
   a.throws(()=>physicalAction(m.id,'identificar'),/pendiente de ficha|no admitido/);
  }
 }
 const html=fs.readFileSync(path.join(__dirname,'..','app','panel.html'),'utf8');
 a.deepEqual([...html.match(/<nav class="module-nav"[^>]*>[\s\S]*?<\/nav>/)[0].matchAll(/<a href="#([^"]+)">/g)].map(m=>m[1]),expected);
 a.ok(html.includes('<a href="#ews">Inmovilizador · EWS</a>'));
});
