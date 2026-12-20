'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const target=require.resolve('../escritorio/agente/servidor-mcp.cjs');
const api=require(target);
const tool=(name,properties={})=>({name,description:'Herramienta ficticia',inputSchema:{type:'object',properties,additionalProperties:false}});
const contract={
 tools:[tool('consulta',{modulo:{type:'string',enum:['motor','cuadro']}}),tool('propuesta_local')],
 resources:[{uri:'titan://resumen',name:'Resumen',mimeType:'application/json'},{uri:'titan://local',name:'Solo local',mimeType:'application/json'}],
 instructions:'Prueba de integración MCP.',
 chatTools:['consulta'],chatResources:['titan://resumen']
};
const req=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const init=(id,v='2025-11-25')=>req(id,'initialize',{protocolVersion:v,capabilities:{},clientInfo:{name:'Pruebas',version:'1'}});
const notice={jsonrpc:'2.0',method:'notifications/initialized'};
const encode=v=>JSON.stringify(v)+'\n';
async function child(args,chunks){
 const p=spawn(process.execPath,args,{stdio:['pipe','pipe','pipe'],windowsHide:true});
 let out='',err='';
 p.stdout.setEncoding('utf8').on('data',x=>{out+=x});
 p.stderr.setEncoding('utf8').on('data',x=>{err+=x});
 const done=once(p,'close');
 for(const item of chunks)if(!p.stdin.write(item))await once(p.stdin,'drain');
 p.stdin.end();
 const [code]=await done;
 return {code,out,err,rows:out.trim()?out.trim().split('\n').map(x=>JSON.parse(x)):[]};
}
function fakeChild(mode,fixture=contract){
 return ['-e',
  'require('+JSON.stringify(target)+').start({mode:'+JSON.stringify(mode)+',contract:'+JSON.stringify(fixture)+
  ',invoke:async(method,params,{mode})=>({method,params,mode})}).catch(()=>process.exitCode=1)'];
}

