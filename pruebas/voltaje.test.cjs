'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const v=require('../escritorio/voltaje.cjs');
test('Lectura sin cargador desde 12,2 V',()=>{
 for(const x of [12.2,'12,2','12.20'])assert.equal(v.lectura(x),true);
 for(const x of [12.19,null,'','NaN','12.2e1',Infinity])assert.equal(v.lectura(x),false);
});
test('Programación exige cargador y conserva el mínimo heredado',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../paginas/titan.html'),'utf8');
 const fn=html.match(/function evaluarVoltajePrevio\(valor\)\{[\s\S]*?\n\}/)[0];
 const evaluar=require('node:vm').runInNewContext('('+fn+')');
 assert.equal(v.MIN_PROGRAMACION_V,13);
 for(const x of [12.9,13]){
   assert.equal(v.programacion(x,true),x===13);
   assert.equal(v.programacion(x,false),false);
   assert.equal(evaluar(x)[0].startsWith('Bloqueado'),x<13);
 }
});
test('Perfil de banco aislado con fuente estabilizada',()=>{
 assert.equal(v.banco(12.2,true,true),true);
 assert.equal(v.banco(12.19,true,true),false);
 for(const dato of [false,undefined,'true','banco',1,{}]){
   assert.equal(v.banco(12.2,true,dato),false);
   assert.equal(v.banco(12.2,dato,true),false);
 }
 assert.equal(v.programacion(12.9,true),false);
});