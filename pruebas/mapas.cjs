const assert=require("node:assert/strict"), {test}=require("node:test");
const m=require("../paginas/mapas.js"), demo=require("../paginas/mapas-demo.js");
const validar=x=>m.leer(JSON.stringify(x));
function evaluar(a=demo(),b=demo(true)){return m.evaluar(validar(a),validar(b));}
test("demo separa diferencia de señal, igualdad de mediana y falta de señal",()=>{
  const r=evaluar(); assert.equal(r.datos,"ficticio");assert.equal(r.mapas[0].celdas[0].delta,1);
  assert.equal(r.mapas[0].zonas[0].delta,1);assert.match(r.mapas[0].veredicto,/no atribuida/);
  assert.equal(r.mapas[1].zonas[0].delta,0);assert.match(r.mapas[1].veredicto,/no prueba equivalencia/);
  assert.equal(r.mapas[2].cobertura,0);assert.match(r.mapas[2].veredicto,/sin evidencia/);
});
test("no compara si difiere vehículo, centralita, firmware o unidad de carga",()=>{
  for(const k of ["vehiculo","centralita","firmware","unidadCarga"]){
    const b=demo(true);b[k]="Otro";assert.throws(()=>evaluar(demo(),b),/No comparable/);
  }
});
test("rechaza datos ficticios contra reales y etiquetas de calibración idénticas",()=>{
  const b=demo(true);b.datos="real";assert.throws(()=>evaluar(demo(),b),/ficticios/);
  b.datos="ficticio";b.calibracion=demo().calibracion;assert.throws(()=>evaluar(demo(),b),/Distingue/);
});
test("cambio de hardware y aviso impiden inferencias a partir del registro",()=>{
  const b=demo(true);b.condiciones.hardware="Distinto";let r=evaluar(demo(),b);
  assert.deepEqual(r.condicionesDistintas,["hardware"]);assert.equal(r.mapas[0].zonas.length,0);
  assert.equal(r.mapas[0].celdas.length,1);
  b.estado="alerta";r=evaluar(demo(),b);assert.match(r.estado,/Alerta registrada/);
});
test("estado no comprobado impide mostrar efecto observado",()=>{
  const b=demo(true);b.estado="no_comprobado";assert.equal(evaluar(demo(),b).mapas[0].cobertura,0);
});
test("definición, ejes o unidades de tabla y de señal no se reconcilian automáticamente",()=>{
  for(const k of ["definicion","unidad","unidadSenal","senal","rpm","carga"]){
    const b=demo(true);b.mapas[0][k]={rpm:[1600,2000,2500],carga:[10,30]}[k]||"Otra";
    assert.match(evaluar(demo(),b).mapas[0].veredicto,/No comparable/);
  }
});
test("menos de tres muestras por lado, unidad incorrecta o datos fuera de la zona no dan cobertura",()=>{
  const b=demo(true);b.muestras[0].rpm=7000;b.muestras[1].senales["avance observado"].unidad="rad";
  const z=evaluar(demo(),b).mapas[0].zonas[0];assert.equal(z.nDespues,2);assert.equal(z.delta,undefined);
});
test("cobertura parcial explícita, sin extrapolar entre zonas",()=>{
  const b=demo(true);b.mapas[0].valores[1][1]+=1;const a=evaluar(demo(),b).mapas[0];
  assert.equal(a.cobertura,1);assert.equal(a.totalZonas,2);assert.match(a.veredicto,/parcial/);
});
test("rechaza formato, tablas inválidas, muestra duplicada y archivo demasiado grande",()=>{
  let x=demo();x.mapas[0].rpm=[1500,1500,2500];assert.throws(()=>validar(x),/Ejes/);
  x=demo();x.muestras[1].t=x.muestras[0].t;assert.throws(()=>validar(x),/crecientes/);
  assert.throws(()=>m.leer("{}"),/Formato/);assert.throws(()=>m.leer(" ".repeat(1048577)),/excede/);
});
test("solo lectura y mapa ausente distinguido del que no cambió",()=>{
  const a=demo(),b=demo(true);b.mapas.splice(2,1);b.mapas[0].valores=a.mapas[0].valores;
  const before=JSON.stringify([a,b]);const ret=m.evaluar(a,b);
  assert.equal(JSON.stringify([a,b]),before);assert.equal(ret.mapas[0].veredicto,"Sin cambios en la tabla");
  assert.match(ret.mapas[2].veredicto,/falta el mapa/);
});
test("sesión portátil conserva los archivos byte por byte y se vuelve a evaluar",()=>{
  const a=JSON.stringify(demo(),null,2)+"\n",b=JSON.stringify(demo(true));
  const guardada=m.guardarSesion(a,b);const [x,y]=m.leerSesion(guardada);
  assert.equal(x,a);assert.equal(y,b);
  assert.deepEqual(m.evaluar(m.leer(x),m.leer(y)),evaluar());
  assert.throws(()=>m.leerSesion("{}"),/No es una sesión/);
  assert.throws(()=>m.guardarSesion("{}",b),/Formato no compatible/);
});
