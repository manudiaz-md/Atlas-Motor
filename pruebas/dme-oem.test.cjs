'use strict';
const { bastidorFicticio } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {verificar,ejemplo}=require('../paginas/dme-oem.js');
const hw='1000001',market='ZZ',auto={hardware:hw,zusb:'1000011',mercado:market};
test('el contraste exige ZUSB, hardware y mercado exactos y devuelve la variante sin programar',()=>{
 a.equal(verificar(auto,ejemplo()).estado,'automatica');
 a.equal(verificar({...auto,zusb:'1000012'},ejemplo()).estado,'manual');
 a.equal(verificar({...auto,mercado:'YY'},ejemplo()).estado,'sin coincidencia');
 a.equal(verificar({...auto,hardware:'1000002'},ejemplo()).estado,'sin coincidencia');
 a.equal(verificar(auto,'').estado,'sin referencia');
});
test('referencia contradictoria, bastidor o campos extra no habilitan nada',()=>{
 const r=JSON.parse(ejemplo());r.registros.push({...r.registros[0],caja:'manual'});
 a.equal(verificar(auto,JSON.stringify(r)).estado,'ambigua');
 a.throws(()=>verificar({...auto,VIN:bastidorFicticio},ejemplo()),/únicamente/);
 a.throws(()=>verificar({...auto,zusb:'xyz'},ejemplo()),/ZUSB/);
 r.registros[0].archivo='local';a.throws(()=>verificar(auto,JSON.stringify(r)),/Cada registro/);
});
test('la interfaz de contraste no llama al vehículo ni a rutas externas',()=>{
 const root=path.join(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'paginas/dme.html'),'utf8'),js=fs.readFileSync(path.join(root,'paginas/dme-vista.js'),'utf8');
 a.match(html,/connect-src 'none'/);
 a.match(fs.readFileSync(path.join(root,'app','panel.html'),'utf8'),/href="\/paginas\/dme\.html"/);
 a.doesNotMatch(js,/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(|navigator\.(?:serial|usb)\b|\/taller\/accion/);
});

test('acepta orden normalizada FA y ZCS, sin confundir su caja con el ZUSB leído',()=>{
 const {cruzarOrden}=require('../paginas/dme-oem.js'),{parsearOrden}=require('../paginas/trazas-ncs.js');
 const manual=verificar({...auto,zusb:'1000012'},ejemplo()),automatica=verificar(auto,ejemplo());
 for(const formato of ['FA','ZCS']){
  const orden=parsearOrden({formato,modelo:'E46',caja:'manual',opciones:{GETRIEBE:'manuell'}});
  a.deepEqual(cruzarOrden(orden,manual),{formato,estado:'coincide'});
  a.deepEqual(cruzarOrden(orden,automatica),{formato,estado:'difiere'});
  a.deepEqual(cruzarOrden(orden,{estado:'ambigua'}),{formato,estado:'indeterminada'});
 }
 a.deepEqual(cruzarOrden(null,manual),{formato:null,estado:'sin orden'});
});
