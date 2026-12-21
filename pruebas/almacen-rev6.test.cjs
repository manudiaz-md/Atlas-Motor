'use strict';
const { bastidorFicticio, serieFicticia, serieFicticiaAlterna } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {makeStore}=require('../escritorio/almacen-rev6.cjs'),{importar}=require('../paginas/testo.js');
const first=Date.parse('2026-12-20T11:00:00Z');
const vin=bastidorFicticio;
const motor={modo:'fisico',modulo:'motor',variante:'MS430DS0',destino:'coche'};
function setup(t){
 const base=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(base,'titan-rev6-store-'));
 t.after(()=>{if(path.dirname(root)===base&&path.basename(root).startsWith('titan-rev6-store-'))fs.rmSync(root,{recursive:true,force:true})});
 const file=rel=>path.join(root,rel),read=rel=>fs.readFileSync(file(rel),'utf8');
 return {root,file,read,s:makeStore({root,clock:()=>first})};
}
test('copia automática archivable: SHA, aislamiento y comparación por contenido estable',t=>{
 const {s,read}=setup(t);
 const one={...motor,sesion:'primera sesión',datos:{identidad:{SW:'10',AIF_FGNR:vin},averias:[{texto:'Kurzschluss nach Masse'}]}};
 const ref=s.guardarCopia(one);
 a.match(ref.archivo,/^copias\/Motor\/\d{4}-\d\d-\d\d \d{4} Motor MS430DS0\.json$/);
 a.match(ref.sha256,/^[a-f0-9]{64}$/);a.equal(ref.cambios,'Primera copia de este módulo.');
 a.doesNotMatch(read(ref.archivo),/WBAAB|AIF_FGNR|primera sesi/);
 a.equal(s.verificarCopia({...one,ref}),true);
 for(const other of [{modulo:'dsc'},{variante:'MS420DS0'},{modo:'demo'},{destino:'banco'},{sesion:'otra'}]){
  a.equal(s.verificarCopia({...one,...other,ref}),false);
 }
 const same=s.guardarCopia({...one,sesion:'otra',datos:{averias:[{texto:'Kurzschluss nach Masse'}],identidad:{SW:'10'}}});
 a.equal(same.cambios,'Igual que la copia anterior.');
 a.notEqual(same.archivo,ref.archivo);
 const changed=s.guardarCopia({...one,sesion:'otra',datos:{averias:[{texto:'Kurzschluss nach Masse'}],identidad:{SW:'11'}}});
 a.match(changed.cambios,/identidad\.SW/);
 const repeated=s.guardarCopia({...one,sesion:'ultima',datos:{identidad:{SW:'11'},averias:[{texto:'Kurzschluss nach Masse'}]}});
 a.equal(repeated.cambios,'Igual que la copia anterior.');
 const dedup=s.guardarCopia({...one,sesion:'ultima',datos:{identidad:{SW:'11'},averias:[{texto:'Kurzschluss nach Masse'}]}});
 a.deepEqual(dedup,repeated);
 a.equal(s.verificarCopia({...one,ref:{...ref,archivo:'copias/Motor/../../pruebas/test.json'}}),false);
});
test('un archivo modificado o fuera de scope no cuenta como copia ni archivo de averías',t=>{
 const {s,file}=setup(t);
 const x={...motor,sesion:'test session',datos:{estado:'OKAY'}};
 const copy=s.guardarCopia(x),capture=s.guardarAverias(x);
 a.equal(s.verificarAverias(capture,x),true);
 a.equal(s.verificarAverias(capture,{...x,modo:'demo'}),false);
 a.equal(s.verificarAverias(copy),false);
 fs.appendFileSync(file(copy.archivo),' ');
 fs.appendFileSync(file(capture.archivo),' ');
 a.equal(s.verificarCopia({...x,ref:copy}),false);
 a.equal(s.verificarAverias(capture),false);
 a.throws(()=>s.guardarCopia({...x,modulo:'../otro'}),/no válido/);
 a.throws(()=>s.guardarAverias({...x,variante:'CON'}),/no válido/);
});
test('un ensayo demo de banco no habilita banco físico ni otra acción o variante',t=>{
 const {s}=setup(t),banco={...motor,modo:'demo',destino:'banco',accion:'borrar-averias'};
 a.throws(()=>s.registrarBanco({...banco,prueba:{exito:false}}),/satisfactoria/);
 a.throws(()=>s.registrarBanco({...banco,destino:'coche',prueba:{exito:true}}),/satisfactoria/);
 s.registrarBanco({...banco,prueba:{exito:true}});
 a.match(s.bancoVerificado(banco).archivo,/^pruebas de banco\/Simulación\//);
 a.equal(s.bancoVerificado({...banco,modo:'fisico'}),false);
 a.equal(s.bancoVerificado({...banco,variante:'MS420DS0'}),false);
 a.equal(s.bancoVerificado({...banco,accion:'adaptar-ralenti'}),false);
});
test('CSV español con unidades, tiempo creciente, compatibilidad RPM y temperatura con Performance',t=>{
 const {s,read}=setup(t);
 const muestras=[0,950,2100].map((t,i)=>({fecha:new Date(first+t).toISOString(),lectura:[
  {clave:'SIM_RPM',etiqueta:'Régimen del motor',unidad:'rpm',valor:750+i},
  {clave:'ECT',etiqueta:'Temperatura del refrigerante',unidad:'°C',valor:88+i},
  {clave:'VIN',etiqueta:'VIN',unidad:'',valor:vin}
 ]}));
 const ref=s.guardarCSV({modo:'demo',modulo:'motor',muestras});
 a.match(ref.archivo,/^capturas\/Simulación\/\d{4}-\d\d-\d\d \d{4} Motor datos en vivo\.csv$/);
 const csv=read(ref.archivo);a.match(csv,/^Tiempo;Régimen del motor;Temperatura del refrigerante\r\ns;rpm;°C\r\n/);
 a.doesNotMatch(csv,/WBAAB|VIN/);
 a.deepEqual(importar(csv).muestras.map(x=>[x.t,x.rpm,x.refrigerante]),[[0,750,88],[0.95,751,89],[2.1,752,90]]);
 a.throws(()=>s.guardarCSV({modo:'demo',modulo:'motor',muestras:[muestras[0],muestras[0]]}),/crecientes/);
});
test('registro conserva alemán y oculta bastidores etiquetados o incrustados',t=>{
 const {s,read}=setup(t);
 s.registrar({fecha:'2026-12-20',modulo:'motor',sesion:'privada',resultado:'Leitungsunterbrechung '+vin,VIN:serieFicticia,extra:{FAHRGESTELL:serieFicticia,detalle:'FIN: ' + serieFicticiaAlterna}});
 const txt=read('registro-local.jsonl');
 a.doesNotMatch(txt,new RegExp([vin.slice(0, 5), serieFicticia, serieFicticiaAlterna, 'privada', 'FAHRGESTELL'].join('|')));
 a.match(txt,/Leitungsunterbrechung \[bastidor oculto\]/);
});
