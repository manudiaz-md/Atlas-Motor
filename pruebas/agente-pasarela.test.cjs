'use strict';
const { bastidorFicticio } = require('./datos-privacidad-ficticios.cjs');
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const iniciar=require('../app/iniciar.cjs');
const {publish,issue}=require('../agente/token.cjs');
const cred={token:'a'.repeat(64),consulta:'b'.repeat(64)},browser='c'.repeat(64),launch='d'.repeat(64);
function temp(t){
 const b=fs.realpathSync(os.tmpdir()),d=fs.mkdtempSync(path.join(b,'titan-agente-'));
 t.after(()=>{if(path.dirname(d)===b&&path.basename(d).startsWith('titan-agente-'))fs.rmSync(d,{recursive:true,force:true});});return d;
}
test('pasarela real local: Claude propone, ChatGPT consulta, y solo el panel con PIN decide',async t=>{
 const root=temp(t);let now=Date.parse('2026-12-20T14:00:00Z'),opened;
 const server=iniciar({root,clock:()=>now,openBrowser:u=>{opened=u;},runCatalog:()=>a.fail('No tocar hardware.'),agentDemo:{pin:'635819',credentials:cred,browserKey:browser,launchKey:launch,noTokenFile:true}});
 t.after(()=>server.close());if(!server.listening)await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 const call=async(path,body,headers={})=>{
  const r=await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  return {status:r.status,...await r.json()};
 };
 const std=(name,args={},token=cred.token,route='/agente/mcp')=>call(route,{method:'tools/call',params:{name,arguments:args}},{Authorization:'Bearer '+token});
 const panel=(name,args)=>call('/agente/panel-'+name,args,{Origin:url,'X-Session':browser});
 a.equal(opened,url+'/agente/panel?clave='+launch);
 const denied=await fetch(url+'/agente/panel');a.equal(denied.status,403);a.doesNotMatch(await denied.text(),new RegExp(browser));
 a.equal((await panel('list',{})).status,403);
 a.equal((await fetch(url+'/agente/panel?clave='+'f'.repeat(64))).status,403);
 const bootstrap=await fetch(opened);a.equal(bootstrap.status,200);
 a.equal(bootstrap.headers.get('referrer-policy'),'no-referrer');
 a.equal(bootstrap.headers.get('cache-control'),'no-store');
 const html=await bootstrap.text();
 a.match(html,new RegExp(browser));a.doesNotMatch(html,new RegExp(cred.token+'|'+cred.consulta+'|'+launch));
 const replay=await fetch(opened);a.equal(replay.status,403);a.doesNotMatch(await replay.text(),new RegExp(browser));
 a.equal((await std('estado-conexion',{},'f'.repeat(64))).status,401);
 a.equal((await std('leer-averias',{modulo:'motor'},cred.consulta,'/agente/consulta')).result.modo,'demo');
 a.equal((await std('leer-averias',{modulo:'motor'},cred.token,'/agente/consulta')).status,401);
 a.equal((await std('preparar-plan',{pasos:[{tipo:'servicio',modulo:'cuadro'}]},cred.consulta,'/agente/consulta')).status,403);
 a.equal((await std('identificar-modulo',{modulo:'motor',VIN:bastidorFicticio})).status,400);
 a.equal((await std('identificar-modulo',{modulo:'motor'})).result.modo,'demo');
 a.equal((await std('preparar-bin',{tabla:'avance-demo',valores:[10]})).status,422);
 const created=(await std('preparar-plan',{pasos:[{tipo:'borrado-averias',modulo:'motor'},{tipo:'adaptacion',modulo:'motor'}]}));
 a.equal(created.status,200,JSON.stringify(created));const {id}=created.result;
 a.equal(created.result.estado,'propuesto');
 a.equal((await std('aprobar',{id,pin:'635819'})).status,403);
 a.equal((await call('/agente/panel-aprobar',{id,pin:'635819',alcance:'todo'},{Origin:url,'X-Session':cred.token})).status,403);
 const twoModules=await std('preparar-plan',{pasos:[{tipo:'codificacion',modulo:'cuadro'},{tipo:'codificacion',modulo:'luces'}]});
 a.equal(twoModules.status,200);
 a.equal(twoModules.result.aprobacionPorModulo,true);
 const notBulk=await panel('aprobar',{id:twoModules.result.id,pin:'635819',alcance:'todo'});
 a.equal(notBulk.status,409);a.match(notBulk.error,/más de un módulo/);
 a.equal((await panel('list',{})).planes.find(p=>p.id===twoModules.result.id).estado,'propuesto');
 const wrong=await panel('aprobar',{id,pin:'123456',alcance:'todo'});a.equal(wrong.status,403);
 a.equal(wrong.pin.retryAfterMs,60000);
 a.equal((await panel('aprobar',{id,pin:'635819',alcance:'todo'})).status,429);
 now=wrong.pin.retryAt;
 const first=await panel('aprobar',{id,pin:'635819',alcance:'paso'});
 a.equal(first.status,200,JSON.stringify(first));a.equal(first.plan.estado,'pendiente');
 a.equal(first.plan.pasos[0].estado,'verificado');a.equal(first.plan.pasos[1].estado,'pendiente');
 const last=await panel('aprobar',{id,pin:'635819',alcance:'todo'});
 a.equal(last.plan.estado,'terminado');
 const dir=path.join(root,'copias','Simulación','Motor');
 const captured=fs.readdirSync(dir).find(x=>x.endsWith('.json'));
 a.ok(captured);fs.appendFileSync(path.join(dir,captured),' ');
 const altered=(await std('preparar-plan',{pasos:[{tipo:'adaptacion',modulo:'motor'}]})).result;
 const afterTampering=await panel('aprobar',{id:altered.id,pin:'635819',alcance:'todo'});
 a.equal(afterTampering.plan.estado,'bloqueado');
 const audit=fs.readFileSync(path.join(root,'registro-local.jsonl'),'utf8');
 a.match(audit,/preparar-plan/);a.doesNotMatch(audit,new RegExp('635819|123456(?=")|' + bastidorFicticio + '|Bearer'));
 a.equal((await fetch(url+'/agente/panel')).status,403);
});
test('archivo de credenciales local se publica y se retira sin reutilizar las dos credenciales',t=>{
 const root=temp(t),c=issue(),close=publish(32101,c,root);
 const file=path.join(root,'TITAN','agente.token');
 try{
  a.notEqual(c.token,c.consulta);
  a.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{version:1,port:32101,...c});
  if(process.platform!=='win32')a.equal(fs.statSync(file).mode&0o077,0);
 }finally{close();}
 a.equal(fs.existsSync(file),false);
});


