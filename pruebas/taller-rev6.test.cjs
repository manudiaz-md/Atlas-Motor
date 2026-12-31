'use strict';
const { bastidorFicticio } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict');
const {makeWorkshop,orientativa,payload,scrub}=require('../escritorio/taller-rev6.cjs');
const {modules,publicCatalog}=require('../escritorio/catalogo-rev6.cjs');
const base={modo:'demo',modulo:'motor',destino:'coche',tension:12.2,confirmado:true};
const request=(accion,extra={})=>({...base,accion,...extra});
function fixture(opt={}){
 let time=Date.parse('2026-12-20T12:00:00Z'),copy=null,rec=[];
 const store={reg:[],copias:0,archivos:0,
  registrar(x){this.reg.push(x);},
  guardarCopia(v){this.copias++;copy={...v,archivo:'copias/demo.json',sha256:'copia',cambios:'Primera copia'};return {archivo:copy.archivo,sha256:copy.sha256,cambios:copy.cambios};},
  verificarCopia(v){return ['sesion','modo','modulo','variante','destino'].every(k=>v[k]===copy?.[k])&&v.ref.sha256===copy.sha256;},
  guardarAverias(v){if(opt.failSave)throw Error('Disco no disponible');this.archivos++;return {archivo:'capturas/averías.json',sha256:'archivo'};},
  verificarAverias(){return opt.verifyArchive!==false;},
  guardarCSV(o){rec=o.muestras;return {archivo:'capturas/2026-12-20 1200 Motor datos en vivo.csv',sha256:'csv'};},
  bancoVerificado(){return false;}
 };
 const runner=opt.run||(()=>a.fail('No iniciar trabajos reales'));
 return {store,w:makeWorkshop({catalog:opt.catalog||modules,runCatalog:runner,store,copiaRestaurable:opt.copiaRestaurable,clock:()=>time}),advance:()=>time+=1000,samples:()=>rec};
}
test('catálogo público no expone argumentos y no acepta nombres EDIABAS como acción',async()=>{
 const v=publicCatalog();
 a.deepEqual(v.map(m=>m.id),['motor','cuadro','dsc','clima','luces','confort','airbag','ews']);
 a.ok(v.every(m=>m.acciones.every(j=>!Object.hasOwn(j,'args')&&!Object.hasOwn(j,'disponible'))));
 a.deepEqual(v.flatMap(m=>m.acciones.map(j=>m.id+':'+j.id)),['motor:identificar','motor:leer-averias','motor:borrar-averias','motor:datos-vivo','motor:adaptar-ralenti','motor:adaptar-mariposa','motor:adaptar-mezcla','motor:adaptar-todo',...['cuadro','dsc','clima','luces','confort','airbag'].flatMap(m=>[m+':identificar',m+':leer-averias',m+':borrar-averias']),'ews:identificar','ews:leer-averias']);
 a.ok(v.every(m=>m.pendientes.length>0&&m.pendientes.every(x=>typeof x.nombre==='string'&&typeof x.falta==='string'&&!Object.hasOwn(x,'trabajo'))));
 a.ok(Object.values(modules.motor.acciones).every(x=>x.ficha.origen==='Job-Info'&&x.ficha.referencia==='docs/fichas/MS430DS0.json · '+x.trabajo));
 const {w}=fixture();
 await a.rejects(w.action(request('FS_LOESCHEN')),/fuera del catálogo/);
 await a.rejects(w.action(request('identificar',{modulo:'../MS430DS0'})),/no permitido/);
 await a.rejects(w.action(request('identificar',{trabajo:'FS_LOESCHEN'})),/no se admiten parámetros libres/i);
});
test('simulación: identificación guarda copia una vez, conserva alemán y marca traducción',async()=>{
 const {w,store}=fixture();
 const r=await w.action(request('identificar'));
 a.equal(r.modo,'demo');a.ok(r.copia);a.equal(store.copias,1);a.equal(r.averias.length,2);
 a.equal(r.averias[0].texto,'Lambdasonde: Leitungsunterbrechung, sporadisch');
 a.match(r.averias[0].orientativa,/traducción orientativa: sonda lambda/);
 await w.action(request('identificar'));a.equal(store.copias,1);
});
test('borrado simulado respeta copia, confirmación, archivo e informa antes/después',async()=>{
 const {w,store}=fixture();await a.rejects(w.action(request('borrar-averias')),/Identifica primero/);
 await w.action(request('identificar'));
 await a.rejects(w.action(request('borrar-averias',{confirmado:false})),/Confirma/);
 const r=await w.action(request('borrar-averias'));
 a.equal(r.antes.length,2);a.deepEqual(r.despues,[]);a.equal(store.archivos,1);a.ok(r.archivo);
});
test('si falla el guardado o la lectura posterior del archivo, no se invoca el borrado',async()=>{
 for(const option of [{failSave:true},{verifyArchive:false}]){
  const {w,store}=fixture(option);await w.action(request('identificar'));
  await a.rejects(w.action(request('borrar-averias')),/Disco|No se guardó/);
  a.ok(!store.reg.some(x=>x.trabajo==='SIM borrar-averias'));
  a.equal((await w.action(request('leer-averias'))).averias.length,2);
 }
});
test('no se puede usar una copia de otro módulo, destino, modo o sesión',async()=>{
 const {w,store}=fixture();await w.action(request('identificar'));
 await w.action(request('identificar',{modulo:'cuadro',destino:'banco'}));
 await a.rejects(w.action(request('borrar-averias')),/copia íntegra/);
 await a.rejects(w.action(request('borrar-averias',{destino:'banco'})),/Identifica primero/);
 const other=makeWorkshop({catalog:modules,runCatalog:a.fail,store});await a.rejects(other.action(request('borrar-averias')),/Identifica primero/);
});
test('CSV recibe muestras con unidades y frecuencia real, nunca ejecuta otro trabajo',async()=>{
 const {w,advance,samples}=fixture();
 await w.action(request('identificar'));
 await w.action(request('iniciar-csv'));
 const one=await w.action(request('datos-vivo'));a.equal(one.hz,null);
 advance();
 const two=await w.action(request('datos-vivo'));a.equal(two.hz,1);
 const r=await w.action(request('guardar-csv'));a.doesNotMatch(r.archivo,/_/);
 a.deepEqual(samples()[0].lectura[0],{clave:'SIM_RPM',etiqueta:'Régimen del motor',unidad:'rpm',valor:one.lectura[0].valor});
 a.equal(one.barrido.secuencial,false);a.equal(samples()[0].lapsoMs,0);a.equal(samples()[0].instantes.length,samples()[0].lectura.length);
});
const realResponse=(job,estado='OKAY',cols={})=>({unit:'MS430DS0',reportedVariant:'MS430DS0',variantSource:'sgbd-fijo',job,complete:true,exit:0,error:0,statuses:[{set:2,valor:estado}],rows:[
 {set:0,campos:{VARIANTE:'MS430DS0'}},{set:2,campos:{JOB_STATUS:estado,...cols}}
]});
test('JOB_STATUS distinto de OKAY conserva el texto alemán y frena la copia',async()=>{
 const log=[];const {w,store}=fixture({run:(m,j)=>{log.push(j);return realResponse('IDENT','Fehler: Leitungsunterbrechung')}});
 await a.rejects(w.action(request('identificar',{modo:'fisico'})),e=>e.original==='Fehler: Leitungsunterbrechung'&&/interrupción/.test(orientativa(e.original)));
 a.equal(store.copias,0);a.deepEqual(log,['identificar']);
 a.throws(()=>payload('IDENT',realResponse('IDENT','okay')),/No se confirmó/);
});
test('ni leer ni borrar dependen de la tensión; borrar exige el permiso de quien está delante',async()=>{
 for(const tension of [null,11]){
  const {w}=fixture({run:(m,j)=>j==='identificar'?realResponse('IDENT','OKAY',{ID_BMW_NR:'7500255'}):j==='borrar-averias'?realResponse('FS_LOESCHEN'):realResponse('FS_LESEN','OKAY',{F_ANZ_NR:'0'})});
  a.equal((await w.action(request('identificar',{modo:'fisico',tension}))).identidad.length>0,true);
  await a.rejects(w.action(request('borrar-averias',{modo:'fisico',tension,confirmado:false})),/onfirma/);
  a.deepEqual((await w.action(request('borrar-averias',{modo:'fisico',tension}))).despues,[]);
 }
 const muda=fixture({run:()=>({exit:6,error:19,complete:false})});
 await a.rejects(muda.w.action(request('identificar',{modo:'fisico',tension:null})),/no responde/);
});
test('la rama física con puente simulado recoge IDENT y averías y no acredita un descubrimiento de grupo',async()=>{
 const ids=[];const {w}=fixture({run:(m,j)=>{ids.push(j);return j==='identificar'?
  realResponse('IDENT','OKAY',{ID_BMW_NR:'1234567'}):realResponse('FS_LESEN','OKAY',{F_ANZ_NR:'0'});}});
 const r=await w.action(request('identificar',{modo:'fisico'}));
 a.deepEqual(ids,['identificar','leer-averias']);a.match(r.origenVariante,/grupo pendiente/);a.equal(r.variante,'MS430DS0');
});
test('acepta la notación científica de EDIABAS y omite los tipos de avería vacíos',async()=>{
 const averia={F_ANZ_NR:'1',F_ORT_NR:'8',F_ORT_TEXT:'Luftmassenmesser',F_HFK:'255',F_ART1_TEXT:'---',F_ART2_TEXT:'KS--> Masse o. Unterbrechung',F_ART3_TEXT:'---'};
 const {w}=fixture({run:(m,j)=>j==='identificar'?realResponse('IDENT','OKAY',{ID_BMW_NR:'7500255'}):j==='leer-averias'?realResponse('FS_LESEN','OKAY',averia):
  realResponse(modules.motor.acciones[j].trabajo,'OKAY',Object.fromEntries(modules.motor.acciones[j].campos.flatMap(c=>[[c.clave,'7.260000E+002'],[c.unidadCampo,'1/min']])))});
 const r=await w.action(request('identificar',{modo:'fisico'}));
 a.equal(r.averias[0].tipo,'KS--> Masse o. Unterbrechung');
 const v=await w.action(request('datos-vivo',{modo:'fisico'}));
 a.equal(v.lectura[0].valor,726);a.equal(v.lectura[0].unidad,'rpm');
 a.match(require('../escritorio/ediabas-rev6.cjs').script,/if\(\$key -ceq 'F_HEX_CODE'\)\{continue\}/);
});
test('la copia y las respuestas no conservan bastidor etiquetado ni valores con forma de VIN',()=>{
 const d=scrub({VIN:'privado',F_ORT_TEXT:bastidorFicticio + ': Nockenwelle',row:{FAHRGESTELLNR:'reservado'},F_ORT_NR:'17'});
 a.doesNotMatch(JSON.stringify(d),new RegExp('privado|reservado|' + bastidorFicticio));
 a.match(d.F_ORT_TEXT,/Nockenwelle/);
});
test('servidor Rev 6: panel, módulos, banco, idioma, sesión y límites de ruta sin programa BMW',async t=>{
 const seen=[];const s=require('../app/iniciar.cjs')({store:{},readState:async()=>[{k:0,idK:'test-local'},true],runCatalog:()=>a.fail('no consultar hardware'),workshop:{async action(x){seen.push(x);return {modo:x.modo};}}});
 t.after(()=>s.close());if(!s.listening)await require('node:events').once(s,'listening');
 const url='http://127.0.0.1:'+s.address().port,page=await (await fetch(url)).text();
 const key=page.match(/id="rev6-session">"([a-f0-9]{64})"/)[1];
 a.match(page,/id="leer-todo">.*<h2>Leer averías<\/h2>/);a.match(page,/Programas BMW/);a.match(page,/value="fisico" selected/);a.doesNotMatch(page,/__REV6_CATALOG__/);
 a.equal((await fetch(url+'/rev6-ui.js')).status,200);
 const post=(path,body,skey=key)=>fetch(url+path,{method:'POST',headers:{origin:url,'X-Session':skey,'Content-Type':'application/json'},body:JSON.stringify(body)});
 a.equal((await post('/taller/accion',request('identificar'),'bad')).status,403);
 a.equal((await post('/dme/ident',request('identificar'))).status,403);
 a.equal((await post('/taller/accion',request('identificar'))).status,200);
 a.equal((await post('/taller/accion',request('borrar-averias',{modo:'fisico'}))).status,200);
 a.equal((await post('/dme/ident',request('identificar',{modo:'fisico'}))).status,200);
 a.equal((await fetch(url+'/capturas/fixtures.csv')).status,404);
 a.equal(seen.length,3);
});

