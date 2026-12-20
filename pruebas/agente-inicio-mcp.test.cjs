const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createInterface}=require('node:readline');
const {createAgent}=require('../agente/pasarela.cjs');
const {tools,chatTools,prompts}=require('../agente/contrato.cjs');

const credentials={token:'a'.repeat(64),consulta:'b'.repeat(64)};
async function fixture(t, options={}){
  const temp=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(temp,'titan-puesta-en-marcha-'));
  let now=Date.now();
  const agent=createAgent({root,credentials,localAppData:root,clock:()=>now,pin:'635819',store:{registrar(){}},workshop:{action(){assert.fail('El agente de inicio no debe tocar el taller.');}},...options});
  const server=http.createServer((req,res)=>agent.handle(req,(code,msg,type)=>{
    res.writeHead(code,{'Content-Type':type??'application/json'});
    res.end(Buffer.isBuffer(msg)?msg:JSON.stringify(msg));
  },'127.0.0.1:'+server.address().port));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    agent.close();
    const closed=once(server,'close'); server.close(); await closed;
    if(path.dirname(root)===temp&&path.basename(root).startsWith('titan-puesta-en-marcha-')) fs.rmSync(root,{recursive:true,force:true});
  });
  const url='http://127.0.0.1:'+server.address().port;
  agent.start(server.address().port);
  const call=(name,args={},route='/agente/mcp',token=credentials.token,extra={})=>fetch(url+route,{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...extra},
    body:JSON.stringify({method:'tools/call',params:{name,arguments:args}})
  });
  return {agent,root,url,call,advance:ms=>{now+=ms;}};
}

test('inicio: solo un cliente MCP local autenticado que termina una consulta habilita ayuda temporal',async t=>{
  let providers=0;
  const {agent,root,url,call,advance}=await fixture(t,{
    comprobarInstalacion:async()=>{providers++;return {disponible:true,software:'TITÁN'};},
    informeVehiculo:async()=>{providers++;return {origen:'simulación',resumen:'Sin datos físicos'};}
  });
  assert.equal(agent.conexionActiva(),false);
  assert.equal((await fetch(url+agent.launchPath())).status,200);
  assert.equal((await call('estado-conexion',{},'/agente/consulta',credentials.consulta)).status,200);
  assert.equal((await call('comprobar-instalacion',{},'/agente/consulta',credentials.consulta)).status,403);
  assert.equal((await call('comprobar-instalacion',{ruta:'C:\\EDIABAS'})).status,400);
  assert.equal((await call('comprobar-instalacion',{},'/agente/mcp',credentials.token,{Origin:url})).status,401);
  assert.equal(agent.conexionActiva(),false);
  assert.equal(providers,0);
  const proc=spawn(process.execPath,[path.join(__dirname,'..','agente','servidor-mcp.cjs')],
    {env:{...process.env,LOCALAPPDATA:root},windowsHide:true,stdio:['pipe','pipe','pipe']});
  const lines=createInterface({input:proc.stdout});
  t.after(()=>{lines.close();proc.kill();});
  const exchange=async(id,method,params)=>{
    const wait=once(lines,'line',{signal:AbortSignal.timeout(6000)});
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    const [line]=await wait; const r=JSON.parse(line);
    assert.equal(r.id,id);assert.ok(r.result,JSON.stringify(r));return r.result;
  };
  await exchange(1,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'Prueba local',version:'1'}});
  proc.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  await exchange(2,'tools/list');
  assert.equal(agent.conexionActiva(),false);
  const status=await exchange(3,'tools/call',{name:'comprobar-instalacion',arguments:{}});
  assert.match(JSON.stringify(status),/TITÁN/);
  assert.equal(agent.conexionActiva(),true);
  const vehicle=await exchange(4,'tools/call',{name:'informe-vehiculo',arguments:{}});
  assert.match(JSON.stringify(vehicle),/Sin datos físicos/);
  assert.equal(providers,2);
  advance(300000);
  assert.equal(agent.conexionActiva(),false);
});

test('inicio: preview, aunque responda correctamente, nunca activa la ayuda; sin fuente da guía local',async t=>{
  const {agent,call}=await fixture(t,{noTokenFile:true});
  const res=await call('informe-vehiculo');
  assert.equal(res.status,200);
  assert.match((await res.json()).result.mensaje,/guía sin conexión/);
  assert.equal(agent.conexionActiva(),false);
});

test('inicio: ambos diagnósticos son solo lectura local y las recetas explican la alternativa sin internet',()=>{
  for(const name of ['comprobar-instalacion','informe-vehiculo']){
    const tool=tools.find(x=>x.name===name);
    assert.deepEqual(tool.inputSchema.properties,{});
    assert.equal(tool.annotations.readOnlyHint,true);
    assert.ok(!chatTools.includes(name));
  }
  for(const name of ['puesta-en-marcha','informe-diagnostico-vehiculo']){
    const p=prompts.find(x=>x.name===name);
    assert.match(p.texto,/IA externa necesita internet/);
    assert.match(p.texto,/guía sin conexión/);
  }
});