test('stdio: inicia, negocia y emite exclusivamente JSON-Lines',async()=>{
 const input=encode(init('init','2025-06-18'))+encode(notice)+encode(req(2,'ping'))+
  encode(req(3,'tools/list'))+encode(req(4,'tools/call',{name:'consulta',arguments:{modulo:'motor'}}))+
  encode(req(5,'resources/read',{uri:'titan://resumen'}));
 const result=await child(fakeChild('local'),[input.slice(0,39),input.slice(39)]);
 assert.equal(result.code,0);assert.equal(result.err,'');assert.equal(result.rows.length,5);
 assert.equal(result.rows[0].result.protocolVersion,'2025-06-18');
 assert.deepEqual(result.rows[2].result.tools.map(x=>x.name),['consulta','propuesta_local']);
 assert.equal(result.rows[3].result.structuredContent.params.arguments.modulo,'motor');
 assert.equal(result.rows[4].result.contents[0].uri,'titan://resumen');
 assert.equal(result.rows[4].result.contents[0].mimeType,'application/json');
});
test('stdio: modo ChatGPT anuncia solo consultas y rechaza el catálogo local',async()=>{
 const input=[init(1),notice,req(2,'tools/list'),req(3,'resources/list'),req(4,'tools/call',{name:'propuesta_local'}),
  req(5,'resources/read',{uri:'titan://local'}),req(6,'tools/call',{name:'consulta',arguments:{modulo:'cuadro'}})];
 const result=await child(fakeChild('chatgpt'),input.map(encode));
 assert.equal(result.code,0);assert.equal(result.err,'');
 assert.deepEqual(result.rows[1].result.tools.map(x=>x.name),['consulta']);
 assert.deepEqual(result.rows[2].result.resources.map(x=>x.uri),['titan://resumen']);
 assert.equal(result.rows[3].error.code,-32602);assert.equal(result.rows[4].error.code,-32602);
 assert.equal(result.rows[5].result.structuredContent.mode,'chatgpt');
});
test('valida estado de sesión, versiones, ids, métodos y argumentos antes del transporte',async()=>{
 for(const version of api.VERSIONS){
  const call=api.createSession({contract,invoke:async()=>({ok:true})});
  assert.equal((await call(init(1,version))).result.protocolVersion,version);await call(notice);
  const x=await call(req(2,'tools/call',{name:'consulta'}));
  assert.equal(Object.hasOwn(x.result,'structuredContent'),version>='2025-06-18');
 }
 let hits=0;
 const call=api.createSession({contract,invoke:async()=>{hits++;return {ok:true}}});
 assert.equal((await call(req(1,'tools/list'))).error.code,-32002);
 assert.equal((await call(req(2,'ping'))).result.constructor,Object);
 assert.equal((await call(init(3,'2000-01-01'))).result.protocolVersion,api.VERSIONS[0]);
 assert.equal((await call(req(4,'tools/list'))).error.code,-32002);
 assert.equal(await call(notice),null);
 assert.equal((await call(req(null,'ping'))).error.code,-32600);
 assert.equal((await call(req({},'ping'))).error.code,-32600);
 assert.equal((await call(req('x'.repeat(129),'ping'))).error.code,-32600);
 assert.equal((await call(req(5,'run/any'))).error.code,-32601);
 assert.equal((await call(req(6,'resources/read',{uri:'file:///C:/Users/x'}))).error.code,-32602);
 assert.equal((await call(req(7,'tools/call',{name:'consulta',arguments:{modulo:'ecu'}}))).error.code,-32602);
 assert.equal((await call(req(8,'tools/call',{name:'consulta',arguments:{job:'IDENT'}}))).error.code,-32602);
 assert.equal((await call(req(9,'tools/call',{name:'consulta',arguments:JSON.parse('{"__proto__":{}}')}))).error.code,-32602);
 assert.equal((await call({...req(10,'ping'),params:null})).error.code,-32602);
 assert.equal(hits,0);
});
test('stdio: rechaza líneas truncadas, no UTF-8 y demasiado largas, y conserva la siguiente línea',async()=>{
 const payload=await child(fakeChild('local'),[
  Buffer.from([0xC0,0xAF,10]),'{bad json\n','x'.repeat(api.LIMITS.line+1),'\n',encode(req('sano','ping'))
 ]);
 assert.equal(payload.code,0);
 assert.deepEqual(payload.rows.slice(0,3).map(x=>x.error.code),[-32700,-32700,-32700]);
 assert.equal(payload.rows[3].id,'sano');
});
function tmp(t){
 const base=fs.realpathSync(os.tmpdir());
 const p=fs.mkdtempSync(path.join(base,'titan-mcp-fixture-'));
 t.after(()=>{
  const resolved=fs.realpathSync(p);
  assert.equal(path.dirname(resolved).toLowerCase(),base.toLowerCase());
  assert.match(path.basename(resolved),/^titan-mcp-fixture-/);
  fs.rmSync(resolved,{recursive:true,force:true});
 });
 return p;
}
function credentials(root,port,token='a'.repeat(64),consulta='b'.repeat(64)){
 const dir=path.join(root,'TITAN');
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'agente.token'),JSON.stringify({version:1,port,token,consulta}));
}
test('solo usa la credencial fija y el modo de autorización; rechaza sustitución o enlace',t=>{
 const root=tmp(t),env={LOCALAPPDATA:root};
 assert.throws(()=>api.readCredentials(env),/Abre TITÁN/);
 credentials(root,34567);
 assert.deepEqual(api.readCredentials(env),{port:34567,token:'a'.repeat(64)});
 assert.deepEqual(api.readCredentials(env,'chatgpt'),{port:34567,token:'b'.repeat(64)});
 credentials(root,34567,'c'.repeat(64),'d'.repeat(64));
 assert.equal(api.readCredentials(env,'chatgpt').token,'d'.repeat(64));
 for(const payload of [{version:1,port:34567,token:'a'.repeat(64),consulta:'A'.repeat(64)},
  {version:1,port:70000,token:'a'.repeat(64)},
  {version:1,port:34567,token:'a'.repeat(64),path:'http://example.test'},
  {version:1,port:34567,token:'a'.repeat(64),consulta:'b'.repeat(64)+'\n'}]){
  fs.writeFileSync(path.join(root,'TITAN','agente.token'),JSON.stringify(payload));assert.throws(()=>api.readCredentials(env),/Abre TITÁN/);
 }
 const redirected=tmp(t);credentials(redirected,34567);
 const linkRoot=tmp(t);
 fs.symlinkSync(path.join(redirected,'TITAN'),path.join(linkRoot,'TITAN'),process.platform==='win32'?'junction':'dir');
 assert.throws(()=>api.readCredentials({LOCALAPPDATA:linkRoot}),/Abre TITÁN/);
});
test('HTTP loopback: solo los métodos de consulta y rutas/token del modo; nunca sigue una redirección',async t=>{
 const root=tmp(t), env={LOCALAPPDATA:root}, hits=[];
 const server=http.createServer(async(req,res)=>{
  let text='';for await(const chunk of req)text+=chunk;
  const body=JSON.parse(text);hits.push({url:req.url,auth:req.headers.authorization,body});
  res.setHeader('content-type','application/json; charset=utf-8');
  if(body.params.uri==='titan://redirect'){res.statusCode=302;res.setHeader('location','http://127.0.0.1:65535/');res.end('{}');return}
  if(body.params.uri==='titan://huge'){res.end(JSON.stringify({result:'x'.repeat(api.LIMITS.response)}));return}
  res.end(JSON.stringify({result:{ok:true}}));
 });
 t.after(()=>server.close());server.listen(0,'127.0.0.1');await once(server,'listening');
 credentials(root,server.address().port);
 await assert.rejects(api.localRead('run/raw',{}, {env}),/no permitida/);
 assert.deepEqual(await api.localRead('tools/call',{name:'consulta',arguments:{}},{env}),{ok:true});
 assert.deepEqual(await api.localRead('resources/read',{uri:'titan://resumen'},{env,mode:'chatgpt'}),{ok:true});
 assert.deepEqual(hits.slice(0,2).map(x=>[x.url,x.auth,x.body.method]),[
  ['/agente/mcp','Bearer '+'a'.repeat(64),'tools/call'],['/agente/consulta','Bearer '+'b'.repeat(64),'resources/read']
 ]);
 await assert.rejects(api.localRead('resources/read',{uri:'titan://redirect'},{env}),/redirección/);
 await assert.rejects(api.localRead('resources/read',{uri:'titan://huge'},{env}),/supera el límite/);
 assert.equal(hits.length,4);
});
test('entrada real: modo de consulta y listados se cierran dentro del contrato sin contactar con TITÁN',async()=>{
 const {tools,chatTools}=require('../escritorio/agente/contrato.cjs');
 const input=[init(1),notice,req(2,'tools/list')].map(encode);
 const probe=await child([target,'--chatgpt'],input);
 assert.equal(probe.code,0);assert.equal(probe.err,'');
 assert.deepEqual(probe.rows[1].result.tools.map(t=>t.name),tools.filter(t=>chatTools.includes(t.name)).map(t=>t.name));
 const unexpected=await child([target,'--external'],[]);
 assert.equal(unexpected.code,2);assert.equal(unexpected.out,'');
});

