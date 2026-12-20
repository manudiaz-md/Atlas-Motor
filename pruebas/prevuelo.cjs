const {test}=require('node:test');
const assert=require('node:assert/strict');
const {auditarPar}=require('../paginas/prevuelo.js');
const {verificar}=require('../paginas/checksums-ms43.js');
test('rechaza lecturas parciales',()=>assert.throws(()=>auditarPar(new ArrayBuffer(65536),new ArrayBuffer(524288),verificar),/completos/));
test('cuenta diferencias sin mutar ni autorizar, aunque coincidan los checksums',()=>{
 const a=new ArrayBuffer(524288),b=a.slice(0);new Uint8Array(b)[20]=17;
 const r=auditarPar(a,b,()=>({coincide:true}));
 assert.equal(r.diferencias,1);assert.equal(r.escrituraPermitida,false);
 assert.equal(new Uint8Array(a)[20],0);assert.equal(new Uint8Array(b)[20],17);
});
test('un perfil no validado nunca se convierte en autorización',()=>{
 const a=new ArrayBuffer(524288),r=auditarPar(a,a,verificar);
 assert.equal(r.diferencias,0);assert.equal(r.escrituraPermitida,false);
 assert.match(r.integridad[0].error,/Original: Perfil/);
 assert.match(r.integridad[1].error,/Candidato: Perfil/);
});
