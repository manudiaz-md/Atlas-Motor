const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), {test}=require("node:test");
const html=fs.readFileSync(require("node:path").join(__dirname,"..","paginas/titan.html"),"utf8");
const code=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
assert.ok(code.length>=2,"Faltan los bloques del simulador");
function entorno(location={protocol:"file:",hostname:""}){
  const nodes=Object.create(null),draw=[];
  const ctx2D=new Proxy({}, {get:(o,k)=>k in o?o[k]:(...a)=>draw.push([k,...a])});
  function elem(){
    return {textContent:"",value:"",width:1000,height:270,handlers:{},children:[],
      addEventListener(k,f){this.handlers[k]=f;},
      replaceChildren(...v){this.children=v;if(v[0]?.value)this.value=v[0].value;},
      append(...v){this.children.push(...v);},getContext(){return ctx2D;}};
  }
  for(const m of html.matchAll(/\bid="([^"]+)"/g)) nodes[m[1]]=elem();
  nodes["panel-rev5"].hidden=/<a\b[^>]*\bid="panel-rev5"[^>]*\bhidden\b/i.test(html);
  const doc={getElementById(k){return nodes[k]??null;},createElement:elem,createTextNode(textContent){return {textContent};}};
  const ctx=vm.createContext({document:doc,location,crypto:require("node:crypto").webcrypto});
  for(const s of code)vm.runInContext(s,ctx);
  const api=vm.runInContext("({parseSession, compareSessions, checks, demo,demoManual,parseTraza,compararTrazas,demoregistro:demoRegistro,rendimiento,leerVolcado,revisarVolcados,convertirHex})",ctx);
  const rendered=k=>nodes[k].children.map(x=>x.children.map(y=>y.textContent).join("")).join(" / ");
  return {nodes,draw,api,rendered};
}
test("demo Bosch: abre, dibuja y no da por reparado el IKE sin lectura anterior",()=>{
  const {nodes,draw,rendered}=entorno();
  nodes.demo.handlers.click();
  assert.match(nodes.source.textContent,/Simulación/);
  assert.match(rendered("delta"),/IKE \/ no comparable/);
  assert.match(rendered("rules"),/hay RPM en DME y no se observan en el cuadro/);
  assert.match(rendered("rules"),/no prueba por sí sola la causa/);
  assert.ok(draw.some(x=>x[0]==="lineTo"));
  assert.match(nodes.summary.textContent,/máx\. 810 rpm/);
});
test("demo manual: conserva las comprobaciones pendientes",()=>{
  const {nodes,rendered}=entorno();
  nodes.manual.handlers.click();
  assert.match(rendered("delta"),/EGS \/ no comparable/);
  assert.match(rendered("rules"),/Embrague · no consta/);
  assert.doesNotMatch(rendered("rules"),/Cuadro Bosch/);
});
test("selector actualiza la gráfica y su unidad",()=>{
  const {nodes}=entorno();nodes.demo.handlers.click();nodes.signal.value="1";nodes.signal.handlers.change();
  assert.match(nodes.summary.textContent,/TENSION.*13\.9 V/);
});
test("clasifica nuevos, persistentes y no vueltos a registrar",()=>{
  const {api}=entorno(), b=JSON.parse(api.demo(true));b.modulos[0].fallos.push("DEMO-03");
  const got=api.compareSessions(api.parseSession(api.demo(false)),api.parseSession(JSON.stringify(b)));
  assert.match(JSON.stringify(got),/nuevo.*DEMO-03.*persiste.*DEMO-02.*no volvió a registrarse.*DEMO-01/);
});
test("rechaza comparaciones de otro coche, simulación con real y fecha invertida",()=>{
  const {api}=entorno(), a=api.parseSession(api.demo(false)), input=JSON.parse(api.demo(true));
  assert.throws(()=>api.compareSessions(a,api.parseSession(JSON.stringify({...input,vehiculo:"OTRO"}))),/vehículos distintos/);
  assert.throws(()=>api.compareSessions(a,api.parseSession(JSON.stringify({...input,fuente:"Captura controlada"}))),/No se mezclan/);
  assert.throws(()=>api.compareSessions(api.parseSession(api.demo(true)),a),/fecha posterior/);
});
test("rechaza fecha imposible, registros de módulo no leído y muestras fuera de orden",()=>{
  const {api}=entorno(), a=JSON.parse(api.demo(true));
  assert.throws(()=>api.parseSession(JSON.stringify({...a,fecha:"2026-02-31T12:00:00Z"})),/Fecha UTC/);
  a.modulos[0].leido=false;assert.throws(()=>api.parseSession(JSON.stringify(a)),/sin lectura/);
  a.modulos[0].leido=true;a.senales[0].muestras=[[3,1],[2,2]]; assert.throws(()=>api.parseSession(JSON.stringify(a)),/fuera de orden/);
});
test("importación real del controlador: JSON válido y error visible para inválido",async()=>{
  const {nodes,api,rendered}=entorno();
  const entrar=async(id,s)=>nodes[id].handlers.change({target:{files:[{size:s.length,text:async()=>s}]}});
  await entrar("before",api.demo(false));await entrar("after",api.demo(true));
  assert.match(rendered("delta"),/persiste/);
  await entrar("after","{");
  assert.equal(nodes.error.hidden,false);assert.match(nodes.error.textContent,/JSON no válido/);
  assert.match(nodes.source.textContent,/Actual: sin cargar/);
});
test("una lectura lenta no pisa la demo al cambiar de caso",async()=>{
  const {nodes,api,rendered}=entorno();let resolve;
  const loading=nodes.after.handlers.change({target:{files:[{size:1024,text:()=>new Promise(r=>resolve=r)}]}});
  nodes.demo.handlers.click();resolve(api.demoManual(true));await loading;
  assert.match(rendered("rules"),/Cuadro Bosch M3/);
});
test("sin URL externas, red ni interfaces de vehículo en el HTML",()=>{
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/<script[^>]*src=|https?:\/\/|navigator\.(?:serial|usb|bluetooth)|\bfetch\(/i);
});
test("demo trazas enseña solo cambios y declara su carácter ficticio",()=>{
  const {nodes,rendered}=entorno();
  nodes.demoTrazas.handlers.click();assert.match(rendered("trazas"),/estado_a → estado_b/);
  assert.doesNotMatch(rendered("trazas"),/FICTICIA_B/);assert.match(nodes.estadoTrazas.textContent,/ficticios/);
  nodes.idB.value="DEMO_M3.C20";nodes.idB.handlers.input();assert.match(rendered("trazas"),/misma familia e índice/);
});
test("parser de traza rechaza repetidos, opciones huérfanas y NETTODAT",()=>{
  const {api}=entorno();
  assert.throws(()=>api.parseTraza("PARAM\n off\nPARAM\n on"),/duplicado/);
  assert.throws(()=>api.parseTraza(" on"),/sin parámetro/);
  assert.throws(()=>api.parseTraza("B 003000 15 A3"),/no reconocida/);
  assert.throws(()=>api.parseTraza("PARAM"),/incompleta/);
});
test("compara CRLF/tabuladores y etiqueta campos ausentes, nunca como cambio",()=>{
  const {api}=entorno();
  const a=api.parseTraza("# FSW\r\nPARAM\r\n\toff\r\nSOLO_A\r\n\ton");
  const b=api.parseTraza("PARAM\n on");
  const r=api.compararTrazas(a,b,"KMB_TEST.C22","kmb_test.c22");
  assert.match(JSON.stringify(r),/off → on.*SOLO_A.*No comparable/);
});
test("importación de trazas impide que una real se compare con la simulación",async()=>{
  const {nodes,rendered}=entorno();nodes.demoTrazas.handlers.click();
  const t="OPCION\n on";
  await nodes.traceA.handlers.change({target:{files:[{size:t.length,name:"FSW_PSW.TRC",text:async()=>t}]}});
  assert.match(rendered("trazas"),/No mezcles/);
});
test("demo de motor compara medianas en dos grupos y deja constancia del n",()=>{
  const {nodes,rendered}=entorno();nodes.demoRend.handlers.click();
  assert.match(rendered("compRend"),/1500–2000 rpm \/ 40–50 % de carga · 17 → 18 °/);
  assert.match(rendered("compRend"),/3 y 3 muestras/);
});
test("motor rechaza otra unidad, otra procedencia o ausencia de confirmación real",()=>{
  const {api}=entorno();const a=JSON.parse(api.demoregistro(false)),b=JSON.parse(api.demoregistro(true));
  a.fuente=b.fuente="Captura controlada";
  assert.throws(()=>api.rendimiento(api.parseSession(JSON.stringify(a)),api.parseSession(JSON.stringify(b)),"AVANCE",false),/Confirma/);
  b.senales.at(-1).unidad="V";
  assert.throws(()=>api.rendimiento(api.parseSession(JSON.stringify(a)),api.parseSession(JSON.stringify(b)),"AVANCE",true),/unidades distintas/);
  b.fuente="Transcripción manual de ISTA-D";
  assert.throws(()=>api.rendimiento(api.parseSession(JSON.stringify(a)),api.parseSession(JSON.stringify(b)),"AVANCE",true),/misma procedencia/);
});
test("motor no une tiempos desplazados ni compara un grupo con menos de tres muestras",()=>{
  const {api}=entorno();const a=api.parseSession(api.demoregistro(false)),b=JSON.parse(api.demoregistro(true));
  b.senales.at(-1).muestras=b.senales.at(-1).muestras.map(([t,v])=>[t+.15,v]);
  assert.equal(api.rendimiento(a,api.parseSession(JSON.stringify(b)),"AVANCE",false).length,0);
  b.senales.at(-1).muestras=[[0,17],[1,18],[3,21],[4,22]];
  assert.equal(api.rendimiento(a,api.parseSession(JSON.stringify(b)),"AVANCE",false).length,0);
});
test("ni con todas las casillas se habilita escritura",()=>{
  const {nodes,rendered}=entorno();
  nodes.reviewGate.handlers.click();assert.match(rendered("gateOutput"),/Respaldo y lecturas repetidas/);
  for(const id of ["gateId","gateBackup","gateCheck","gatePower","gateRecover"])nodes[id].checked=true;
  nodes.reviewGate.handlers.click();
  assert.match(rendered("gateOutput"),/Bloqueado por tensión/);
  assert.doesNotMatch(rendered("gateOutput"),/revisión humana/);
  nodes.gateVoltage.value="13,5";
  nodes.reviewGate.handlers.click();
  assert.match(rendered("gateOutput"),/revisión humana/);
  assert.match(rendered("gateOutput"),/Escritura no disponible/);
});
function archivo(nombre,datos){
  const u=Uint8Array.from(datos);
  return {name:nombre,size:u.length,arrayBuffer:async()=>u.buffer};
}
const hash=bytes=>require("node:crypto").webcrypto.subtle.digest("SHA-256",bytes);
test("BIN: SHA-256, comparación por bytes y rangos sin modificar la entrada",async()=>{
  const {api}=entorno();
  const a=archivo("a.BIN",[1,2,3,4,5]),b=archivo("b.eep",[9,2,3,8,7]);
  const x=await api.leerVolcado(a,hash),y=await api.leerVolcado(b,hash);
  assert.equal(x.hash,require("node:crypto").createHash("sha256").update(Uint8Array.from([1,2,3,4,5])).digest("hex"));
  const c=api.revisarVolcados(x,y);
  assert.equal(c.diferencias,3);assert.equal(JSON.stringify(c.rangos),"[[0,0],[3,4]]");
  assert.deepEqual([...new Uint8Array(await a.arrayBuffer())],[1,2,3,4,5]);
  assert.equal(api.revisarVolcados(x,x).igual,true);
  assert.equal(api.revisarVolcados(x,await api.leerVolcado(archivo("p.bin",[1]),hash)).alineable,false);
});
test("BIN rechaza un archivo ajeno y avisa sobre lecturas uniformes",async()=>{
  const {api}=entorno();
  await assert.rejects(api.leerVolcado(archivo("otro.zip",[1]),hash),/BIN\/EEPROM/);
  await assert.rejects(api.leerVolcado(archivo("vacio.bin",[]),hash),/BIN\/EEPROM/);
  await assert.rejects(api.leerVolcado(archivo("a.bin",[1]),null),/SHA-256/);
  assert.equal((await api.leerVolcado(archivo("todo.eep",[255,255,255]),hash)).repeticion,true);
});
test("BIN en la interfaz muestra las dos huellas y detecta un byte distinto",async()=>{
  const {nodes,rendered}=entorno();
  nodes.binA.files=[archivo("a.bin",[1,2,3])];nodes.binB.files=[archivo("b.bin",[1,4,3])];
  await nodes.leeBin.handlers.click();
  assert.match(rendered("salidaBin"),/Primera copia.*SHA-256.*Segunda copia.*SHA-256.*1 bytes distintos/);
});
test("HEX: 22H y 0x22, complemento a dos y ceros iniciales",()=>{
  const {api}=entorno();
  assert.equal(api.convertirHex("22H","hex",8).dec,"34");
  assert.equal(api.convertirHex("0x22","hex",16).hex,"0x0022");
  assert.equal(api.convertirHex("FF","hex",8).conSigno,"-1");
  assert.equal(api.convertirHex("-128","dec",8).hex,"0x80");
  assert.equal(api.convertirHex("FFFFFFFF","hex",32).dec,"4294967295");
});
test("HEX: rechaza el desbordamiento y entradas ambiguas",()=>{
  const {api}=entorno();
  assert.throws(()=>api.convertirHex("256","dec",8),/no cabe/);
  assert.throws(()=>api.convertirHex("-129","dec",8),/no cabe/);
  assert.throws(()=>api.convertirHex("0x22H","hex",8),/no válido/);
  assert.throws(()=>api.convertirHex("3,4","dec",8),/no válido/);
});
test("HEX desde la interfaz: al pulsar Convertir muestra el resultado",()=>{
  const {nodes,rendered}=entorno();
  nodes.formatoHex.value="hex";nodes.bitsHex.value="8";nodes.valorHex.value="22H";
  nodes.convHex.handlers.click();assert.match(rendered("salidaHex"),/Decimal sin signo · 34/);
});

test("el acceso al panel solo se muestra dentro de TITÁN local",()=>{
  assert.equal(entorno().nodes["panel-rev5"].hidden, true);
  assert.equal(entorno({protocol:"http:",hostname:"127.0.0.1"}).nodes["panel-rev5"].hidden, false);
  assert.equal(entorno({protocol:"http:",hostname:"localhost"}).nodes["panel-rev5"].hidden, true);
});