'use strict';
// Ensambla una copia portable desde el commit actual; nunca lee copias ni capturas del taller.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process'),{createHash,randomBytes}=require('node:crypto');
const root=path.join(__dirname,'..'),hashEsperado=require('../escritorio/config.cjs').node.sha256.toLowerCase();
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function run(bin,args){return execFileSync(bin,args,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:60000});}

function compilarNativo(inside,finalRuntime){
 const system=process.env.SystemRoot||'C:\\Windows';
 const csc=path.join(system,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 const ps=path.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe');
 if(!fs.existsSync(csc))throw Error('No encontré el compilador de Windows x64.');
 const cert=run(ps,['-NoProfile','-NonInteractive','-Command',
  "$s=Get-AuthenticodeSignature -LiteralPath '"+csc.replaceAll("'","''")+"';if($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'Microsoft') {exit 2}"]).toString('utf8');
 const icon=path.join(inside,'lanzador','titan.ico'),src=path.join(inside,'lanzador','TITAN.cs'),out=path.join(inside,'TITAN.exe');
 if(!fs.existsSync(icon)||!fs.existsSync(src)||!fs.existsSync(finalRuntime))throw Error('Falta el lanzador de la revisión.');
 run(csc,['/nologo','/target:winexe','/codepage:65001','/out:'+out,'/win32icon:'+icon,'/r:System.Windows.Forms.dll','/r:System.Drawing.dll',src]);
 run(out,['--verificar']);
 return {sha256:sha(out),bytes:fs.statSync(out).size};
}

function paquete({conLanzador=false}={}){
 if(process.platform!=='win32')throw Error('Este empaquetador necesita Windows y tar.exe de Microsoft.');
 const g=(...args)=>run('git',['-c','safe.directory='+root.replace(/\\/g,'/'),...args]);
 const head=g('rev-parse','HEAD').toString().trim();
 const dirty=g('status','--porcelain').toString().trim();
 if(dirty||!/^[a-f0-9]{40}$/.test(head))throw Error('Cierra el commit antes de producir el paquete.');
 const files=g('ls-tree','-rz',head).toString().split('\0').filter(Boolean);
 for(const l of files){
  const [info,route]=l.split('\t');
  if(!/^(?:100644|100755) blob [a-f0-9]{40}$/.test(info)||!route||/(?:^|\/)(?:agente\.token|registro-local\.jsonl|capturas|copias|\.env)(?:$|\/)/i.test(route)||/\.(?:bin|eep|rom|exe|dll)$/i.test(route))
   throw Error('Se encontró un archivo no permitido en el árbol para distribuir.');
 }
 const node=path.join(root,'runtime','node.exe');
 if(!fs.lstatSync(node).isFile()||fs.lstatSync(node).isSymbolicLink()||sha(node)!==hashEsperado)throw Error('El Node local no coincide con la versión verificada.');
 const base=fs.realpathSync(os.tmpdir()),stage=fs.mkdtempSync(path.join(base,'titan-agente-paquete-'));
 const tar=path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),inside=path.join(stage,'TITAN Agente');
 const zip=path.join(base,'TITAN Agente Windows '+head.slice(0,7)+' '+randomBytes(3).toString('hex')+'.zip');
 try{
  fs.mkdirSync(inside);
  const x=path.join(stage,'git.tar');
  g('archive','--format=tar','--output='+x,head);
  run(tar,['-xf',x,'-C',inside]);
  const finalRuntime=path.join(inside,'runtime','node.exe');
  fs.copyFileSync(node,finalRuntime,fs.constants.COPYFILE_EXCL);
  if(sha(finalRuntime)!==hashEsperado||!fs.statSync(path.join(inside,'runtime','LICENSE')).isFile())throw Error('Runtime incompleto.');
  const lanzador=conLanzador?compilarNativo(inside,finalRuntime):null;
  run(tar,['-a','-cf',zip,'-C',stage,'TITAN Agente']);
  const list=run(tar,['-tf',zip]).toString('utf8');
  for(const n of ['runtime/node.exe','runtime/LICENSE','escritorio/config.json','escritorio/config.cjs','Abrir TITAN Agente.cmd','app/iniciar.cjs','agente/servidor-mcp.cjs']){
   if(!list.includes('TITAN Agente/'+n))throw Error('Falta un componente en el ZIP.');
  }
  if(/\/(?:agente\.token|registro-local\.jsonl)$|\/(?:copias|capturas)\//mi.test(list))throw Error('El ZIP no es una instalación limpia.');
  if(conLanzador&&!list.includes('TITAN Agente/TITAN.exe'))throw Error('El lanzador no quedó dentro del ZIP.');
  return {zip,sha256:sha(zip),bytes:fs.statSync(zip).size,commit:head,lanzador};
 }catch(e){try{if(path.dirname(zip)===base&&/^TITAN Agente Windows [0-9a-f]{7} [0-9a-f]{6}\.zip$/.test(path.basename(zip)))fs.unlinkSync(zip);}catch{}throw e;}
 finally{
  const verified=fs.realpathSync(stage);
  if(path.dirname(verified)===base&&path.basename(verified).startsWith('titan-agente-paquete-'))fs.rmSync(verified,{recursive:true,force:true});
 }
}
if(require.main===module){
 try{const args=process.argv.slice(2);if(args.length>1||args.length===1&&args[0]!=='--con-lanzador')throw Error('Usa solo --con-lanzador, de forma opcional.');console.log(JSON.stringify(paquete({conLanzador:args.length===1})));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={paquete};
