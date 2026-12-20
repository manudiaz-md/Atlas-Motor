const assert=require("node:assert/strict"),{test}=require("node:test");
const b=require("../paginas/mapa-bin.js");
test("lector: conversión lineal declarada, sin ejecutar expresiones XDF",()=>{
  assert.equal(b.conversion("0.375*X-23.625")(100),13.875);
  assert.throws(()=>b.conversion("X*X"),/no admitida/);
  assert.throws(()=>b.conversion("X;globalThis.ejecutar()"),/no admitida/);
});
test("lector: 16 bits little endian, orden de filas y lectura inmutable",()=>{
  const bytes=new Uint8Array([0x34,0x12,2,0,3,0,4,0]);
  const view=new DataView(bytes.buffer);
  assert.deepEqual(b.leerZona(view,{start:0,bytes:2,rows:2,cols:2,convert:x=>x}),[[4660,2],[3,4]]);
  assert.deepEqual([...bytes],[0x34,0x12,2,0,3,0,4,0]);
});
test("lector: devuelve ejes vinculados y rechaza ejes no crecientes",()=>{
  const bytes=new Uint8Array([10,20,30,40,1,2,3,4]);
  const cont=(start,rows,cols)=>({start,rows,cols,bytes:1,convert:x=>x});
  const m={rpm:cont(0,2,1),carga:cont(2,2,1),valores:cont(4,2,2)};
  const view=new DataView(bytes.buffer);
  assert.deepEqual(b.extraer([m],view)[0].valores,[[1,2],[3,4]]);
  assert.deepEqual(b.extraer([m],view)[0].carga,[30,40]);
  bytes[3]=30;
  assert.throws(()=>b.extraer([m],view),/eje no creciente/);
});
