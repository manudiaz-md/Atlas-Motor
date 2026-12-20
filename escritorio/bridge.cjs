'use strict';
const script=String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$unit='MS430DS0'
$job=$env:TITAN_JOB
if($job -cne 'CHECK'){exit 9}
$hash='8C4714D638DE8E9D765A86EEC9746495883366D21126A454AB2EF28279E3A523'
if((Get-FileHash "C:\EDIABAS\ECU\$unit.PRG").Hash -ne $hash){throw 'PRG cambiado'}
$dll='C:\EDIABAS\BIN\apiNET32.dll'
if((Get-FileHash $dll).Hash -ne '2CE5C2ECC6298C259EE81011FB6C8DD2042D870A98EA8E2B6DBB5F96DFEF5B53'){throw 'API cambiada'}
$a=[Reflection.Assembly]::LoadFrom($dll)
if(!($a.GetType('Ediabas.API').GetMethod('apiJob').IsStatic)){throw 'API no disponible'}
$ini=Get-Content 'C:\EDIABAS\BIN\EDIABAS.INI'
if(!($ini -match '^Interface\s*=\s*STD:OBD\s*$') -or !($ini -match '^EcuPath\s*=\s*C:\\EDIABAS\\ECU\s*$') -or ($ini -match '^Simulation\s*=\s*1')){throw 'Configuracion no compatible'}
if($job -ceq 'CHECK'){Write-Output 'OK';return}
`;
const fields = Object.freeze({
 IDENT: Object.freeze(['JOB_STATUS','ID_BMW_NR','ID_HW_NR','ID_SW_NR','ID_COD_INDEX','ID_DIAG_INDEX']),
 FS_LESEN: Object.freeze(['JOB_STATUS','F_ANZ_NR','F_ORT_NR','F_ORT_TEXT','F_HFK',
   ...Array.from({length:8},(_,i)=>'F_ART'+(i+1)+'_TEXT'),'F_VORHANDEN'])
});
const exec=require('node:util').promisify(require('node:child_process').execFile);
async function check(){
 const job='CHECK';
 try{
  if(!require('./obd.cjs')(require('node:fs').readFileSync('C:\\EDIABAS\\BIN\\OBD.INI','latin1')))return false;
  const {stdout}=await exec('C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{cwd:'C:\\EDIABAS\\BIN',windowsHide:true,shell:false,timeout:30000,env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',TEMP:process.env.TEMP,TMP:process.env.TMP,PATH:'C:\\EDIABAS\\BIN;C:\\Windows\\System32;C:\\Windows',PSModulePath:'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\Modules',TITAN_JOB:job}});
  return stdout.trim()==='OK';
 }catch{return false}
}
// Sin invocación de trabajos hasta revisar las capturas de MS43.
async function run(){throw Error('Bloqueado: lectura física pendiente de revisión')}
module.exports={fields,check,run};