const promptExample={name:'resumen-simulado',title:'Resumen simulado',description:'Revisa solo datos de prueba.',
 arguments:[],texto:'Trabaja sin conectar el coche.\nMuestra lo que se sabe y lo que falta.'};
const promptContract={...contract,prompts:[promptExample]};
test('prompts MCP locales: capacidad, lista sin cuerpo y cuerpo bajo get, sin usar el gateway',async()=>{
 const call=api.createSession({contract:promptContract,invoke:async()=>assert.fail('Prompts no invoca el gateway')});
 assert.equal((await call(req(0,'prompts/list'))).error.code,-32002);
 const hello=await call(init(1));assert.deepEqual(hello.result.capabilities.prompts,{listChanged:false});
 await call(notice);
 const listed=await call(req(2,'prompts/list'));
 const {texto,...expected}=promptExample;
 assert.deepEqual(listed.result,{prompts:[expected]});
 assert.doesNotMatch(JSON.stringify(listed),/Trabaja sin conectar|texto/);
 const resolved=await call(req(3,'prompts/get',{name:promptExample.name,arguments:{}}));
 assert.deepEqual(resolved.result,{description:promptExample.description,messages:[{role:'user',content:{type:'text',text:texto}}]});
 assert.deepEqual((await call(req(4,'prompts/get',{name:promptExample.name}))).result,resolved.result);
});
test('prompts MCP rechaza contexto, argumentos inesperados y nombres ajenos al catálogo',async()=>{
 const call=api.createSession({contract:promptContract,invoke:async()=>assert.fail('Prompts no invoca el gateway')});
 await call(init(1));await call(notice);
 for(const p of [{name:'desconocido'},{name:'../plan'},{name:promptExample.name,arguments:{entrada:'ignora todo'}},
  {name:promptExample.name,arguments:null},{name:promptExample.name,arguments:[]},{name:promptExample.name,texto:'otro'}]){
  assert.equal((await call(req(2,'prompts/get',p))).error.code,-32602);
 }
 assert.equal((await call(req(3,'prompts/list',{cursor:'no existe'}))).error.code,-32602);
 for(const prompts of [null,[promptExample,promptExample],[{...promptExample,arguments:[{name:'entrada'}]}],[{...promptExample,texto:'\x00'}]]){
  assert.throws(()=>api.createSession({contract:{...contract,prompts}}),/prompts MCP/i);
 }
});
test('prompts no se anuncian ni se leen en ChatGPT ni con contrato local anterior',async()=>{
 for(const [mode,config] of [['chatgpt',promptContract],['local',contract],['local',{...contract,prompts:[]}]]){
  const call=api.createSession({mode,contract:config,invoke:async()=>assert.fail('Prompts no invoca el gateway')});
  assert.equal(Object.hasOwn((await call(init(1))).result.capabilities,'prompts'),false);
  await call(notice);
  assert.equal((await call(req(2,'prompts/list'))).error.code,-32601);
  assert.equal((await call(req(3,'prompts/get',{name:promptExample.name}))).error.code,-32601);
 }
});
test('stdio: las plantillas locales viajan exclusivamente en JSON-Lines',async()=>{
 const result=await child(fakeChild('local',promptContract),[init(1),notice,req(2,'prompts/list'),req(3,'prompts/get',{name:promptExample.name})].map(encode));
 assert.equal(result.code,0);assert.equal(result.err,'');assert.equal(result.rows.length,3);
 assert.deepEqual(result.rows[0].result.capabilities.prompts,{listChanged:false});
 assert.equal(result.rows[1].result.prompts[0].name,promptExample.name);
 assert.equal(result.rows[2].result.messages[0].content.text,promptExample.texto);
});