test('cliente MCP stdio conversa con TITÁN real en modo demo usando la ACL Windows',async t=>{
 const root=temp(t);let now=Date.parse('2026-12-20T14:00:00Z'),opened;
 const server=iniciar({root,clock:()=>now,openBrowser:u=>{opened=u;},runCatalog:()=>a.fail('No tocar hardware.'),agentDemo:{pin:'635819',credentials:cred,localAppData:root}});
 t.after(()=>server.close());if(!server.listening)await once(server,'listening');
 const proc=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'..','agente','servidor-mcp.cjs')],
  {env:{...process.env,LOCALAPPDATA:root},windowsHide:true,stdio:['pipe','pipe','pipe']});
 t.after(()=>proc.kill());
 const lines=require('node:readline').createInterface({input:proc.stdout});
 const sent=(data)=>proc.stdin.write(JSON.stringify(data)+'\n');
 const exchange=async(id,method,params)=>{
  const reply=once(lines,'line',{signal:AbortSignal.timeout(6000)});
  sent({jsonrpc:'2.0',id,method,params});
  const [line]=await reply;const r=JSON.parse(line);
  a.equal(r.id,id);a.ok(r.result,JSON.stringify(r));return r.result;
 };
 await exchange(1,'initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'Prueba local',version:'1.0'},capabilities:{}});
 sent({jsonrpc:'2.0',method:'notifications/initialized'});
 const fault=await exchange(2,'tools/call',{name:'leer-averias',arguments:{modulo:'motor'}});
 a.equal(fault.structuredContent?.averias?.length,2);
 const plan=await exchange(3,'tools/call',{name:'preparar-plan',arguments:{pasos:[{tipo:'borrado-averias',modulo:'motor'},{tipo:'adaptacion',modulo:'motor'}]}});
 a.equal(plan.structuredContent?.estado,'propuesto');
 a.equal(plan.structuredContent?.pasos?.length,2);
 proc.stdin.end();
 const [code]=await once(proc,'close',{signal:AbortSignal.timeout(6000)});
 a.equal(code,0);
});


