'use strict';
const config = require('./config.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { physicalAction } = require('./catalogo-rev6.cjs');
const obd = require('./obd.cjs');
const { grupo, valoresAllBlocks, huellaGrupo, huellaVariante } = require('./lsz-lectura.cjs');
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
   # La ficha declara F_HEX_CODE binario: no tiene texto y no es un dato perdido.
   if($key -ceq 'F_HEX_CODE'){continue}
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
const scriptLsz = script
  .replace(
    "$unit -cnotmatch '\\A[A-Z0-9_]{1,48}\\z'",
    "$unit -cne 'd_00d0' -or $job -cne 'FS_LESEN'",
  )
  .replace(
    "$sgbdPath=Join-Path $env:TITAN_ECU_ROOT ($unit+'.PRG')",
    "$sgbdPath=Join-Path $env:TITAN_LSZ_ECU ($unit+'.GRP')",
  )
  .replace(
    '$dll=$env:TITAN_API_DLL',
    `$dll=$env:TITAN_API_DLL
if($fixedArgs -cnotin @('','XYZ','ja','nein','1','0')){exit 9}
if((Get-FileHash -LiteralPath (Join-Path $env:TITAN_LSZ_ECU 'LSZ.PRG') -Algorithm SHA256).Hash -cne $env:TITAN_LSZ_HASH){exit 7}
if((Get-FileHash -LiteralPath (Join-Path $env:TITAN_LSZ_ECU 'LSZ_2.PRG') -Algorithm SHA256).Hash -cne $env:TITAN_LSZ2_HASH){exit 7}`,
  )
  .replace(
    " [Ediabas.API]::apiJob($unit,$job,$fixedArgs,'')",
    ` [Ediabas.API]::apiSetConfig('EcuPath',$env:TITAN_LSZ_ECU)|Out-Null
 [string]$resolvedEcu=''
 if(![Ediabas.API]::apiGetConfig('EcuPath',[ref]$resolvedEcu) -or $resolvedEcu -cne $env:TITAN_LSZ_ECU){exit 7}
 [Ediabas.API]::apiJob($unit,$job,$fixedArgs,'')`,
  )
  .replace(
    'if([Ediabas.API]::apiState() -ne 1){Write-Output ([Ediabas.API]::apiErrorCode());exit 6}',
    'if([Ediabas.API]::apiState() -ne 1){Write-Output ([Ediabas.API]::apiErrorCode());exit 11}',
  );
if (!scriptLsz.includes("$unit -cne 'd_00d0'") || !scriptLsz.includes("($unit+'.GRP')"))
  throw Error('Guarda de grupo LSZ ausente.');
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
  return ejecutar(physicalAction(moduleId, actionId));
}
function runLsz(valor) {
  if (!valoresAllBlocks.includes(valor)) throw Error('ALL_BLOCKS fuera de lista.');
  return ejecutar({ sgbd: grupo, hash: huellaGrupo, job: 'FS_LESEN', args: valor }, true);
}
const CERROJO = path.join(os.tmpdir(), 'titan-cable.lock');
function reservarCable(fichero = CERROJO) {
  for (let intento = 0; intento < 2; intento++) {
    try {
      fs.writeFileSync(fichero, String(process.pid), { flag: 'wx' });
      return () => fs.rmSync(fichero, { force: true });
    } catch (e) {
      if (e.code !== 'EEXIST') return null;
      // Un trabajo dura como máximo 30 s: un cerrojo más antiguo quedó huérfano.
      const st = fs.statSync(fichero, { throwIfNoEntry: false });
      if (st && Date.now() - st.mtimeMs < 60000) return null;
      fs.rmSync(fichero, { force: true });
    }
  }
  return null;
}
async function ejecutar(conf, lsz = false) {
  const liberar = reservarCable();
  if (!liberar) return { exit: 3, error: null, complete: false };
  let carpetaLsz = null;
  const ficherosLsz = ['d_00d0.GRP', 'LSZ.PRG', 'LSZ_2.PRG'];
  try {
    if (!obd(fs.readFileSync(config.bmw.ediabas.obdIni, 'latin1')))
      return { exit: 4, error: null, complete: false };
    if (lsz) {
      carpetaLsz = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-lsz-'));
      for (const fichero of ficherosLsz) {
        fs.copyFileSync(
          path.join(config.bmw.ediabas.ecu, fichero),
          path.join(carpetaLsz, fichero),
          fs.constants.COPYFILE_EXCL,
        );
      }
    }
    const { stdout } = await exec(
      'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', lsz ? scriptLsz : script],
      {
        cwd: config.bmw.ediabas.bin,
        windowsHide: true,
        shell: false,
        timeout: lsz ? 8000 : 30000,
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
          ...(lsz
            ? {
                TITAN_LSZ_ECU: carpetaLsz,
                TITAN_LSZ_HASH: huellaVariante('LSZ'),
                TITAN_LSZ2_HASH: huellaVariante('LSZ_2'),
              }
            : {}),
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
      error:
        (e.code === 6 || (lsz && e.code === 11)) && /^\d+$/.test(e.stdout?.trim())
          ? Number(e.stdout)
          : null,
      complete: false,
    };
  } finally {
    liberar();
    if (carpetaLsz) {
      for (const fichero of ficherosLsz) {
        try {
          fs.unlinkSync(path.join(carpetaLsz, fichero));
        } catch {}
      }
      try {
        fs.rmdirSync(carpetaLsz);
      } catch {}
    }
  }
}
module.exports = {
  runCatalog,
  runLsz,
  scriptLsz,
  script,
  withoutVin,
  sanitizePayload,
  reservarCable,
};
