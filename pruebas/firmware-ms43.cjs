const assert=require("node:assert/strict"), {test}=require("node:test");
const F=require("../paginas/firmware-ms43");
const bytes=s=>new TextEncoder().encode(s);
test("los seis identificadores enlazan la variante de XDF por cada tamaño",()=>{
 for(const v of F.versiones)for(const [size,suf] of [[524288,"512K"],[65536,"64K"]]){
  const r=F.identificar(size,bytes(v));assert.equal(r.version,"MS"+v);assert.equal(r.estado,"version_base_identificada");
  assert.match(r.nombreXdf,new RegExp("MS"+v+"_ENG_"+suf));assert.equal(r.tamano,size);
 }
});
test("no identifica versiones desconocidas o ilegibles",()=>{
 for(const v of ["430000","430077","430069x","ABCDEF",""])assert.equal(F.identificar(65536,bytes(v)).estado,"no_identificado");
 assert.throws(()=>F.identificar(256,bytes("430069")),/Tamaño/);
});
test("lee sólo los seis bytes del campo definido, sin escanear el fichero",async()=>{
 for(const [size,off] of [[524288,0x70042],[65536,0x42]]){
  const calls=[];const f={size,slice:(i,j)=>{calls.push([i,j]);return new Blob([i===off?bytes("430055"):new Uint8Array(j-i)]);}};
  assert.equal((await F.leer(f)).version,"MS430055");assert.deepEqual(calls[0],[off,off+6]);assert.ok(calls.every(([i,j])=>j-i<=12));
  const a=new Uint8Array(size);a.set(bytes("430069"),off+10);
  assert.equal((await F.leer(new Blob([a]))).estado,"no_identificado");
 }
});
test("versiones distintas, formatos distintos y misma base quedan diferenciados",()=>{
 const a=F.identificar(524288,bytes("430069")),b=F.identificar(65536,bytes("430069"));
 assert.match(F.comparar(a,a),/Misma versión base y mismo tamaño/);
 assert.match(F.comparar(a,b),/formatos distintos/);
 assert.match(F.comparar(a,F.identificar(524288,bytes("430037"))),/Versiones base distintas/);
});
function ms42(size){
 const b=new Uint8Array(size),o=size===524288?0x48000:0;
 b.set(bytes("0110C6011110"),o+8);b.set(bytes("0110C6.DAT"),o+0x42);
 if(size===524288)b.set(bytes("0110C6"),0x50036);
 return b;
}
test("MS42 0110C6 usa su región propia y XDF de 32 o 512",async()=>{
 for(const size of [32768,524288]){
  const r=await F.leer(new Blob([ms42(size)]));assert.equal(r.familia,"Siemens MS42");assert.equal(r.version,"0110C6");
  assert.match(r.nombreXdf,new RegExp("_"+(size/1024)+"K_"));
 }
});
test("no asigna definición MS42 cuando solo aparece una cadena o el programa discrepa",async()=>{
 const b=new Uint8Array(32768);b.set(bytes("0110C6.DAT"),0x42);assert.equal((await F.leer(new Blob([b]))).estado,"no_identificado");
 const c=ms42(524288);c.fill(0,0x50036,0x5003c);assert.match((await F.leer(new Blob([c]))).nota,/no confirma/);
});
test("identificadores contradictorios no reciben XDF",async()=>{
 const b=ms42(524288);b.set(bytes("430069"),0x70042);
 const u=await F.leer(new Blob([b]));assert.equal(u.estado,"no_identificado");assert.match(u.nota,/contradictorios/);assert.equal(u.nombreXdf,undefined);
 const a=await F.leer(new Blob([ms42(32768)]));assert.match(F.comparar(a,F.identificar(524288,bytes("430069"))),/Familias distintas/);
});
