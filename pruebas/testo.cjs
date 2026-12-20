const assert=require("node:assert/strict"),{test}=require("node:test");
const fs=require("node:fs"),path=require("node:path"),T=require("../paginas/testo.js");
const sample=fs.readFileSync(path.join(__dirname,"../ejemplos/TestO - Muestra simulada.csv"),"utf8");
const min=(rows)=>"Time;Engine speed;Intake VANOS actual position;Intake VANOS setpoint\ns;rpm;deg CRK;deg CRK\n"+rows;
test("muestra v2: 20 canales, 11 filas, RMSE por separado y máximo rastreable",()=>{
 const x=T.importar(sample),r=T.evaluar(x);
 assert.equal(x.canales.length,20);assert.equal(r.n,11);assert.equal(r.rpmMax,6050);
 assert.ok(Math.abs(r.admision.rmse-Math.sqrt(0.87/11))<1e-10);
 assert.ok(Math.abs(r.escape.rmse-Math.sqrt(0.75/11))<1e-10);
 assert.equal(r.admision.pico.t,0);assert.equal(r.escape.pico.t,.3);
 assert.equal(x.muestras[4].picado3,-2.25);assert.equal(x.muestras[4].integradorB1,-2.1);
 assert.deepEqual(r.cargaPorMapa,{inyeccion:false,encendido:false,vanos:false});
});
test("BOM, comillas, coma decimal y CRLF",()=>{
 const x=T.importar("\uFEFF"+min('0,35;2050;"110,5";110\r\n'));
 assert.equal(x.muestras[0].t,.35);assert.equal(T.evaluar(x).admision.rmse,.5);
});
test("si falta consigna o el valor no hay evidencia; un vacío no es cero",()=>{
 const x=T.importar(min("0;2500;;110\n0.1;2520;111;110"));
 const r=T.evaluar(x);assert.equal(r.admision.pares,1);assert.equal(r.admision.faltan,1);
 assert.equal(r.escape.rmse,null);
});
test("rechaza unidad física incorrecta, canal duplicado y fila irregular",()=>{
 const s=min("0;2000;10;12");
 assert.throws(()=>T.importar(s.replace("deg CRK","rad")),/Unidad no compatible/);
 assert.throws(()=>T.importar(s.replace("Intake VANOS actual position","Intake VANOS setpoint")),/duplicado/);
 assert.throws(()=>T.importar(min("0;2000;10")),/número de columnas/);
});
test("rechaza tiempo repetido o desordenado en vez de reordenar una captura",()=>{
 for(const z of ["0","0.1"])assert.throws(()=>T.importar(min("0.1;2000;10;12\n"+z+";2000;10;12")),/no creciente/);
});
test("las pausas se marcan sin rellenar ni hacer una recomendación mecánica",()=>{
 const r=T.evaluar(T.importar(min("0;2000;110;110\n0.8;2100;111;110")));
 assert.equal(r.saltos.length,1);assert.equal(r.admision.pares,2);assert.match(r.limite,/no diagnóstico/);
});
test("carga explícita por mapa no se mezcla con carga genérica",()=>{
 const r=T.evaluar(T.importar("Time;Engine speed;Engine load;maf_iga\ns;rpm;mg/stroke;mg/stk\n0;2100;400;410\n"));
 assert.deepEqual(r.cargaPorMapa,{inyeccion:false,encendido:true,vanos:false});
});
