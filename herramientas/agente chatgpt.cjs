'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process'),{createHash}=require('node:crypto'),{isDeepStrictEqual:same}=require('node:util');
const SHA_NODE='F691BE7921D1E32D13307F3ED4EF16958D2EA36B69586C5A51043CBD220CA825';
const SHA_LICENCIA='8CC9BB466B19FC7E7CC99D03E9DF1132021FDA8B01EEA2624C58BB372DBEF576';
const entradas=Object.freeze({
 'plugin.json':'agente chatgpt/plugin.json',
 'mcp.json':'agente chatgpt/mcp.json',
 'runtime/node.exe':'runtime/node.exe',
 'runtime/LICENSE':'runtime/LICENSE',
 'escritorio/agente/servidor-mcp.cjs':'escritorio/agente/servidor-mcp.cjs',
 'escritorio/agente/contrato.cjs':'escritorio/agente/contrato.cjs'
});
const sha=b=>createHash('sha256').update(b).digest('hex').toUpperCase();
function leer(raiz,rel){
 let p=raiz;
 const partes=rel.split('/');
 for(const [i,n] of partes.entries()){
  p=path.join(p,n);let s;
  try{s=fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')throw Error('Falta el archivo de paquete: '+rel);throw e;}
  if(s.isSymbolicLink()||(i+1===partes.length?!s.isFile():!s.isDirectory()))throw Error('Entrada no regular: '+rel);
  if(i+1===partes.length&&(!s.size||s.size>100*1024*1024))throw Error('Tamaño de entrada no válido: '+rel);
 }
 return fs.readFileSync(p);
}
function manifiestos(manifest,mcp){
 const r='$'+'{PLUGIN_ROOT}', plugin=JSON.parse(manifest.toString('utf8')), config=JSON.parse(mcp.toString('utf8'));
 if(plugin.$schema!=='https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'||
    plugin.name!=='titan-consulta-local'||!/^\d+\.\d+\.\d+$/.test(plugin.version)||
    typeof plugin.description!=='string'||plugin.description.length>220||
    Object.keys(plugin).length!==5||!same(plugin.extensions,{'com.openai':{requires_local_executor:true}}))
  throw Error('Manifiesto del plugin inesperado.');
 const previsto={
  $schema:'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
  mcpServers:{'titan-consulta':{type:'stdio',command:r+'/runtime/node.exe',
   args:[r+'/escritorio/agente/servidor-mcp.cjs','--chatgpt'],cwd:r}}
 };
 if(!same(config,previsto))throw Error('El MCP debe iniciar solo el perfil local de consulta.');
}
function preparar(raiz){
 raiz=fs.realpathSync(raiz);
 const b={};
 for(const [destino,origen] of Object.entries(entradas))b[destino]=leer(raiz,origen);
 manifiestos(b['plugin.json'],b['mcp.json']);
 if(sha(b['runtime/node.exe'])!==SHA_NODE||sha(b['runtime/LICENSE'])!==SHA_LICENCIA)
  throw Error('El runtime o su licencia no coincide con Node 22.24.0 Windows x64 verificado.');
 return b;
}
function ensamblar({raiz=path.resolve(__dirname,'..'),destino}={}){
 if(process.platform!=='win32')throw Error('Genera este paquete para Windows desde Windows.');
 if(typeof destino!=='string'||path.extname(destino).toLowerCase()!=='.zip')throw Error('Indica un destino .zip.');
 const archivo=path.resolve(destino),padre=fs.realpathSync(path.dirname(archivo)),final=path.join(padre,path.basename(archivo));
 if(fs.existsSync(final))throw Error('El ZIP ya existe; no se sobrescribe.');
 const b=preparar(raiz),base=fs.realpathSync(os.tmpdir()),staging=fs.mkdtempSync(path.join(base,'titan-chatgpt-'));
 try{
  for(const [rel,datos] of Object.entries(b)){
   const f=path.join(staging,rel);
   fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,datos,{flag:'wx'});
  }
  const tar=path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),zip=path.join(staging,'contenido.zip');
  execFileSync(tar,['-a','-cf',zip,'-C',staging,...Object.keys(b)],{windowsHide:true,stdio:'pipe',timeout:120000});
  const real=execFileSync(tar,['-tf',zip],{encoding:'utf8',windowsHide:true,timeout:30000}).split(/\r?\n/).filter(Boolean).sort();
  if(!same(real,Object.keys(b).sort()))throw Error('El ZIP contiene entradas inesperadas.');
  fs.copyFileSync(zip,final,fs.constants.COPYFILE_EXCL);return {archivo:final,entradas:real};
 }finally{
  if(path.dirname(staging)===base&&path.basename(staging).startsWith('titan-chatgpt-')&&
     fs.realpathSync(staging)===staging)fs.rmSync(staging,{recursive:true,force:true});
 }
}
if(require.main===module){
 try{if(process.argv.length!==3)throw Error('Uso: runtime\\node.exe "herramientas\\agente chatgpt.cjs" "ruta\\TITAN Consulta ChatGPT.zip"');
  const r=ensamblar({destino:process.argv[2]});console.log(r.archivo);
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={entradas,manifiestos,ensamblar};
