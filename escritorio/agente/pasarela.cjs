'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {tools,resources,chatTools,chatResources,valid}=require('./contrato.cjs');
const {equal,issue,publish}=require('./token.cjs');
const {crearMotor}=require('./planes.cjs');
const {redacted,redactText}=require('../almacen-rev6.cjs');
const {orientativa}=require('../taller-rev6.cjs');
const {analizar}=require('../../banco analisis.js');
const limites=require('../limites-mapas.json');
const catalogo=require('../catalogo-rev6.cjs');
const glosario=require('../glosario-de.json');
const fichas=require('../../docs/fichas/inventario-ampliado.json');
const allowed=new Map(tools.map(x=>[x.name,x]));
const knownRes=new Set(resources.map(x=>x.uri));
const fixture={modelo:'BMW 330Ci E46',ano:2001,motor:'M54B30',dme:'MS43',caja:'convertida a manual',donantes:['GM5','módulo de luces'],banco:'cuadro Bosch M3'};
const shaText=s=>createHash('sha256').update(s).digest('hex');
const isObject=x=>x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>isObject(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const ref=x=>typeof x==='string'&&/^[a-zA-Z0-9-]{8,80}$/.test(x);
function err(status,message){return Object.assign(Error(message),{status});}
function leerBody(req,max=65536){
 return new Promise((ok,no)=>{
  const n=Number(req.headers['content-length']);
  if(!Number.isSafeInteger(n)||n<2||n>max||req.headers['transfer-encoding']||req.headers['content-type']!=='application/json'){
   req.resume();no(err(400,'JSON local no válido.'));return;
  }
  let size=0;const chunks=[];
  req.on('data',x=>{size+=x.length;if(size<=n)chunks.push(x);});
  req.on('error',()=>no(err(400,'Solicitud incompleta.')));
  req.on('aborted',()=>no(err(400,'Solicitud incompleta.')));
  req.on('end',()=>{if(size!==n){no(err(400,'Tamaño no válido.'));return;}
   try{ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{no(err(400,'JSON local no válido.'));}
  });
 });
}
function createAgent({workshop,store,pin,clock=Date.now,credentials=issue(),browserKey=issue().token,noTokenFile=false,localAppData}){
 const copies=new Map(), history=[], simulated=new Map();let bank=null,locked=false,ready=noTokenFile,clearToken=()=>{};
 function log(x){
  const limited=redacted({fecha:new Date(clock()).toISOString(),modo:'demo',...x});
  store.registrar(limited);
  return limited;
 }
 const list=()=>[...copies.values()].slice(-100);
 const panelAudit=e=>log({tipo:'plan local',evento:e?.evento??'control',id:e?.id??e?.planId??null,
   actor:e?.actor??'usuario local en simulación',resultado:e?.estado??null});
 const motor=crearMotor({clock,pin,readSafety:async({paso})=>{
  const copy=list().findLast(x=>x.modulo===paso.modulo);
  const verificada=!!copy&&workshop.verificarCopiaAgente?.({modulo:paso.modulo,sha256:copy.huella})===true;
  return {conectado:true,contacto:true,velocidad:0,tension:13.4,cargador:true,cable:'K+DCAN',
   copia:{verificada,mismaSesion:verificada,modulo:paso.modulo},banco:{pieza:['motor','cuadro'].includes(paso.modulo),verificado:false,enBanco:true}};
 },runStep:async({modo,paso,indice})=>{
  if(modo!=='demo')throw Error('Solo simulación.');
  if(paso.tipo==='borrado-averias'){
   const out=await workshop.action({modo:'demo',modulo:paso.modulo,accion:'borrar-averias',destino:'banco',confirmado:true});
   const post=await workshop.action({modo:'demo',modulo:paso.modulo,accion:'leer-averias',destino:'banco'});
   return {esperado:{cuenta:0},observado:{cuenta:Array.isArray(post?.averias)&&out?.modo==='demo'?post.averias.length:-1}};
  }
  const key=paso.modulo+':'+paso.tipo;simulated.set(key,indice);
  return {esperado:{paso:indice},observado:{paso:simulated.get(key)}};
 },audit:panelAudit});
 function restrictParams(args){
  const found={};
  if(args?.modulo)found.modulo=args.modulo;
  if(args?.protocolo)found.protocolo=args.protocolo;
  if(args?.tabla)found.tabla=args.tabla;
  if(ref(args?.id))found.id=args.id;
  if(args?.pasos)found.pasos=args.pasos.map(x=>({tipo:x.tipo,modulo:x.modulo}));
  if(args?.csv)found.caracteresCSV=args.csv.length;
  if(args?.valores)found.cantidadValores=args.valores.length;
  if(args?.termino)found.terminoLength=args.termino.length;
  if(args?.primera||args?.segunda)found.referencias=2;
  return found;
 }
 async function tool(name,args){
  if(name==='estado-conexion')return {modo:'demo',vehiculo:'sin conectar',cable:'no consultado',aprobacion:'Solo en TITÁN'};
  if(name==='historial-coche')return {modo:'demo',expediente:fixture,sesion:history.slice(-40)};
  if(name==='listar-copias')return {modo:'demo',copias:list()};
  if(name==='comparar-copias'){
   const a=copies.get(args.primera),b=copies.get(args.segunda);
   if(!a||!b||a.modulo!==b.modulo||a.variante!==b.variante)throw err(409,'Solo se comparan dos copias de la sesión, del mismo módulo y variante.');
   return {modo:'demo',modulo:a.modulo,coinciden:a.huella===b.huella};
  }
  if(name==='leer-mapa'){
   const bound=limites.tablas[args.tabla];return {modo:'demo',tabla:args.tabla,unidad:'ficticia',valores:[bound.min,bound.max]};
  }
  if(name==='comparar-bin')return {comparacion:'solo huellas aportadas',coinciden:args.primera.toLowerCase()===args.segunda.toLowerCase()};
  if(name==='preparar-bin'){
   const bound=limites.tablas[args.tabla];
   if(args.valores.some(x=>x<bound.min||x>bound.max))throw err(422,'Candidato ficticio fuera de límites. Rechazado antes del emulador.');
   return {modo:'demo',estado:'solo análisis',tabla:args.tabla,huellaCaso:shaText(JSON.stringify(args.valores)),
    grabable:false,detalle:'No se generó ningún BIN. El emulador y los límites BMW reales no están activos.'};
  }
  if(name==='analizar-prueba-banco'){
   const {serie,...summary}=analizar(args.csv,args.protocolo);
   bank=summary;return summary;
  }
  if(name==='explicar-averia'){
   const v=redactText(args.termino);if(v!==args.termino)throw err(400,'El término contiene un identificador privado.');
   const x=orientativa(v);
   return typeof x==='string'&&x!==v?{traduccion:x,alcance:'orientativa; no es diagnóstico'}:{mensaje:'Sin traducción concluyente en el glosario.',alcance:'orientativa'};
  }
  if(name==='estado-operacion')return motor.estado(args.id);
  if(name==='preparar-plan')return motor.preparar(args.pasos);
  if(name.startsWith('preparar-'))return motor.preparar([{tipo:name.slice('preparar-'.length),modulo:args.modulo}]);
  const accion={'identificar-modulo':'identificar','leer-averias':'leer-averias','datos-en-vivo':'datos-vivo'}[name];
  if(!accion)throw err(404,'Herramienta no disponible.');
  const out=await workshop.action({modo:'demo',modulo:args.modulo,accion,destino:'banco'});
  if(out?.modo!=='demo')throw err(502,'Se rechazó una respuesta que no era simulada.');
  const {copia,...safe}=out;
  if(copia&&accion==='identificar'&&typeof copia.sha256==='string'){
   const same=list().find(x=>x.modulo===args.modulo&&x.variante===out.variante&&x.huella===copia.sha256);
   if(!same){const id=randomUUID();copies.set(id,{id,modulo:args.modulo,variante:out.variante,huella:copia.sha256});}
  }
  return safe;
 }
 function recurso(uri){
  const kind=uri.slice('titan://'.length);
  switch(kind){
   case 'catalogo':return catalogo.publicCatalog();
   case 'fichas':return fichas;
   case 'glosario':return glosario;
   case 'expediente':return fixture;
   case 'copias':return {modo:'demo',copias:list()};
   case 'bin':return {modo:'demo',binDisponible:false,alcance:'solo metadatos declarados; no se sirven bytes'};
   case 'banco':return bank??{modo:'demo',analisis:null};
   default:throw err(404,'Recurso no disponible.');
  }
 }
 const exactPaths=new Set(['/agente/panel','/agente/mcp','/agente/consulta','/agente/panel-list','/agente/panel-aprobar']);
 function accepts(p){return exactPaths.has(p);}
 const humans=new Set(['/agente/panel-list','/agente/panel-aprobar']);
 async function handle(req,send,host){
  const p=req.url;
  if(!ready||req.socket.remoteAddress!=='127.0.0.1'||req.headers.forwarded||req.headers['x-forwarded-for']||req.headers['x-forwarded-host'])
   return send(403,{error:'Agente solo local e iniciado.'});
  if(p==='/agente/panel'&&req.method==='GET'){
   const html=fs.readFileSync(path.join(__dirname,'panel.html'),'utf8').replace('__BROWSER_SESSION__',browserKey);
   return send(200,Buffer.from(html),'text/html; charset=utf-8');
  }
  if(req.method!=='POST')return send(403,{error:'Ruta no permitida.'});
  const human=humans.has(p),chat=p==='/agente/consulta';
  if(human){
   if(req.headers.origin!=='http://'+host||req.headers.authorization||!equal(req.headers['x-session'],browserKey))return send(403,{error:'Solo puedes aprobar desde el panel local de TITÁN.'});
  }else{
   const expected=chat?credentials.consulta:credentials.token;
   if(req.headers.origin||req.headers['x-session']||!equal(/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization??'')?.[1],expected))return send(401,{error:'Permiso local incorrecto.'});
  }
  if(locked)return send(409,{error:'Hay otra operación del agente en curso.'});
  locked=true;let marker=null;
  try{
   const data=await leerBody(req,human?4096:65536);
   if(p==='/agente/panel-list'){
    if(!exact(data,[]))throw err(400,'No se admiten parámetros.');
    return send(200,{planes:motor.listar()});
   }
   if(p==='/agente/panel-aprobar'){
    if(!exact(data,['id','pin','alcance'])||!ref(data.id)||typeof data.pin!=='string'||!['todo','paso'].includes(data.alcance))throw err(400,'Aprobación no válida.');
    const {id,pin,alcance}=data;data.pin=null;
    return send(200,{plan:await motor.aprobar({id,pin,alcance})});
   }
   if(!exact(data,['method','params']))throw err(400,'Solicitud MCP no válida.');
   if(data.method==='tools/call'){
    if(!exact(data.params,['name','arguments']))throw err(400,'Argumentos no válidos.');
    const {name,arguments:args}=data.params,def=allowed.get(name);
    if(!def||chat&&!chatTools.includes(name))throw err(403,'Herramienta fuera de la lista permitida.');
    if(!valid(def.inputSchema,args))throw err(400,'Argumentos no válidos.');
    marker={tipo:'llamada MCP',cliente:chat?'ChatGPT Desktop':'Claude local',herramienta:name,parametros:restrictParams(args)};
    log({...marker,resultado:'solicitado'});
    const result=redacted(await tool(name,args));
    const ev={herramienta:name,resultado:'correcto',id:ref(result?.id)?result.id:null};
    log({...marker,...ev});history.push({...ev,fecha:new Date(clock()).toISOString()});if(history.length>100)history.shift();
    return send(200,{result});
   }
   if(data.method==='resources/read'){
    if(!exact(data.params,['uri'])||!knownRes.has(data.params.uri)||chat&&!chatResources.includes(data.params.uri))throw err(403,'Recurso fuera de la lista permitida.');
    marker={tipo:'recurso MCP',cliente:chat?'ChatGPT Desktop':'Claude local',recurso:data.params.uri};
    log({...marker,resultado:'correcto'});
    return send(200,{result:redacted(recurso(data.params.uri))});
   }
   throw err(403,'Operación MCP no permitida.');
  }catch(e){
   if(marker){try{log({...marker,resultado:'rechazado'});}catch{}}
   const status=Number.isInteger(e.status)&&e.status>=400&&e.status<=599?e.status:human?403:409;
   return send(status,{error:e.status?redactText(e.message):human?'No se aprobó. Comprueba el PIN, la vigencia y las protecciones.':'No se completó la operación simulada.'});
  }finally{locked=false;}
 }
 function start(port){if(!noTokenFile){clearToken=publish(port,credentials,localAppData);ready=true;}}
 return {accepts,handle,start,close:()=>{ready=false;clearToken();}};
}
module.exports={createAgent};
