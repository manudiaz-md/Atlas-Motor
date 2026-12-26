'use strict';
const config = require('./config.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { physicalAction, trabajoGrupo } = require('./catalogo-rev6.cjs');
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
/* Trabajos por grupo de cualquier módulo: leer y, con permiso, borrar averías. EDIABAS resuelve
   la variante dentro de una carpeta temporal que contiene únicamente ficheros con huella. */
function sustituir(texto, pares) {
  return pares.reduce((t, [a, b]) => {
    if (!t.includes(a)) throw Error('Guarda de lectura por grupo ausente.');
    return t.replace(a, () => b);
  }, texto);
}
const scriptGrupo = sustituir(script, [
  [
    "$unit -cnotmatch '\\A[A-Z0-9_]{1,48}\\z' -or $job -cnotmatch '\\A[A-Z0-9_]{1,48}\\z'",
    "$unit -cnotmatch '\\A[a-z0-9_]{1,48}\\z' -or $job -cnotin @('IDENT','FS_LESEN','FS_LOESCHEN') -or ($fixedArgs -and ($job -cne 'FS_LOESCHEN' -or $fixedArgs -cnotmatch '\\A[0-9]{1,2};20[0-9]{2}\\z'))",
  ],
  [
    "$sgbdPath=Join-Path $env:TITAN_ECU_ROOT ($unit+'.PRG')",
    "$sgbdPath=Join-Path $env:TITAN_GRUPO_ECU ($unit+'.GRP')",
  ],
  [
    '$ini=Get-Content',
    `foreach($p in $env:TITAN_GRUPO_HUELLAS.Split(';')){
 $n,$h=$p.Split('=')
 if($h -cnotmatch '\\A[A-F0-9]{64}\\z' -or (Get-FileHash -LiteralPath (Join-Path $env:TITAN_GRUPO_ECU $n) -Algorithm SHA256).Hash -cne $h){exit 7}
}
$ini=Get-Content`,
  ],
  [
    " [Ediabas.API]::apiJob($unit,$job,$fixedArgs,'')",
    ` [Ediabas.API]::apiSetConfig('EcuPath',$env:TITAN_GRUPO_ECU)|Out-Null
 [string]$resolvedEcu=''
 if(![Ediabas.API]::apiGetConfig('EcuPath',[ref]$resolvedEcu) -or $resolvedEcu -cne $env:TITAN_GRUPO_ECU){exit 7}
 [Ediabas.API]::apiJob($unit,$job,$fixedArgs,'')`,
  ],
  ['TotalSeconds -gt 12', 'TotalSeconds -gt 20'],
  // Telegramas y bytes sueltos: algunos ficheros los devuelven en binario y no se muestran.
  [
    "if($key -ceq 'F_HEX_CODE'){continue}",
    "if($key -cmatch '\\A(F_HEX_CODE|TELEGRAMM|_.*|BFU|EFU|PRUEFCODE)\\z'){continue}",
  ],
]);
/* Codificación: varios trabajos seguidos con su bloque binario, en una sola apertura del cable.
   Se para en el primero que falle. Solo los ficheros y trabajos de esta lista. */
const TRABAJOS_LEER = Object.freeze(['IDENT', 'C_C_LESEN', 'C_S_LESEN']);
const TRABAJOS_GRABAR = Object.freeze(['C_C_AUFTRAG', 'C_S_AUFTRAG']);
// El cuadro guarda una suma de control: BMW la recalcula al terminar y reinicia el módulo.
const TRABAJOS_CUADRO = Object.freeze(['C_CHECKSUM', 'SOFTWARE_RESET']);
const SGBD_CUADRO = Object.freeze(['C_KMB46', 'KOMBI46R']);
const SIN_DATOS = Object.freeze(['IDENT', 'SOFTWARE_RESET']);
const inicioTrabajo = script.indexOf('try{\n [Ediabas.API]::apiJob(');
if (inicioTrabajo < 0) throw Error('Guarda de codificación ausente.');
const scriptCodificacion =
  sustituir(script.slice(0, inicioTrabajo), [
    [
      "$job -cnotmatch '\\A[A-Z0-9_]{1,48}\\z'",
      "$job -cne 'IDENT' -or $env:TITAN_COD_TRABAJOS -cnotmatch '\\A(IDENT:|C_[CS]_(LESEN|AUFTRAG):([0-9A-F]{2}){23,276})(;(IDENT:|SOFTWARE_RESET:|C_CHECKSUM:([0-9A-F]{2}){24}|C_[CS]_(LESEN|AUFTRAG):([0-9A-F]{2}){23,276})){0,95}\\z' -or ($env:TITAN_COD_TRABAJOS -cmatch 'C_CHECKSUM|SOFTWARE_RESET' -and $unit -cnotin @('C_KMB46','KOMBI46R'))",
    ],
  ]) +
  String.raw`try{
 $hechos=@()
 foreach($t in $env:TITAN_COD_TRABAJOS.Split(';')){
  $nombre,$hex=$t.Split(':')
  if($hex){
   $b=New-Object byte[] ($hex.Length/2)
   for($q=0;$q -lt $b.Length;$q++){$b[$q]=[Convert]::ToByte($hex.Substring(2*$q,2),16)}
   [Ediabas.API]::apiJobData($unit,$nombre,$b,$b.Length,'')
  }else{[Ediabas.API]::apiJob($unit,$nombre,'','')}
  $timer=[Diagnostics.Stopwatch]::StartNew()
  $tarde=$false
  while([Ediabas.API]::apiState() -eq 0){if($timer.Elapsed.TotalSeconds -gt 15){$tarde=$true;break};Start-Sleep -Milliseconds 20}
  $uno=@{job=$nombre;estado='';campos=@{};datos='';error=0}
  if($tarde){$uno.estado='SIN_RESPUESTA';$uno.error=19;$hechos+=$uno;break}
  if([Ediabas.API]::apiState() -ne 1){$uno.estado='ERROR_EDIABAS';$uno.error=[Ediabas.API]::apiErrorCode();$hechos+=$uno;break}
  [uint16]$n=0
  if(![Ediabas.API]::apiResultSets([ref]$n) -or $n -gt 8){throw 'Conjuntos invalidos'}
  for($i=1;$i -le $n;$i++){
   [string]$v=''
   if([Ediabas.API]::apiResultText([ref]$v,'JOB_STATUS',$i,'')){$uno.estado=$v.Trim()}
   if($nombre -ceq 'IDENT'){
    [uint16]$count=0
    if(![Ediabas.API]::apiResultNumber([ref]$count,$i) -or $count -gt 128){throw 'Campos invalidos'}
    for($k=1;$k -le $count;$k++){
     [string]$key='';[string]$valor=''
     if([Ediabas.API]::apiResultName([ref]$key,$k,$i) -and $key -cmatch '\A(ID_[A-Z0-9_]{1,40}|AIF_DATUM)\z' -and [Ediabas.API]::apiResultText([ref]$valor,$key,$i,'')){$uno.campos[$key]=$valor.Trim()}
    }
   }elseif($nombre -cmatch 'LESEN'){
    [byte[]]$datos=$null
    [uint16]$largo=0
    if([Ediabas.API]::apiResultBinary([ref]$datos,[ref]$largo,'CODIER_DATEN',$i)){$uno.datos=[BitConverter]::ToString($datos,0,$largo).Replace('-','')}
   }
  }
  $hechos+=$uno
  if($uno.estado -cne 'OKAY'){break}
 }
 @{unit=$unit;trabajos=@($hechos)} | ConvertTo-Json -Compress -Depth 6
}finally{[Ediabas.API]::apiEnd()}
`;
/* Lectura de memoria de la DME, a trozos y en una sola apertura del cable. Solo lee: el único
   trabajo que admite es SPEICHER_LIN_LESEN. La MS42 también se lee con el fichero de la MS43:
   la orden es la misma y el suyo corta los datos en el primer byte a cero. */
const scriptMemoria =
  sustituir(script.slice(0, inicioTrabajo), [
    [
      "$unit -cnotmatch '\\A[A-Z0-9_]{1,48}\\z' -or $job -cnotmatch '\\A[A-Z0-9_]{1,48}\\z'",
      "$unit -cne 'MS430DS0' -or $job -cne 'SPEICHER_LIN_LESEN' -or $env:TITAN_MEM -cnotmatch '\\A[0-9]{1,6};[0-9]{1,3};[0-9]{1,3}\\z'",
    ],
  ]) +
  String.raw`try{
 [int]$dir,[int]$trozo,[int]$veces=$env:TITAN_MEM.Split(';')
 $hex=New-Object Text.StringBuilder
 $fallo=0
 $estado='OKAY'
 for($i=0;$i -lt $veces;$i++){
  $a=$dir+$i*$trozo
  $bien=$false
  for($intento=0;$intento -lt 3 -and !$bien;$intento++){
   [Ediabas.API]::apiJob($unit,$job,"$a;$trozo",'')
   $timer=[Diagnostics.Stopwatch]::StartNew()
   $tarde=$false
   while([Ediabas.API]::apiState() -eq 0){if($timer.Elapsed.TotalSeconds -gt 8){$tarde=$true;break};Start-Sleep -Milliseconds 5}
   if($tarde){$fallo=19;continue}
   if([Ediabas.API]::apiState() -ne 1){$fallo=[Ediabas.API]::apiErrorCode();continue}
   [string]$v=''
   if([Ediabas.API]::apiResultText([ref]$v,'JOB_STATUS',1,'')){$estado=$v.Trim()}
   if($estado -cne 'OKAY'){continue}
   [byte[]]$datos=$null
   [uint16]$largo=0
   if(![Ediabas.API]::apiResultBinary([ref]$datos,[ref]$largo,'SPEICHER_LIN_LESEN_WERT',1)){$estado='SIN_DATOS';continue}
   if($largo -ne $trozo){$estado='LARGO_'+$largo;continue}
   [void]$hex.Append([BitConverter]::ToString($datos,0,$trozo).Replace('-',''))
   $bien=$true
  }
  if(!$bien){break}
  $fallo=0
  $estado='OKAY'
 }
 @{unit=$unit;estado=$estado;error=$fallo;datos=$hex.ToString()} | ConvertTo-Json -Compress
}finally{[Ediabas.API]::apiEnd()}
`;
async function runMemoria(sgbd, { desde, trozo = 128, veces = 32 }) {
  if (
    sgbd !== 'MS430DS0' ||
    ![desde, trozo, veces].every(Number.isInteger) ||
    trozo < 1 ||
    trozo > 200 ||
    veces < 1 ||
    veces > 128 ||
    desde < 0 ||
    desde + trozo * veces > 0x80000
  )
    throw Error('Lectura de memoria fuera de límites.');
  const r = await ejecutar({
    sgbd,
    hash: config.sgbd.variantes[sgbd],
    job: 'SPEICHER_LIN_LESEN',
    args: '',
    memoria: [desde, trozo, veces].join(';'),
  });
  if (r.exit !== 0) return r;
  if (
    r.unit !== sgbd ||
    !/^([0-9A-F]{2})*$/.test(r.datos ?? '-') ||
    r.datos.length > 2 * trozo * veces
  )
    return { exit: 10, error: null };
  return {
    exit: 0,
    estado: String(r.estado),
    error: Number(r.error) || 0,
    bytes: Buffer.from(r.datos, 'hex'),
  };
}
const listaTrabajos = (trabajos) =>
  trabajos
    .map(({ job, datos }) => job + ':' + (datos ? datos.toString('hex').toUpperCase() : ''))
    .join(';');
async function runCodificacion(sgbd, trabajos, { grabar = false } = {}) {
  const hash = config.sgbd.codificacion[sgbd];
  if (!Object.hasOwn(config.sgbd.codificacion, sgbd) || !hash)
    throw Error('Fichero de codificación fuera de lista.');
  const permitidos = !grabar
    ? TRABAJOS_LEER
    : [
        ...TRABAJOS_LEER,
        ...TRABAJOS_GRABAR,
        ...(SGBD_CUADRO.includes(sgbd) ? TRABAJOS_CUADRO : []),
      ];
  if (
    !Array.isArray(trabajos) ||
    !trabajos.length ||
    trabajos.length > 96 ||
    trabajos.some(
      ({ job, datos }) =>
        !permitidos.includes(job) || SIN_DATOS.includes(job) !== (datos === undefined),
    )
  )
    throw Error('Trabajo de codificación fuera de lista.');
  const r = await ejecutar({
    sgbd,
    hash,
    job: 'IDENT',
    args: '',
    lista: listaTrabajos(trabajos),
  });
  if (r.exit !== 0) return r;
  const hechos = Array.isArray(r.trabajos) ? r.trabajos : [];
  if (
    r.unit !== sgbd ||
    !hechos.length ||
    hechos.length > trabajos.length ||
    hechos.some(
      (h, i) =>
        h?.job !== trabajos[i].job ||
        typeof h.estado !== 'string' ||
        !/^([0-9A-F]{2})*$/.test(h.datos ?? ''),
    )
  )
    return { exit: 10, error: null, complete: false };
  return {
    exit: 0,
    unit: sgbd,
    trabajos: hechos.map((h) => ({
      job: h.job,
      estado: h.estado,
      error: Number(h.error) || 0,
      datos: Buffer.from(h.datos ?? '', 'hex'),
      campos: Object.fromEntries(
        Object.entries(h.campos ?? {})
          .filter(([k, v]) => !protectedLabels.test(k) && typeof v === 'string')
          .map(([k, v]) => [k, withoutVin(v)]),
      ),
    })),
  };
}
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
async function runCatalog(moduleId, actionId, sgbd, ...extra) {
  if (extra.length) throw Error('TITÁN no acepta argumentos de ejecución externos.');
  return ejecutar(physicalAction(moduleId, actionId, sgbd));
}
/* Un trabajo suelto de un fichero con huella. Qué es lectura y qué pide permiso lo decide
   trabajos-prg.cjs; quien llama a esto con uno que mueve algo ya tiene el permiso. */
async function runTrabajo(pedido) {
  const t = require('./trabajos-prg.cjs').comprobar(pedido);
  return ejecutar({
    sgbd: t.sgbd,
    hash: config.sgbd.variantes[t.sgbd],
    job: t.trabajo,
    args: t.argumentosPedidos,
  });
}
function runLsz(valor) {
  if (!valoresAllBlocks.includes(valor)) throw Error('ALL_BLOCKS fuera de lista.');
  return ejecutar({ sgbd: grupo, hash: huellaGrupo, job: 'FS_LESEN', args: valor }, true);
}
const grupoBueno = new Map();
async function runGrupo(moduleId, actionId, ...extra) {
  if (extra.length) throw Error('TITÁN no acepta argumentos de ejecución externos.');
  const { job, args, grupos, variantes } = trabajoGrupo(moduleId, actionId);
  // El que respondió la última vez va primero: ahorra una espera en cada lectura.
  const orden = [...grupos].sort(
    (a, b) => (grupoBueno.get(moduleId) === b.archivo) - (grupoBueno.get(moduleId) === a.archivo),
  );
  let ultimo;
  for (const g of orden) {
    const nombre = g.archivo.replace(/\.grp$/, '');
    ultimo = await ejecutar({ sgbd: nombre, hash: g.sha256, job, args }, false, variantes);
    if (ultimo.exit === 0) {
      const variante = ultimo.reportedVariant?.toUpperCase();
      if (!variantes.some((v) => v.sgbd === variante)) return { ...ultimo, resolvedVariant: null };
      grupoBueno.set(moduleId, g.archivo);
      return {
        ...ultimo,
        resolvedVariant: variante,
        variantSource: 'grupo-ediabas',
        grupo: nombre,
      };
    }
    // Sin cable, cable ocupado o configuración incorrecta: el otro grupo fallará igual.
    if ([2, 3, 4, 7, 9].includes(ultimo.exit)) break;
  }
  return ultimo;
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
async function ejecutar(conf, lsz = false, variantes = null) {
  const liberar = reservarCable();
  if (!liberar) return { exit: 3, error: null, complete: false };
  // Un cerrojo antiguo se da por huérfano: mientras el trabajo siga vivo, se renueva.
  const latido = setInterval(() => {
    try {
      fs.utimesSync(CERROJO, new Date(), new Date());
    } catch {}
  }, 15000);
  latido.unref();
  let carpetaLsz = null;
  const ficherosLsz = variantes
    ? [conf.sgbd + '.GRP', ...variantes.map((v) => v.sgbd + '.PRG')]
    : ['d_00d0.GRP', 'LSZ.PRG', 'LSZ_2.PRG'];
  try {
    if (!obd(fs.readFileSync(config.bmw.ediabas.obdIni, 'latin1')))
      return { exit: 4, error: null, complete: false };
    if (lsz || variantes) {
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
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        conf.memoria
          ? scriptMemoria
          : conf.lista
            ? scriptCodificacion
            : variantes
              ? scriptGrupo
              : lsz
                ? scriptLsz
                : script,
      ],
      {
        cwd: config.bmw.ediabas.bin,
        windowsHide: true,
        shell: false,
        // Arrancar el puente ya cuesta unos segundos: con 8 s la LSZ no llegaba a contestar.
        // Una codificación son muchos bloques seguidos y no se corta a la mitad.
        timeout: conf.lista || conf.memoria ? 240000 : 30000,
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
          ...(conf.lista ? { TITAN_COD_TRABAJOS: conf.lista } : {}),
          ...(conf.memoria ? { TITAN_MEM: conf.memoria } : {}),
          ...(lsz
            ? {
                TITAN_LSZ_ECU: carpetaLsz,
                TITAN_LSZ_HASH: huellaVariante('LSZ'),
                TITAN_LSZ2_HASH: huellaVariante('LSZ_2'),
              }
            : {}),
          ...(variantes
            ? {
                TITAN_GRUPO_ECU: carpetaLsz,
                TITAN_GRUPO_HUELLAS: variantes.map((v) => v.sgbd + '.PRG=' + v.sha256).join(';'),
              }
            : {}),
        },
      },
    );
    try {
      if (conf.lista || conf.memoria) return { exit: 0, ...JSON.parse(stdout) };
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
    clearInterval(latido);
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
  runTrabajo,
  runLsz,
  runGrupo,
  runCodificacion,
  listaTrabajos,
  runMemoria,
  scriptMemoria,
  scriptCodificacion,
  scriptGrupo,
  scriptLsz,
  script,
  withoutVin,
  sanitizePayload,
  reservarCable,
};
