const assert=require("node:assert/strict"), {test}=require("node:test");
const E=require("../paginas/taller.js");
test("expediente nuevo no presupone el coche de Manu",()=>{
 const x=E.inicial();assert.equal(x.perfil,"sin_identificar");assert.equal(x.potencia,null);assert.equal(x.dme,"");
 assert.equal(E.siguiente(x).paso,"identificar");
});
test("informe simulado se mantiene como tal y no completa fase",()=>{
 const x=E.inicial(), i=E.evi(JSON.stringify({formato:"titan-testo/1",clase:"simulado",muestras:[{}],resumen:{}}),"demo.json");
 E.guardarEvidencia(x,"referencia",i);assert.equal(x.pasos.referencia.estado,"en_curso");assert.equal(i.clase,"simulado");
 assert.throws(()=>E.guardarEvidencia(x,"identificar",i),/no corresponde/);
 assert.throws(()=>E.guardarEvidencia(x,"referencia",i),/igual/);
});
test("la potencia del 330 no se exporta como parte de otro perfil",()=>{
 const x=E.inicial();x.potencia=E.potenciaInicial();x.perfil="m52tu";
 assert.throws(()=>E.leer(JSON.stringify(x)),/no se mezcla/);
 x.perfil="propio";assert.equal(E.leer(JSON.stringify(x)).potencia.medida,"cv_rueda");
});
test("el resultado de una prueba solo se compara tras declarar condiciones y medida",()=>{
 const p={...E.potenciaInicial(),antes:"160,5",despues:"164,5",protocolo:"Banco ficticio",cambio:"Cambio ficticio"};
 assert.equal(E.resultadoPotencia(p),null);p.equivalente=true;assert.deepEqual(E.resultadoPotencia(p),{delta:4,unidad:"CV en rueda"});
});
test("reapertura conserva estados y elimina metadatos ajenos",()=>{
 const x=E.inicial();x.perfil="m54";x.alias="Proyecto ficticio";x.pasos.diagnostico.estado="revisar";x.otros="no exportar";
 const r=E.leer(JSON.stringify(x));assert.equal(r.alias,"Proyecto ficticio");assert.equal(r.otros,undefined);
 assert.equal(E.siguiente(r).paso,"diagnostico");
});
test("seleccionar vehículo no valida ni habilita una escritura",()=>{
 const x=E.inicial();x.perfil="m54";x.dme="MS43";x.software="430069";
 for(const v of Object.values(x.pasos))v.estado="documentado";
 assert.match(E.siguiente(x).mensaje,/No equivale/);
});
