'use strict';
const config = require('./config.cjs');
const fs = require('node:fs');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { physicalAction } = require('./catalogo-rev6.cjs');
const obd = require('./obd.cjs');
const protectedLabels =
  /VIN|FAHRGESTELL|CHASS?IS|(?:^|_)FIN(?:_|$)|(?:^|_)FG(?:NR|_NR|STNR)(?:_|$)|(?:^|_)(?:ISN|ZCS)(?:_|$)|IMMOBIL|EEPROM|PASSWORT|PASSWORD|SECRET|SICHERHEITSCODE/i;
const vinFlat = /\b[A-HJ-NPR-Z0-9]{17}\b/gi;
const vinSpaced = /\b(?:[A-HJ-NPR-Z0-9][ .-]?){16}[A-HJ-NPR-Z0-9]\b/gi;
function withoutVin(value) {
  return value
    .replace(vinFlat, '[bastidor omitido]')
    .replace(vinSpaced, (s) =>
      /\d/.test(s) && /\d/.test(s.trim().slice(-4)) ? '[bastidor omitido]' : s,
    );
}
const script = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$unit=$env:TITAN_SGBD
$job=$env:TITAN_JOB
$fixedArgs=$env:TITAN_FIXED
$hash=$env:TITAN_PRG_HASH
if($unit -cnotmatch '\A[A-Z0-9_]{1,48}\z' -or $job -cnotmatch '\A[A-Z0-9_]{1,48}\z' -or $hash -cnotmatch '\A[A-F0-9]{64}\z'){exit 9}
if($null -eq $fixedArgs){$fixedArgs=''}
if($fixedArgs -cnotmatch '\A[A-Za-z0-9 ;:+.,_\-]{0,192}\z'){exit 9}
$sgbdPath=Join-Path $env:TITAN_ECU_ROOT ($unit+'.PRG')
$dll=$env:TITAN_API_DLL
if((Get-FileHash -LiteralPath $sgbdPath -Algorithm SHA256).Hash -cne $hash){exit 7}
if((Get-FileHash -LiteralPath $dll -Algorithm SHA256).Hash -cne $env:TITAN_API_HASH){exit 7}
$ini=Get-Content -LiteralPath $env:TITAN_EDIABAS_INI
$iface='^Interface\s*=\s*'+[regex]::Escape($env:TITAN_EDIABAS_IF)+'\s*$'
$ecu='^EcuPath\s*=\s*'+[regex]::Escape($env:TITAN_ECU_ROOT)+'\s*$'
$port='\('+[regex]::Escape($env:TITAN_OBD_PORT)+'\)'
if(!($ini -match $iface) -or !($ini -match $ecu) -or ($ini -match '^Simulation\s*=\s*1')){exit 4}
if(!(Get-CimInstance Win32_PnPEntity | Where-Object {$_.Present -and $_.PNPClass -eq 'Ports' -and $_.PNPDeviceID -match '^FTDIBUS\\' -and $_.Name -match $port -and $_.ConfigManagerErrorCode -eq 0})){exit 2}
if(Get-Process INPA,INPALOAD,Tool32,WinKFP,winkfpt,NCSEXPER,BMWScan140 -ErrorAction SilentlyContinue){exit 3}
$a=[Reflection.Assembly]::LoadFrom($dll)
if(!($a.GetType('Ediabas.API').GetMethod('apiJob').IsStatic)){exit 8}
if(![Ediabas.API]::apiInit()){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}
try{
 [Ediabas.API]::apiJob($unit,$job,$fixedArgs,'')
 $timer=[Diagnostics.Stopwatch]::StartNew()
 while([Ediabas.API]::apiState() -eq 0){if($timer.Elapsed.TotalSeconds -gt 12){exit 5};Start-Sleep -Milliseconds 50}
 if([Ediabas.API]::apiState() -ne 1){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}
 [uint16]$n=0
 if(![Ediabas.API]::apiResultSets([ref]$n) -or $n -gt 128){throw 'Conjuntos invalidos'}
 $rows=@()
 $statuses=@()
 $complete=$true
 $omitted=0
 $protected='VIN|FAHRGESTELL|CHASS?IS|(?:^|_)FIN(?:_|$)|(?:^|_)FG(?:NR|_NR|STNR)(?:_|$)|(?:^|_)(?:ISN|ZCS)(?:_|$)|IMMOBIL|EEPROM|PASSWORT|PASSWORD|SECRET|SICHERHEITSCODE'
 for($i=0;$i -le $n;$i++){
  [uint16]$count=0
  if(![Ediabas.API]::apiResultNumber([ref]$count,$i) -or $count -gt 512){throw 'Campos invalidos'}
  $row=@{}
  for($k=1;$k -le $count;$k++){
   [string]$key=''
   [string]$value=''
   if(![Ediabas.API]::apiResultName([ref]$key,$k,$i)){throw 'Nombre no disponible'}
   if($key -match $protected){$omitted++;continue}
   if($key -notmatch '\A[A-Z0-9_]{1,64}\z' -or $row.ContainsKey($key)){throw 'Nombre invalido o repetido'}
   if(![Ediabas.API]::apiResultText([ref]$value,$key,$i,'')){$complete=$false;continue}
   $value=$value -replace '\b[A-HJ-NPR-Z0-9]{17}\b','[bastidor omitido]'
   $value=[regex]::Replace($value,'(?i)\b(?:[A-HJ-NPR-Z0-9][ .-]?){16}[A-HJ-NPR-Z0-9]\b',{
    param($m)
    if($m.Value -match '\d' -and $m.Value.Substring($m.Value.Length-4) -match '\d'){'[bastidor omitido]'}else{$m.Value}
   })
   if($key -ceq 'JOB_STATUS'){$value=$value.Trim();$statuses+=@{set=$i;valor=$value}}
   $row[$key]=$value
  }
  $rows+=@{set=$i;campos=$row}
 }
 @{unit=$unit;job=$job;complete=$complete;lastSet=$n;statuses=$statuses;rows=$rows;error=[Ediabas.API]::apiErrorCode();camposPrivadosOmitidos=$omitted} | ConvertTo-Json -Compress -Depth 6
}finally{[Ediabas.API]::apiEnd()}
`;
function sanitizePayload(data, expected) {
  if (
    data?.unit !== expected.sgbd ||
    data.job !== expected.job ||
    !Number.isInteger(data.lastSet) ||
    data.lastSet < 0 ||
    data.lastSet > 128 ||
    !Array.isArray(data.rows) ||
    data.rows.length !== data.lastSet + 1 ||
    !Array.isArray(data.statuses) ||
    !Number.isInteger(data.error)
  )
    throw Error('Respuesta EDIABAS inválida.');
  const clean = [];
  for (const raw of data.rows) {
    if (
      raw?.set !== clean.length ||
      !raw.campos ||
      typeof raw.campos !== 'object' ||
      Array.isArray(raw.campos)
    )
      throw Error('Conjuntos EDIABAS no consecutivos.');
    const campos = Object.create(null);
    for (const [key, value] of Object.entries(raw.campos)) {
      if (protectedLabels.test(key)) continue;
      if (!/^[A-Z0-9_]{1,64}$/i.test(key) || typeof value !== 'string')
        throw Error('Campo EDIABAS inválido.');
      campos[key] = withoutVin(value);
    }
    clean.push({ set: raw.set, campos });
  }
  const statuses = clean.flatMap(({ set, campos }) =>
    Object.hasOwn(campos, 'JOB_STATUS') ? [{ set, valor: campos.JOB_STATUS }] : [],
  );
  if (
    statuses.length !== data.statuses.length ||
    statuses.some(
      (s, i) =>
        s.set !== data.statuses[i]?.set ||
        typeof data.statuses[i]?.valor !== 'string' ||
        s.valor !== withoutVin(data.statuses[i].valor),
    )
  )
    throw Error('Estados EDIABAS inconsistentes.');
  const variants = new Set(
    clean
      .map((x) => x.campos.VARIANTE)
      .filter((v) => typeof v === 'string' && /^[A-Z0-9_]{1,48}$/i.test(v)),
  );
  return {
    unit: expected.sgbd,
    job: expected.job,
    exit: 0,
    error: data.error,
    complete: data.complete === true,
    lastSet: data.lastSet,
    rows: clean,
    statuses,
    reportedVariant: variants.size === 1 ? [...variants][0] : null,
    resolvedVariant: null,
    variantSource: 'sgbd-fijo',
    camposPrivadosOmitidos: Number.isSafeInteger(data.camposPrivadosOmitidos)
      ? data.camposPrivadosOmitidos
      : 0,
  };
}
async function runCatalog(moduleId, actionId, ...extra) {
  if (extra.length) throw Error('TITÁN no acepta argumentos de ejecución externos.');
  const conf = physicalAction(moduleId, actionId);
  try {
    if (!obd(fs.readFileSync(config.bmw.ediabas.obdIni, 'latin1')))
      return { exit: 4, error: null, complete: false };
    const { stdout } = await exec(
      'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        cwd: config.bmw.ediabas.bin,
        windowsHide: true,
        shell: false,
        timeout: 30000,
        maxBuffer: 1024 * 1024,
        env: {
          ...config.entornoEdiabas,
          SystemRoot: 'C:\\Windows',
          WINDIR: 'C:\\Windows',
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
          PATH: config.bmw.ediabas.bin + ';C:\\Windows\\System32;C:\\Windows',
          PSModulePath: 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\Modules',
          TITAN_SGBD: conf.sgbd,
          TITAN_JOB: conf.job,
          TITAN_FIXED: conf.args,
          TITAN_PRG_HASH: conf.hash,
        },
      },
    );
    try {
      return sanitizePayload(JSON.parse(stdout), conf);
    } catch {
      return { exit: 10, error: null, complete: false };
    }
  } catch (e) {
    return {
      exit: e.killed ? 5 : Number.isInteger(e.code) ? e.code : -1,
      error: e.code === 6 && /^\d+$/.test(e.stdout?.trim()) ? Number(e.stdout) : null,
      complete: false,
    };
  }
}
module.exports = { runCatalog, script, withoutVin, sanitizePayload };