test('puente genérico conserva conjunto 0 y textos alemanes; el catálogo bloquea escrituras sin ficha',async()=>{
 const b=require('../escritorio/ediabas-rev6.cjs'),{physicalAction}=require('../escritorio/catalogo-rev6.cjs');
 const pending=physicalAction('motor','identificar');a.equal(pending.job,'IDENT');a.equal(pending.args,'');
 a.equal(physicalAction('motor','adaptar-mariposa').job,'ADAPT_DROSSELKLAPPE_LOESCHEN');
 await a.rejects(b.runCatalog('motor','leer-memoria'),/pendiente de ficha/);
 await a.rejects(b.runCatalog('motor','identificar','otro argumento'),/argumentos/);
 const sample={unit:pending.sgbd,job:'IDENT',lastSet:2,rows:[{set:0,campos:{VARIANTE:pending.sgbd}},{set:1,campos:{}},{set:2,campos:{JOB_STATUS:'OKAY',VIN:'secreto',F_ORT_TEXT:'Lambdasonde sporadisch'}}],statuses:[{set:2,valor:'OKAY'}],complete:true,error:0};
 const d=b.sanitizePayload(sample,pending);a.deepEqual(d.rows.map(r=>r.set),[0,1,2]);a.equal(d.rows[2].campos.F_ORT_TEXT,'Lambdasonde sporadisch');
 a.ok(!Object.hasOwn(d.rows[2].campos,'VIN'));a.equal(d.resolvedVariant,null);
});

