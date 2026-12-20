'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tensiones:{lectura,programacion}}=require('../escritorio/config.cjs');
const v=require('../escritorio/voltaje.cjs');
const baja=valor=>Number((valor-0.01).toFixed(2));
test('Lectura sin cargador desde '+lectura.toFixed(1).replace('.',',')+' V',()=>{
 assert.equal(v.MIN_LECTURA_V,lectura);
 for(const x of [lectura,lectura.toFixed(1).replace('.',','),lectura.toFixed(2)])assert.equal(v.lectura(x),true);
 for(const x of [baja(lectura),null,'','NaN',lectura+'e1',Infinity])assert.equal(v.lectura(x),false);
});
test('Programación exige cargador y conserva el mínimo heredado',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../paginas/titan.html'),'utf8');
 const fn=html.match(/function evaluarVoltajePrevio\(valor\)\{[\s\S]*?\n\}/)[0];
 const evaluar=require('node:vm').runInNewContext('('+fn+')');
 assert.equal(v.MIN_PROGRAMACION_V,programacion);
 for(const x of [baja(programacion),programacion]){
  assert.equal(v.programacion(x,true),x===programacion);
  assert.equal(v.programacion(x,false),false);
  assert.equal(evaluar(x)[0].startsWith('Bloqueado'),x<programacion);
 }
});
test('Perfil de banco aislado con fuente estabilizada',()=>{
 assert.equal(v.MIN_BANCO_V,lectura);
 assert.equal(v.banco(lectura,true,true),true);
 assert.equal(v.banco(baja(lectura),true,true),false);
 for(const dato of [false,undefined,'true','banco',1,{}]){
  assert.equal(v.banco(lectura,true,dato),false);
  assert.equal(v.banco(lectura,dato,true),false);
 }
 assert.equal(v.programacion(baja(programacion),true),false);
});
