const assert=require("node:assert/strict"),{test}=require("node:test");
const M=require("../paginas/checksums-ms43");
test("CRC reflejado con semilla explícita y vector ARC de control",()=>{
 const b=new TextEncoder().encode("123456789");assert.equal(M.crc(0,b),0xbb3d);assert.notEqual(M.crc(0x3936,b),0xbb3d);
});
test("rechaza parciales y longitudes no exactas",()=>{
 for(const size of [0,65536,524287,524289])assert.throws(()=>M.verificar(new ArrayBuffer(size)),/512 KiB/);
});
test("no emite integridad de BIN con solo las etiquetas de versión",()=>{
 const b=new Uint8Array(524288),v=new TextEncoder().encode("430069");b.set(v,0x6ffba);b.set(v,0x70042);
 const original=Buffer.from(b);assert.throws(()=>M.verificar(b.buffer),/estructura alterada/);assert.deepEqual(Buffer.from(b),original);
});
