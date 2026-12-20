'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {hashEntries,plainFamilyTokens}=require('../herramientas/inventario-daten.cjs');
const inv=require('../docs/codificacion/inventario-daten-e46.json');
test('inventario DATEN: manifiesto reproducible e independiente del orden',()=>{
 assert.equal(inv.ncs.sha256,hashEntries(inv.ncs.archivos));
 assert.equal(inv.ncs.sha256,hashEntries([...inv.ncs.archivos].reverse()));
 assert.equal(inv.ncs.recuento,inv.ncs.archivos.length+inv.ncs.omitidos.length);
 assert(!inv.ncs.archivos.some(r=>/^EWS[.\d]/i.test(r.nombre)));
 assert.notEqual(inv.ncs.sha256,hashEntries(inv.ncs.archivos.slice(1)));
 for(const elem of inv.winKfp.fuentes)if(elem.archivosGenerales.length)
  assert.equal(elem.sha256,hashEntries(elem.archivosGenerales));
});
test('tabla DATEN: tokens exactos permitidos, nunca datos binarios u opciones',()=>{
 assert.deepEqual(plainFamilyTokens(Buffer.from('GM5\r\nLSZ\tMK60\r\nNOTGM5 LSZ_EXTRA KOMFORTOEFFNUNG_FB EWS1')),['GM5','LSZ','MK60']);
 assert.equal(plainFamilyTokens(Buffer.concat([Buffer.from([0]),Buffer.from('GM5')])),null);
 assert.equal(plainFamilyTokens(Buffer.alloc(65537,65)),null);
 assert.equal(inv.ncs.opciones.estado,'no obtenidas');
 assert(inv.limites.some(x=>x.includes('No se calcula codificación')));
});
