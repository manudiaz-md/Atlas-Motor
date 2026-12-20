'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {apply}=require('./agente claude config.cjs');
function fail(message){const e=new Error(message);e.titan=true;throw e}
function ordinary(p,dir=false){
 try{const st=fs.lstatSync(p);return !st.isSymbolicLink()&&(dir?st.isDirectory():st.isFile())}catch{return false}
}
const sys=path.join(process.env.SystemRoot||'C:\\Windows','System32');
function ps(command,env={}){
 const x=spawnSync(path.join(sys,'WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,encoding:'utf8',env:{...process.env,...env},timeout:15000});
 return x.status===0;
}

function verifiedAcl(file,config,sid){
 const x=spawnSync(path.join(sys,'WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';(Get-Acl -LiteralPath $env:TITAN_ACL_PATH).Sddl"],{windowsHide:true,encoding:'utf8',env:{...process.env,TITAN_ACL_PATH:file},timeout:15000});
 if(x.status!==0)return false;
 const d=/D:([A-Z]*)(\([^\r\n]*\))(?:S:.*)?$/.exec(x.stdout.trim());
 if(!d||(config&&d[1].includes('P')))return false;
 const list=d[2].match(/\([^()]+\)/g);
 if(!list||list.join('')!==d[2])return false;
 const allowed=new Set([sid,'SY','BA','S-1-5-18','S-1-5-32-544']);
 return list.every(ace=>{
  const [type,flags,rights,object,inherit,sid]=ace.slice(1,-1).split(';');
  return ['A','D'].includes(type)&&rights&&!object&&!inherit&&sid&&(!config||flags.includes('ID'))&&(type==='D'||allowed.has(sid));
 });
}
const isAbs=p=>typeof p==='string'&&/^[a-zA-Z]:[\\/]/.test(p)&&path.isAbsolute(p);
const mode=String(process.argv[2]||'').toLowerCase();
const root=path.resolve(__dirname,'..'), launcher=path.join(root,'Abrir TITAN Agente.cmd');
try{
 if(process.platform!=='win32'||!['instalar','desinstalar','accesoinicio'].includes(mode))fail('Uso: agente claude.cmd Instalar | Desinstalar | AccesoInicio');
 if(mode==='accesoinicio'){
  if(!ordinary(launcher))fail('Falta Abrir TITAN Agente.cmd.');
  const ok=ps("$ErrorActionPreference='Stop';$dir=[Environment]::GetFolderPath('Programs');if(!$dir){exit 2};$p=Join-Path $dir 'TITAN Agente.lnk';if(Test-Path -LiteralPath $p){exit 3};$s=(New-Object -ComObject WScript.Shell).CreateShortcut($p);$s.TargetPath=$env:TITAN_LAUNCHER;$s.WorkingDirectory=$env:TITAN_ROOT;$s.Description='Abrir Agente TITAN local';$s.Save()",{TITAN_LAUNCHER:launcher,TITAN_ROOT:root});
  if(!ok)fail('No se pudo crear el acceso al menú Inicio; si existe, no se sobrescribió.');
  console.log('Acceso TITAN Agente creado en el menú Inicio de este usuario. No se configuró Claude.');
 }else{
  const processList=spawnSync(path.join(sys,'tasklist.exe'),['/FI','IMAGENAME eq Claude.exe','/FO','CSV','/NH'],{windowsHide:true,encoding:'utf8',timeout:10000});
  if(processList.status!==0)fail('No se pudo comprobar si Claude Desktop está cerrado.');
  if(/^"Claude\.exe"/im.test(processList.stdout))fail('Cierra Claude Desktop por completo antes de continuar.');
  if(!isAbs(process.env.APPDATA)||!isAbs(process.env.LOCALAPPDATA))fail('Las carpetas de perfil no son locales o no se pueden verificar.');
  const local=process.env.LOCALAPPDATA;
  const installed=['AnthropicClaude','Programs/Claude','Claude'].some(x=>ordinary(path.join(local,x,'Claude.exe')))||ps("$ErrorActionPreference='Stop';if(!(Get-AppxPackage -Name '*Claude*' | Where-Object {$_.Publisher -match 'Anthropic'} | Select-Object -First 1)){exit 2}");
  if(!installed)fail('No se detectó Claude Desktop. No se modificó su configuración.');
  const dir=path.join(process.env.APPDATA,'Claude'), config=path.join(dir,'claude_desktop_config.json');
  if(!ordinary(dir,true))fail('No se encuentra una carpeta local y ordinaria de Claude. Abre y cierra Claude Desktop una vez y vuelve a intentar.');
  if(fs.existsSync(config)&&!ordinary(config))fail('La configuración de Claude no es un archivo ordinario.');
  const who=spawnSync(path.join(sys,'whoami.exe'),['/user','/fo','csv','/nh'],{windowsHide:true,encoding:'utf8',timeout:10000});
  const sid=who.status===0&&/"(S-1-(?:\d+-)*\d+)"/.exec(who.stdout)?.[1];
  const aclOK=sid&&verifiedAcl(dir,false,sid)&&(!fs.existsSync(config)||verifiedAcl(config,true,sid));
  if(!aclOK)fail('No se verificaron permisos privados normales de Claude. No se modificó su configuración.');
  const command=path.join(root,'runtime','node.exe'),server=path.join(root,'escritorio','agente','servidor-mcp.cjs');
  if(!ordinary(command))fail('Falta el runtime de TITÁN.');
  if(mode==='instalar'&&(!ordinary(server)||spawnSync(command,['--check',server],{windowsHide:true,stdio:'ignore'}).status!==0))fail('Falta el servidor MCP o su sintaxis no es válida. No se modificó su configuración.');
  console.log(apply({mode,config,entry:{command,args:[server],env:{NODE_OPTIONS:'',NODE_PATH:''}}}).message);
 }
}catch(e){console.error(e.titan||e.safeTitan?e.message:'No se pudo completar la operación. Revisa permisos y cierra Claude Desktop.');process.exitCode=1}
