'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {entradas,manifiestos,ensamblar}=require('../herramientas/agente chatgpt.cjs');
const root=path.join(__dirname,'..'),templates=path.join(root,'agente chatgpt');
const read=f=>fs.readFileSync(path.join(templates,f));
test('plugin privado declara exactamente un servidor stdio Windows de consulta, sin red ni credenciales',()=>{
 manifiestos(read('plugin.json'),read('mcp.json'));
 const m=JSON.parse(read('mcp.json'));m.mcpServers['titan-consulta'].args.pop();
 a.throws(()=>manifiestos(read('plugin.json'),Buffer.from(JSON.stringify(m))),/consulta/);
 a.deepEqual(Object.keys(entradas).sort(),[
  'escritorio/agente/contrato.cjs','escritorio/agente/servidor-mcp.cjs',
  'mcp.json','plugin.json','runtime/LICENSE','runtime/node.exe'
 ]);
});
test('el ZIP de Windows se genera desde una lista cerrada y no sobrescribe',{skip:process.platform!=='win32'},t=>{
 const base=fs.realpathSync(os.tmpdir()),dir=fs.mkdtempSync(path.join(base,'titan-test-chat-'));
 t.after(()=>{if(path.dirname(dir)===base&&path.basename(dir).startsWith('titan-test-chat-')&&fs.realpathSync(dir)===dir)fs.rmSync(dir,{recursive:true,force:true});});
 const destino=path.join(dir,'TITAN Consulta ChatGPT.zip');
 const r=ensamblar({raiz:root,destino});
 a.equal(r.archivo,destino);a.deepEqual(r.entradas,Object.keys(entradas).sort());
 a.ok(fs.statSync(destino).size>1000000);
 a.throws(()=>ensamblar({raiz:root,destino}),/no se sobrescribe/);

 const tar=path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),extraido=path.join(dir,'Extraido local');
 fs.mkdirSync(extraido);require('node:child_process').execFileSync(tar,['-xf',destino,'-C',extraido],{windowsHide:true,timeout:30000});
 const launch=JSON.parse(fs.readFileSync(path.join(extraido,'mcp.json'),'utf8')).mcpServers['titan-consulta'];
 const at=p=>p.replace('$'+'{PLUGIN_ROOT}',extraido);
 const msgs=[
  {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'prueba de ZIP',version:'1'}}},
  {jsonrpc:'2.0',method:'notifications/initialized'},
  {jsonrpc:'2.0',id:2,method:'tools/list'},
  {jsonrpc:'2.0',id:3,method:'resources/list'},
  {jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'preparar-plan',arguments:{}}}
 ];
 const salida=require('node:child_process').execFileSync(at(launch.command),launch.args.map(at),{
  cwd:at(launch.cwd),env:{...process.env,LOCALAPPDATA:dir},
  input:msgs.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',timeout:15000,windowsHide:true
 });
 const answers=Object.fromEntries(salida.trim().split('\n').map(l=>{const x=JSON.parse(l);return [x.id,x];}));
 a.equal(answers[1].result.protocolVersion,'2025-11-25');
 const {chatTools,chatResources}=require('../escritorio/agente/contrato.cjs');
 const herramientas=answers[2].result.tools.map(x=>x.name).sort();
 a.ok(herramientas.length>0);a.deepEqual(herramientas,[...chatTools].sort());
 a.ok(herramientas.every(x=>!(/^(preparar|aprobar|ejecutar)-/.test(x))));
 a.deepEqual(answers[3].result.resources.map(x=>x.uri).sort(),[...chatResources].sort());
 a.equal(answers[4].error.code,-32602);
});
