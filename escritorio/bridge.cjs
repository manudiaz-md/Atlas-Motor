'use strict';
const script=String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$unit='MS430DS0'
$job=$env:TITAN_JOB
if($job -cnotin 'CHECK','IDENT','FS_LESEN'){exit 9}
$hash='8C4714D638DE8E9D765A86EEC9746495883366D21126A454AB2EF28279E3A523'
if((Get-FileHash "C:\EDIABAS\ECU\$unit.PRG").Hash -ne $hash){throw 'PRG cambiado'}
$dll='C:\EDIABAS\BIN\apiNET32.dll'
if((Get-FileHash $dll).Hash -ne '2CE5C2ECC6298C259EE81011FB6C8DD2042D870A98EA8E2B6DBB5F96DFEF5B53'){throw 'API cambiada'}
$a=[Reflection.Assembly]::LoadFrom($dll)
if(!($a.GetType('Ediabas.API').GetMethod('apiJob').IsStatic)){throw 'API no disponible'}
$ini=Get-Content 'C:\EDIABAS\BIN\EDIABAS.INI'
if(!($ini -match '^Interface\s*=\s*STD:OBD\s*$') -or !($ini -match '^EcuPath\s*=\s*C:\\EDIABAS\\ECU\s*$') -or ($ini -match '^Simulation\s*=\s*1')){throw 'Configuracion no compatible'}
if((Get-Content 'C:\EDIABAS\BIN\OBD.INI' -TotalCount 2)[1] -notmatch '^Port\s*=\s*COM1\s*$'){throw 'Revisa COM1'}
if((Get-Content 'C:\EDIABAS\BIN\OBD.INI' -First 3)[2] -notmatch '^Hardware\s*=\s*USB\s*$'){exit 4}
if($job -ceq 'CHECK'){Write-Output 'OK';return}
if(!(Get-CimInstance Win32_PnPEntity | Where-Object {$_.Present -and $_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS\\' -and $_.Name -match '\(COM1\)' -and $_.ConfigManagerErrorCode -eq 0})){exit 2}
if(Get-Process INPALOAD,Tool32,WinKFP,winkfpt,NCSEXPER -ErrorAction SilentlyContinue){exit 3}
if(![Ediabas.API]::apiInit()){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}
try{
 if($job -ceq 'IDENT'){[Ediabas.API]::apiJob('MS430DS0','IDENT','','')}
 elseif($job -ceq 'FS_LESEN'){[Ediabas.API]::apiJob('MS430DS0','FS_LESEN','','')}
 else{exit 9}
  $timer=[Diagnostics.Stopwatch]::StartNew()
  while([Ediabas.API]::apiState() -eq 0){if($timer.Elapsed.TotalSeconds -gt 12){exit 5};Start-Sleep -Milliseconds 50}
  if([Ediabas.API]::apiState() -ne 1){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}
  [uint16]$n=0
  if(![Ediabas.API]::apiResultSets([ref]$n) -or $n -gt 128){throw 'Conjuntos invalidos'}
  $rows=@()
  $ok=$false
  for($i=0;$i -le $n;$i++){
   [uint16]$count=0
   if(![Ediabas.API]::apiResultNumber([ref]$count,$i) -or $count -gt 512){throw 'Campos invalidos'}
   $row=@{}
   for($k=1;$k -le $count;$k++){
    [string]$key=''
    [string]$v=''
    if(![Ediabas.API]::apiResultName([ref]$key,$k,$i)){throw 'Nombre invalido'}
    if($key -notmatch '^(JOB_STATUS|VARIANTE|BMW_NR|BMW_TEILENUMMER|HW_NR|SW_NR|ZB_NR|F_ORT.*|F_CODE|F_ART.*|F_HAEUFIGKEIT|F_ANZAHL|FS_ANZAHL|F_VORHANDEN.*)$'){continue}
    if(![Ediabas.API]::apiResultText([ref]$v,$key,$i,'')){throw 'Campo incompleto'}
    if($key -eq 'JOB_STATUS'){if($v.Trim() -cne 'OKAY'){throw 'Consulta rechazada'};$ok=$true}
    elseif($v.Trim()){$row[$key]=$v.Trim()}
   }
   if($row.Count){$rows+=$row}
  }
  if(!$ok -or !$rows.Count){throw 'Respuesta sin confirmar'}
  if($job -eq 'IDENT' -and !($rows | Where-Object { $_.BMW_NR -or $_.BMW_TEILENUMMER -or $_.VARIANTE -match '^MS43' })){throw 'DME sin identificar'}
 @{unit=$unit;job=$job;complete=$true;status='OKAY';rows=$rows;error=[Ediabas.API]::apiErrorCode()}|ConvertTo-Json -Compress -Depth 5
}finally{[Ediabas.API]::apiEnd()}
`;
const {allowed,unit}=require('./policy.cjs');
const exec=require('node:util').promisify(require('node:child_process').execFile);
async function invoke(job){
 try{
  const {stdout}=await exec('C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{cwd:'C:\\EDIABAS\\BIN',windowsHide:true,shell:false,timeout:30000,env:{SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',TEMP:process.env.TEMP,TMP:process.env.TMP,PATH:'C:\\EDIABAS\\BIN;C:\\Windows\\System32;C:\\Windows',PSModulePath:'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\Modules',TITAN_JOB:job}});
  if(job==='CHECK')return stdout.trim()==='OK';
  try{return {...JSON.parse(stdout),exit:0}}catch{return {exit:0,complete:false}}
 }catch(e){
  if(job==='CHECK')return false;
  return {exit:e.killed?5:Number.isInteger(e.code)?e.code:-1,error:e.code===6&&/^\d+$/.test(e.stdout?.trim())?Number(e.stdout):null};
 }
}
module.exports={check:()=>invoke('CHECK'),run:async(u,j,...extra)=>{
 if(extra.length||!allowed(u,j)||u!==unit)throw Error('Bloqueado');
 return invoke(j);
}};
