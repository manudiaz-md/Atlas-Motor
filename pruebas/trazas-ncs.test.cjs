'use strict';
const { bastidorFicticio, serieFicticiaAlterna } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');
const {parsearTraza,parsearOrden,compararOpciones,modulos}=require('../paginas/trazas-ncs.js');
const vin=bastidorFicticio;
test('traza NCS en claro: pares indentados o en línea, conserva tokens y marca traducciones',()=>{
 const parsed=parsearTraza('\uFEFFFSW_PSW.TRC\r\n; comentario\r\nGETRIEBEART\r\n\tmanuell\r\nAbC_X = wert_01\r\n',
  {modulo:'cuadro',origen:'simulado',completa:true});
 a.equal(parsed.formato,'ncs-fsw-psw/1');a.equal(parsed.modulo,'cuadro');a.equal(parsed.pruebaFabrica,false);
 a.deepEqual(parsed.opciones,[{nombre:'GETRIEBEART',valor:'manuell',traduccion:{texto:'Tipo de cambio: manual',orientativa:true}},
  {nombre:'AbC_X',valor:'wert_01',traduccion:null}]);
 a.equal(parsearTraza('GETRIEBEART: manuell',{modulo:'cuadro'}).completa,false);
});
test('rechaza módulos excluidos antes de leer y elimina bastidor, EWS, secretos y cadenas opacas',()=>{
 a.deepEqual(modulos,['motor','cuadro','dsc','clima','luces','confort','airbag']);
 for(const m of ['ews','cas','inmovilizador','desconocido'])a.throws(()=>parsearTraza('GETRIEBEART = manuell',{modulo:m}),/fuera/);
 a.throws(()=>parsearTraza('; Modul: EWS3\nDATO = abc',{modulo:'cuadro'}),/excluido/);
 a.throws(()=>parsearTraza('# SGBD: EWS_3\nDATO = abc',{modulo:'cuadro'}),/excluido/);
 const safe=parsearTraza('VIN = '+vin+'\nISN = ABC123\nFG_NR = '+serieFicticiaAlterna+'\nWFS_SIGNAL = aktiv\nOPCION = 00ABECFF01234567\nTAGFAHRLICHT = aktiv',
  {modulo:'luces',origen:'taller',completa:true});
 a.equal(safe.omitidas,5);a.equal(safe.completa,false);a.equal(safe.pruebaFabrica,false);
 a.doesNotMatch(JSON.stringify(safe),new RegExp('WBA|ABC123|' + serieFicticiaAlterna + '|WFS|00ABECFF'));
 a.equal(safe.opciones[0].nombre,'TAGFAHRLICHT');
});
test('no conjetura al faltar datos: rechaza duplicadas, valor ausente y exportación no estructurada',()=>{
 for(const t of ['ABC = wert_01\nabc = wert_02','ABC\nXYZ','ABC','datos arbitrarios a mano','ABC = valor no permitido','ABC = A\0']){
  a.throws(()=>parsearTraza(t,{modulo:'motor'}));
 }
});
test('FA/ZCS acepta solo el export JSON ya decodificado y no acredita origen de fábrica',()=>{
 for(const formato of ['FA','ZCS']){
  const data={formato,modelo:'E46 330Ci',caja:'Manual',opciones:{GETRIEBEART:'manuell',S205A:'nicht_aktiv',VIN:vin}};
  const out=parsearOrden(JSON.stringify(data),{origen:'original',completa:true});
  a.equal(out.formato,formato);a.equal(out.modelo,data.modelo);a.equal(out.caja,'Manual');
  a.equal(out.omitidas,1);a.equal(out.completa,false);a.equal(out.pruebaFabrica,false);
  a.doesNotMatch(JSON.stringify(out),/WBA|VIN/);
 }
 for(const raw of ['E46#0301%blah$205','0000000000G+0000000400S+0000',
  '{"formato":"ZCS","modelo":"E46","caja":"manual","opciones":"SA01000"}',
  '{"formato":"FA","modelo":"E46","caja":"manual","opciones":{"x":"on"},"VIN":"000"}']){
  a.throws(()=>parsearOrden(raw));
 }
 a.throws(()=>parsearOrden('{"formato":"FA","modelo":"E46","caja":"manual","opciones":{"OP":"a","\u004fP":"b"}}'),/duplicad/);
 const result=parsearOrden({formato:'FA',modelo:'E46',caja:'manual',opciones:[{nombre:'GETRIEBEART',valor:'manuell'}]},
  {origen:'captura',completa:true});
 a.equal(result.completa,true);a.equal(result.pruebaFabrica,false);
});
test('comparación por clave: sin cambios iguales, distingue altas/bajas/cambios, no difunde secretos',()=>{
 const before=parsearTraza('MISMA = wert_01\nGETRIEBE = automatik\nANTES = aus',{modulo:'motor'});
 const after=parsearTraza('misma = wert_01\ngetriebe = manuell\nNUEVA = an',{modulo:'motor'});
 after.opciones.push({nombre:'ISN',valor:'unvalor'});
 a.deepEqual(compararOpciones(before,after).map(o=>[o.nombre,o.antes,o.despues,o.tipo]),[
  ['ANTES','aus',null,'retirada'],['getriebe','automatik','manuell','cambiada'],['NUEVA',null,'an','añadida']
 ]);
 a.throws(()=>compararOpciones(before,{...after,modulo:'clima'}),/mismo módulo/);
});
test('el mismo parser se carga sin Node y ofrece las funciones del navegador',()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','paginas/trazas-ncs.js'),'utf8'),ctx=vm.createContext({});
 vm.runInContext(source,ctx);
 const r=vm.runInContext("TitanTrazasNCS.parsearTraza('SPRACHE = spanisch',{modulo:'cuadro'})",ctx);
 a.equal(r.opciones[0].nombre,'SPRACHE');a.equal(r.opciones[0].traduccion.texto,'Idioma: español');a.equal(r.pruebaFabrica,false);
});