test('bloqueo de aprobación: espera exponencial, décimo error terminal y propuestas invalidadas',async t=>{
 const root=temp(t),start=Date.parse('2026-12-20T14:00:00Z');let clock=start;
 const server=iniciar({root,clock:()=>clock,runCatalog:()=>a.fail('No tocar hardware.'),agentDemo:{
  pin:'635819',credentials:cred,browserKey:browser,launchKey:launch,noTokenFile:true}});
 t.after(()=>server.close());if(!server.listening)await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 a.equal((await fetch(url+'/agente/panel?clave='+launch)).status,200);
 const post=async(path,data,auth)=>{
  const r=await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(data)});
  return {status:r.status,...await r.json()};
 };
 const std=(name,args)=>post('/agente/mcp',{method:'tools/call',params:{name,arguments:args}},{Authorization:'Bearer '+cred.token});
 const panel=(name,args)=>post('/agente/panel-'+name,args,{Origin:url,'X-Session':browser});
 const plan=()=>std('preparar-plan',{pasos:[{tipo:'adaptacion',modulo:'motor'}]});
 const pin=(id,input)=>panel('aprobar',{id,pin:input,alcance:'todo'});
 for(let i=1;i<=10;i++){
  const p=await plan();a.equal(p.status,200);
  const x=await pin(p.result.id,'000000');
  a.equal(x.pin.fallos,i);
  if(i<10){
   a.equal(x.status,403);a.equal(x.pin.retryAfterMs,60000*2**(i-1));
   const denied=await pin(p.result.id,'635819');
   a.equal(denied.status,429);a.equal(denied.pin.fallos,i);
   clock=x.pin.retryAt;
  }else{
   a.equal(x.status,423);a.equal(x.pin.permanente,true);
   const p2=await pin(p.result.id,'635819');a.equal(p2.status,423);
   const p3=await plan();a.notEqual(p3.status,200);
   const view=await panel('list',{});
   a.equal(view.pin.permanente,true);a.ok(view.planes.every(y=>['caducado','bloqueado'].includes(y.estado)));
   a.equal(view.planes.at(-1).pasos[0].estado,'invalidado');
  }
 }
});

test('la pasarela vuelve a leer y guardar para el siguiente módulo antes de su PIN separado',async t=>{
 const root=temp(t), values=new Map(), actions=[];
 const nueva=(modulo)=>{const sha256=(values.get(modulo)||'')+'copia';values.set(modulo,sha256);return {modo:'demo',modulo,variante:'FICTICIA',identidad:[{clave:'PRUEBA',valor:1}],copia:{sha256}};};
 const workshop={
  action:async x=>{actions.push(['lectura',x.modulo,x.accion]);a.equal(x.modo,'demo');return nueva(x.modulo);},
  refrescarCopiaAgente:async ({modulo})=>{actions.push(['copia nueva',modulo]);return nueva(modulo);},
  verificarCopiaAgente:({modulo,sha256})=>values.get(modulo)===sha256,
 };
 const server=iniciar({root,workshop,agentDemo:{pin:'635819',credentials:cred,browserKey:browser,launchKey:launch,noTokenFile:true}});
 t.after(()=>server.close());if(!server.listening)await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 a.equal((await fetch(url+'/agente/panel?clave='+launch)).status,200);
 const post=async(path,data,auth)=>{
  const r=await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(data)});
  return {status:r.status,...await r.json()};
 };
 const std=(name,args)=>post('/agente/mcp',{method:'tools/call',params:{name,arguments:args}},{Authorization:'Bearer '+cred.token});
 const approve=(id,alcance)=>post('/agente/panel-aprobar',{id,pin:'635819',alcance},{Origin:url,'X-Session':browser});
 a.equal((await std('identificar-modulo',{modulo:'cuadro'})).status,200);
 const proposed=await std('preparar-plan',{pasos:[{tipo:'codificacion',modulo:'cuadro'},{tipo:'codificacion',modulo:'luces'}]});
 a.equal(proposed.status,200);const id=proposed.result.id;
 a.equal((await approve(id,'todo')).status,409);
 const first=await approve(id,'paso');
 a.equal(first.plan.estado,'pendiente');
 a.equal(first.plan.pasos[0].estado,'verificado');
 a.equal(first.plan.pasos[1].estado,'pendiente');
 a.deepEqual(actions,[['lectura','cuadro','identificar'],['copia nueva','luces']]);
 a.equal((await approve(id,'todo')).status,409);
 const second=await approve(id,'paso');
 a.equal(second.plan.estado,'terminado');
 a.deepEqual(actions,[['lectura','cuadro','identificar'],['copia nueva','luces']]);
});
