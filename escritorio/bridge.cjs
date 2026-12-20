'use strict';
const config = require('./config.cjs');
const unit = config.sgbd.fijos.motor;
const script = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$unit='${unit}'
$job=$env:TITAN_JOB
if($job -cnotin 'CHECK','IDENT','FS_LESEN'){exit 9}
if($job -cne 'CHECK'){
 $list=$env:TITAN_CAMPOS
 if(!($list -cmatch '^[A-Z0-9_]+(,[A-Z0-9_]+)*$') -or $Matches[0] -cne $list){exit 9}
 $fields=$list.Split(',')
}
$sgbdPath=Join-Path $env:TITAN_ECU_ROOT ($unit+'.PRG')
$dll=$env:TITAN_API_DLL
if((Get-FileHash -LiteralPath $sgbdPath -Algorithm SHA256).Hash -cne $env:TITAN_PRG_HASH){throw 'PRG cambiado'}
if((Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash -cne $env:TITAN_API_HASH){throw 'API cambiada'}
$a=[Reflection.Assembly]::LoadFrom($dll)
if(!($a.GetType('Ediabas.API').GetMethod('apiJob').IsStatic)){throw 'API no disponible'}
$ini=Get-Content -LiteralPath $env:TITAN_EDIABAS_INI
$iface='^Interface\s*=\s*'+[regex]::Escape($env:TITAN_EDIABAS_IF)+'\s*$'
$ecu='^EcuPath\s*=\s*'+[regex]::Escape($env:TITAN_ECU_ROOT)+'\s*$'
$port='\('+[regex]::Escape($env:TITAN_OBD_PORT)+'\)'
if(!($ini -match $iface) -or !($ini -match $ecu) -or ($ini -match '^Simulation\s*=\s*1')){throw 'Configuracion no compatible'}
if($job -ceq 'CHECK'){Write-Output 'OK';return}
if(!(Get-CimInstance Win32_PnPEntity | Where-Object {$_.Present -and $_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS\\' -and $_.Name -match $port -and $_.ConfigManagerErrorCode -eq 0})){exit 2}
if(Get-Process INPALOAD,Tool32,WinKFP,winkfpt,NCSEXPER -ErrorAction SilentlyContinue){exit 3}
if(![Ediabas.API]::apiInit()){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}
try{
 if($job -ceq 'IDENT'){[Ediabas.API]::apiJob('${unit}','IDENT','','')}
 elseif($job -ceq 'FS_LESEN'){[Ediabas.API]::apiJob('${unit}','FS_LESEN','','')}
 else{exit 9}
  $timer=[Diagnostics.Stopwatch]::StartNew()
  while([Ediabas.API]::apiState() -eq 0){if($timer.Elapsed.TotalSeconds -gt 12){exit 5};Start-Sleep -Milliseconds 50}
  if([Ediabas.API]::apiState() -ne 1){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}
  [uint16]$n=0
  if(![Ediabas.API]::apiResultSets([ref]$n) -or $n -gt 128){throw 'Conjuntos invalidos'}
  $rows=@()
  $statuses=@()
  for($i=0;$i -le $n;$i++){
   [uint16]$count=0
   if(![Ediabas.API]::apiResultNumber([ref]$count,$i) -or $count -gt 512){throw 'Campos invalidos'}
   $row=@{}
   for($k=1;$k -le $count;$k++){
    [string]$key=''
    [string]$v=''
    if(![Ediabas.API]::apiResultName([ref]$key,$k,$i)){throw 'Nombre invalido'}
    if(!($key -cin $fields)){continue}
    if(![Ediabas.API]::apiResultText([ref]$v,$key,$i,'')){throw 'Campo incompleto'}
    $v=$v.Trim()
    if($key -ceq 'JOB_STATUS'){$statuses+=@{set=$i;valor=$v};$row[$key]=$v}
    elseif($v){$row[$key]=$v}
   }
   if($row.Count){$rows+=@{set=$i;campos=$row}}
  }
 @{unit=$unit;job=$job;complete=$true;lastSet=$n;statuses=$statuses;rows=$rows;error=[Ediabas.API]::apiErrorCode()}|ConvertTo-Json -Compress -Depth 6
}finally{[Ediabas.API]::apiEnd()}
`;
const ms43 = require('./ms43.cjs');
const fields = Object.freeze({
  IDENT: Object.freeze([...ms43.CAMPOS_IDENT, 'JOB_STATUS', 'VARIANTE']),
  FS_LESEN: Object.freeze([...ms43.CAMPOS_FS, 'JOB_STATUS', 'VARIANTE']),
});
const validList = /^[A-Z0-9_]+(,[A-Z0-9_]+)*$/;
function fieldList(job) {
  if (!Object.hasOwn(fields, job)) throw Error('Bloqueado');
  const list = fields[job].join(',');
  if (!validList.test(list) || list.match(validList)?.[0] !== list) throw Error('Campos inválidos');
  return list;
}

const exec = require('node:util').promisify(require('node:child_process').execFile);
async function invoke(job) {
  try {
    if (!require('./obd.cjs')(require('node:fs').readFileSync(config.bmw.ediabas.obdIni, 'latin1')))
      return job === 'CHECK' ? false : { exit: 4 };
    const { stdout } = await exec(
      'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        cwd: config.bmw.ediabas.bin,
        windowsHide: true,
        shell: false,
        timeout: 30000,
        env: {
          ...config.entornoEdiabas,
          TITAN_PRG_HASH: config.sgbd.variantes[unit],
          SystemRoot: 'C:\\Windows',
          WINDIR: 'C:\\Windows',
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
          PATH: config.bmw.ediabas.bin + ';C:\\Windows\\System32;C:\\Windows',
          PSModulePath: 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\Modules',
          TITAN_JOB: job,
          TITAN_CAMPOS: job === 'CHECK' ? '' : fieldList(job),
        },
      },
    );
    if (job === 'CHECK') return stdout.trim() === 'OK';
    try {
      return { ...JSON.parse(stdout), exit: 0 };
    } catch {
      return { exit: 0, complete: false };
    }
  } catch (e) {
    if (job === 'CHECK') return false;
    return {
      exit: e.killed ? 5 : Number.isInteger(e.code) ? e.code : -1,
      error: e.code === 6 && /^\d+$/.test(e.stdout?.trim()) ? Number(e.stdout) : null,
    };
  }
}
module.exports = {
  fields,
  fieldList,
  script,
  check: () => invoke('CHECK'),
  run: async (u, j, ...extra) => {
    if (extra.length || u !== unit || !Object.hasOwn(fields, j)) throw Error('Bloqueado');
    if (ms43.JOB_STATUS_OK === null || ms43.ESQUEMA_CONJUNTOS === null)
      throw Error('Bloqueado: paso 2 pendiente');
    return invoke(j);
  },
};
// Rev 6: la sesión nueva usa el catálogo cerrado; la API antigua queda aislada.
module.exports.runCatalog = require('./ediabas-rev6.cjs').runCatalog;
