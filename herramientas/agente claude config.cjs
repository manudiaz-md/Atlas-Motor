'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:same}=require('node:util');
const label='titan';
function safeError(message){const e=new Error(message);e.safeTitan=true;return e}
const own=(o,k)=>Object.hasOwn(o,k);
function plain(value){return value&&typeof value==='object'&&!Array.isArray(value)}
function ordinary(file,kind,optional=false){
 let stat;
 try{stat=fs.lstatSync(file)}catch(e){if(optional&&e.code==='ENOENT')return false;throw e}
 if(stat.isSymbolicLink()||(kind==='directory'?!stat.isDirectory():!stat.isFile()))throw safeError('Tipo de archivo inesperado. No se modificó la configuración.');
 return true;
}
function json(bytes){
 try{const x=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));if(plain(x))return x}catch{}
 throw safeError('JSON de configuración no válido. No se modificó.');
}
function append(dir,tag){return path.join(dir,'TITAN '+tag+' '+new Date().toISOString().replaceAll(':','-')+' '+randomUUID()+'.json')}
function writeExclusive(file,data){
 const fd=fs.openSync(file,'wx',0o600);
 try{fs.writeFileSync(fd,data);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function apply({mode,config,entry}){
 if(!['instalar','desinstalar'].includes(mode)||!path.isAbsolute(config)||path.basename(config)!=='claude_desktop_config.json'||!plain(entry))throw safeError('Solicitud de instalación no válida.');
 const dir=path.dirname(config),receipt=path.join(dir,'.titan mcp instalado.json'),lock=path.join(dir,'.titan mcp instalacion.lock');
 ordinary(dir,'directory');ordinary(config,'file',true);ordinary(receipt,'file',true);
 try{writeExclusive(lock,'')}catch(e){if(e.code==='EEXIST')throw safeError('Hay una instalación en curso o un bloqueo anterior. Cierra otros instaladores y revisa el bloqueo.');throw e}
 let temp=null,createdReceipt=false,replaced=false;
 try{
  const exists=ordinary(config,'file',true);
  const old=exists?fs.readFileSync(config):null;
  const obj=old?json(old):{};
  const prior=ordinary(receipt,'file',true)?json(fs.readFileSync(receipt)):null;
  if(own(obj,'mcpServers')&&!plain(obj.mcpServers))throw safeError('mcpServers no tiene el formato esperado. No se modificó.');
  const hadServers=own(obj,'mcpServers'),servers=hadServers?obj.mcpServers:{};
  const present=Object.keys(servers).filter(k=>k.toLowerCase()===label);
  const proof=prior&&prior.schema===1&&prior.config===config&&same(prior.entry,entry)&&typeof prior.hadServers==='boolean';
  if(mode==='instalar'){
   if(present.length){
    if(present.length===1&&present[0]===label&&proof&&same(servers[label],entry))return {message:'TITAN ya está instalado; no se modificó nada.'};
    throw safeError('Ya existe una entrada TITAN ajena o modificada. No se sobrescribió.');
   }
   if(prior)throw safeError('Hay un recibo de una instalación anterior. No se sobrescribió.');
   obj.mcpServers=servers;
   servers[label]=entry;
  }else{
   if(!proof||present.length!==1||present[0]!==label||!same(servers[label],entry))throw safeError('La entrada TITAN no coincide exactamente con la instalada. No se eliminó.');
   delete servers[label];
   if(!prior.hadServers&&!Object.keys(servers).length)delete obj.mcpServers;
  }
  if(old)writeExclusive(append(dir,'copia Claude'),old);
  temp=append(dir,'config temporal');
  writeExclusive(temp,JSON.stringify(obj,null,2)+'\n');
  if(mode==='instalar'){
   const bytes=JSON.stringify({schema:1,config,entry,hadServers},null,2)+'\n';
   writeExclusive(receipt,bytes);createdReceipt=true;
  }
  if(ordinary(config,'file',true)!==exists||(old&&!fs.readFileSync(config).equals(old)))throw safeError('La configuración cambió durante la operación. No se sobrescribió.');
  fs.renameSync(temp,config);temp=null;replaced=true;
  if(mode==='desinstalar')fs.unlinkSync(receipt);
  return {message:mode==='instalar'?'TITAN instalado. Reinicia Claude Desktop.':'Solo se quitó la entrada TITAN. Reinicia Claude Desktop.'};
 }finally{
  if(temp)fs.rmSync(temp,{force:true});
  if(createdReceipt&&!replaced)fs.rmSync(receipt,{force:true});
  fs.rmSync(lock,{force:true});
 }
}
function cli(){
 try{
  const [mode,config,root]=process.argv.slice(2);
  if(!root||!path.isAbsolute(root))throw safeError('Ruta del paquete no válida.');
  const command=path.join(root,'runtime','node.exe'),server=path.join(root,'escritorio','agente','servidor-mcp.cjs');
  if(mode==='instalar'){ordinary(command,'file');ordinary(server,'file')}
  console.log(apply({mode,config:path.resolve(config),entry:{command,args:[server],env:{NODE_OPTIONS:'',NODE_PATH:''}}}).message);
 }catch(e){console.error(e.safeTitan?e.message:'No se pudo completar la operación. Revisa permisos y cierra Claude Desktop.');process.exitCode=1}
}
if(require.main===module)cli();
module.exports={apply};
