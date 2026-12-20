const assert=require("node:assert/strict"), {test}=require("node:test");
const E=require("../paginas/preparacion.js");
test("una ficha vacía no afirma que el coche esté listo",()=>{
 const r=E.evaluar(E.inicial());assert.equal(r.resultado,"Faltan comprobaciones");
 assert.equal(r.pasos.length,5);assert.equal(r.noConfirmados.length,8);
});
test("no confunde colector previsto con instalado ni retira incidencias",()=>{
 const x=E.inicial();x.partes.colectores.estado="previsto";
 let r=E.evaluar(x);assert.equal(r.cambios.length,0);
 x.partes.colectores.estado="montado";r=E.evaluar(x);
 assert.match(r.cambios[0].nombre,/tubulares/);assert.match(r.pasos[0].accion,/ITV o un técnico/);
});
test("un fallo de seguridad precede al resto y tiene una prueba de cierre",()=>{
 const x=E.inicial();x.controles.diagnosis.estado="incidencia";x.controles.seguridad.estado="incidencia";
 const r=E.evaluar(x);assert.match(r.pasos[0].nombre,/Frenos/);assert.ok(r.pasos[0].prueba);
});
test("repetida sin observaciones no se da por cerrada",()=>{
 const x=E.inicial();x.controles.gases={estado:"resuelto",observacion:"",repeticion:""};let r=E.evaluar(x);
 assert.match(r.pasos[0].accion,/No consta/);
 x.controles.gases.observacion="Incidencia del taller";x.controles.gases.repeticion="Segunda medición en taller, acta FICTICIA";
 r=E.evaluar(x);assert.ok(!r.pasos.some(p=>/gases/.test(p.nombre)));
});
test("documentación no comprobada o sin referencia se conserva como pendiente",()=>{
 const x=E.inicial();Object.assign(x.partes.admision,{estado:"montado",documentacion:"consultado"});
 assert.match(E.evaluar(x).cambios[0].documentacion,/Sin criterio/);
 x.partes.admision.evidencia="Consulta ficticia del 1 de diciembre";
 assert.equal(E.evaluar(x).cambios[0].documentacion,"Criterio confirmado con ITV o técnico");
});
test("incluso completada, la ficha no sustituye a la estación",()=>{
 const x=E.inicial();
 for(const p of Object.values(x.partes))p.estado="serie";
 for(const c of Object.values(x.controles)){c.estado="revisado";c.observacion="Prueba ficticia";}
 const r=E.evaluar(x);assert.equal(r.pasos.length,0);assert.match(r.resultado,/la ITV decide/);
});
test("rechaza formato incorrecto y valores heredados",()=>{
 assert.throws(()=>E.validar({}),/formato/);
 const x=E.inicial();x.partes.colectores.estado="toString";assert.throws(()=>E.validar(x),/inválida/);
});