test('FS_LESEN físico averigua antes la DME y no pide ventana ni copia previa',async()=>{
 const calls=[];const {w,store}=fixture({run:(m,j)=>{calls.push([m,j]);return j==='identificar'?realResponse('IDENT','OKAY',{ID_BMW_NR:'7500255',ID_HW_NR:'19'}):realResponse('FS_LESEN','OKAY',{F_ANZ_NR:'0'});}});
 const result=await w.action(request('leer-averias',{modo:'fisico'}));
 a.deepEqual(calls,[['motor','identificar'],['motor','leer-averias']]);a.deepEqual(result.averias,[]);a.equal(store.copias,1);a.equal(result.copia.sha256,'copia');
 for(const j of ['leer-memoria'])await a.rejects(w.action(request(j,{modo:'fisico'})),/pendiente de ficha/);
 a.equal(calls.length,2);
});

test('catálogo generado usa solo fichas con huella, y excluye argumentos sin valores conocidos',()=>{
 const path=require('node:path'),f=require('node:fs'),gen=require('../herramientas/catalogo-desde-fichas.cjs');
 const root=path.join(__dirname,'..'),doc=f.readFileSync(path.join(root,'docs/tool32-ms43-ms42.md'),'utf8');
 const ficha=require('../docs/fichas/MS430DS0.json'), compiled=gen.generar(root);
 a.deepEqual(compiled.omitidos,[]);a.deepEqual(compiled.catalogo.modulos.motor.acciones,modules.motor.acciones);
 const drift=structuredClone(ficha);drift.trabajos.find(x=>x.nombre==='FS_LOESCHEN').argumentos.push({nombre:'SIN_DOCUMENTAR',tipo:'int',comentario:''});
 const blocked=gen.generarMotor(drift,doc,modules.motor);
 a.equal(blocked.acciones['borrar-averias'],undefined);
 a.ok(blocked.omitidos.some(x=>x.nombre==='Borrar averías'));
 a.throws(()=>gen.generarMotor({...ficha,sha256:'A'.repeat(64)},doc,modules.motor),/SHA-256/);
});
test('borrado real: archiva las averías antes y después, en el coche y en el banco',async()=>{
 const log=[];let deleted=false;
 const run=(m,j)=>{
  log.push(j);
  if(j==='identificar')return realResponse('IDENT','OKAY',{ID_BMW_NR:'1234567'});
  if(j==='borrar-averias'){deleted=true;return realResponse('FS_LOESCHEN');}
  const out=realResponse('FS_LESEN','OKAY',{F_ANZ_NR:deleted?'0':'1'});
  if(!deleted)out.rows.push({set:3,campos:{F_ORT_NR:'17',F_ORT_TEXT:'Lambdasonde sporadisch'}});
  return out;
 };
 const first=fixture({run});
 await first.w.action(request('identificar',{modo:'fisico'}));
 const enCoche=await first.w.action(request('borrar-averias',{modo:'fisico'}));
 a.equal(enCoche.antes.length,1);a.deepEqual(enCoche.despues,[]);a.equal(first.store.archivos,2);
 deleted=false;log.length=0;
 const f=fixture({run});let proof;
 f.store.registrarBanco=x=>{proof=x;};
 await f.w.action(request('identificar',{modo:'fisico',destino:'banco'}));
 const result=await f.w.action(request('borrar-averias',{modo:'fisico',destino:'banco',tension:13,cargador:true}));
 a.deepEqual(log.slice(-4),['identificar','leer-averias','borrar-averias','leer-averias']);
 a.equal(result.antes.length,1);a.deepEqual(result.despues,[]);a.ok(result.despuesArchivo);
 a.equal(f.store.archivos,2);a.equal(proof.prueba.exito,true);
 proof=null;
 await f.w.action(request('borrar-averias',{modo:'fisico',destino:'banco',tension:13,cargador:true}));
 a.equal(proof,null);
});
test('datos reales en vivo conservan unidades provenientes de cada resultado del PRG',async()=>{
 const called=[];
 const {w}=fixture({run:(m,j)=>{
  if(j==='identificar')return realResponse('IDENT','OKAY',{ID_BMW_NR:'7500255',ID_HW_NR:'19'});
  called.push(j);const x=modules.motor.acciones[j],c=x.campos[0];
  return realResponse(x.trabajo,'OKAY',{[c.clave]:'12.3',[c.unidadCampo]:j==='datos-vivo'?'1/min':'unidad EDIABAS'});
 }});
 const result=await w.action(request('datos-vivo',{modo:'fisico'}));
 a.equal(called.length,5);a.equal(result.lectura.length,5);a.equal(result.lectura[0].unidad,'rpm');a.equal(result.lectura[4].unidad,'unidad EDIABAS');
});
test('datos en vivo sellan cada canal con su hora y declaran el lapso del barrido (no simultáneos)',async()=>{
 let reloj=Date.parse('2026-12-20T12:00:00Z');const tic=()=>(reloj+=1000);
 const store={registrar(){},guardarCopia(){return{archivo:'c',sha256:'c',cambios:'c'};},verificarCopia(){return true;},guardarCSV(){return{archivo:'c',sha256:'c'};},bancoVerificado(){return false;}};
 const w=makeWorkshop({catalog:modules,store,clock:tic,runCatalog:(m,j)=>{
  if(j==='identificar')return realResponse('IDENT','OKAY',{ID_BMW_NR:'7500255',ID_HW_NR:'19'});
  const x=modules.motor.acciones[j],c=x.campos[0];
  return realResponse(x.trabajo,'OKAY',{[c.clave]:'12.3',[c.unidadCampo]:j==='datos-vivo'?'1/min':'unidad EDIABAS'});
 }});
 const r=await w.action(request('datos-vivo',{modo:'fisico'}));
 a.equal(r.lectura.length,5);a.equal(r.instantes.length,r.lectura.length);a.equal(r.barrido.secuencial,true);
 a.equal(new Set(r.instantes).size,5);
 for(let i=1;i<r.instantes.length;i++)a.ok(Date.parse(r.instantes[i])>Date.parse(r.instantes[i-1]));
 a.ok(r.barrido.lapsoMs>0);a.equal(r.barrido.lapsoMs,Date.parse(r.barrido.fin)-Date.parse(r.barrido.inicio));
});

test('una transición simulada fuerza una segunda lectura y copia guardada sin exponerla como argumento HTTP',async()=>{
 const {w,store}=fixture();
 const r=await w.action(request('identificar',{destino:'banco',modulo:'cuadro'}));
 a.ok(r.copia);a.equal(store.copias,1);
 const copy=await w.refrescarCopiaAgente({modulo:'cuadro'});
 a.equal(copy.modo,'demo');a.equal(store.copias,2);
 a.equal(w.verificarCopiaAgente({modulo:'cuadro',sha256:copy.copia.sha256}),true);
 await a.rejects(w.action(request('identificar',{modulo:'cuadro',renovar:true})),/parámetros libres/i);
 a.equal(store.copias,2);
});
