'use strict';
/* Grabación en marcha del motor, con el cable abierto una sola vez. Solo lee: los únicos trabajos
   que admite son los STATUS_ de esta lista. Cada vuelta escribe una línea, así que si algo falla
   queda lo grabado hasta ahí. También convierte registros CSV de otros programas. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');
const config = require('./config.cjs');
const obd = require('./obd.cjs');
const puente = require('./ediabas-rev6.cjs');
const { MapaError } = require('./ms4x.cjs');
const { motivoSinDatos } = require('./lsz-lectura.cjs');

/* En cada vuelta se leen todos los rápidos y uno de los lentos, por turno. La MS43 da casi todo en
   una sola respuesta; la MS42 obliga a pedir cada dato por separado. */
const PLAN = Object.freeze({
  MS43: {
    sgbd: 'MS430DS0',
    rapidos: ['STATUS_MESSWERTEBLOCK'],
    lentos: ['STATUS_LAMBDA_MUL_1', 'STATUS_LAMBDA_MUL_2'],
    cada: 8,
  },
  MS42: {
    sgbd: 'MS420DS0',
    rapidos: ['STATUS_MOTORDREHZAHL', 'STATUS_PWG_WINKEL', 'STATUS_LMM_MASSE'],
    lentos: [
      'STATUS_GESCHWINDIGKEIT',
      'STATUS_ZUENDWINKEL',
      'STATUS_MOTORTEMPERATUR_MWB',
      'STATUS_OEL_TEMPERATUR_MWB',
      'STATUS_AN_LUFTTEMPERATUR_MWB',
      'STATUS_EINSPRITZZEIT',
      'STATUS_LAST',
      'STATUS_LAMBDA_INTEGRATOR_1',
      'STATUS_LAMBDA_INTEGRATOR_2',
      'STATUS_LAMBDA_MUL_1',
      'STATUS_LAMBDA_MUL_2',
    ],
    cada: 1,
  },
});
const SEGUNDOS_MAXIMOS = 300,
  FILAS_MAXIMAS = 14000;

function sustituir(texto, a, b) {
  if (!texto.includes(a)) throw Error('Guarda de grabación ausente.');
  return texto.replace(a, () => b);
}
const corte = puente.script.indexOf('try{\n [Ediabas.API]::apiJob(');
if (corte < 0) throw Error('Guarda de grabación ausente.');
const script =
  sustituir(
    puente.script.slice(0, corte),
    "$unit -cnotmatch '\\A[A-Z0-9_]{1,48}\\z' -or $job -cnotmatch '\\A[A-Z0-9_]{1,48}\\z'",
    "$unit -cnotin @('MS430DS0','MS420DS0') -or $job -cne 'STATUS_MOTORDREHZAHL' -or $env:TITAN_REG -cnotmatch '\\A[0-9]{1,3};[0-9]{1,2};STATUS_[A-Z0-9_]{1,40}(,STATUS_[A-Z0-9_]{1,40}){0,7};STATUS_[A-Z0-9_]{1,40}(,STATUS_[A-Z0-9_]{1,40}){0,15}\\z'",
  ) +
  String.raw`try{
 $limite,$cada,$r,$l=$env:TITAN_REG.Split(';')
 $rapidos=$r.Split(',')
 $lentos=$l.Split(',')
 $reloj=[Diagnostics.Stopwatch]::StartNew()
 $vuelta=0
 $fallos=0
 $turno=0
 while($reloj.Elapsed.TotalSeconds -lt [int]$limite -and !(Test-Path -LiteralPath $env:TITAN_REG_FIN)){
  $lista=@($rapidos)
  if($vuelta % [int]$cada -eq 0){$lista+=$lentos[$turno % $lentos.Length];$turno++}
  $campos=@{}
  $t=-1
  $error1=0
  foreach($nombre in $lista){
   [Ediabas.API]::apiJob($unit,$nombre,'','')
   $timer=[Diagnostics.Stopwatch]::StartNew()
   $tarde=$false
   while([Ediabas.API]::apiState() -eq 0){if($timer.Elapsed.TotalSeconds -gt 4){$tarde=$true;break};Start-Sleep -Milliseconds 1}
   if($t -lt 0){$t=[int]$reloj.ElapsedMilliseconds}
   if($tarde){[Ediabas.API]::apiBreak();$error1=19;continue}
   if([Ediabas.API]::apiState() -ne 1){$error1=[Ediabas.API]::apiErrorCode();continue}
   [uint16]$count=0
   if(![Ediabas.API]::apiResultNumber([ref]$count,1) -or $count -gt 128){continue}
   for($k=1;$k -le $count;$k++){
    [string]$key='';[string]$valor=''
    if([Ediabas.API]::apiResultName([ref]$key,$k,1) -and $key -cmatch '\ASTAT_[A-Z0-9_]{1,50}_(WERT|EINH)\z' -and [Ediabas.API]::apiResultText([ref]$valor,$key,1,'')){$campos[$key]=$valor.Trim()}
   }
  }
  if($campos.Count){$fallos=0;[Console]::Out.WriteLine((@{t=$t;c=$campos} | ConvertTo-Json -Compress));[Console]::Out.Flush()}
  else{$fallos++;if($fallos -ge 5){[Console]::Out.WriteLine('{"error":'+$error1+'}');exit 6}}
  $vuelta++
 }
}finally{[Ediabas.API]::apiEnd()}
`;

/* Lanza la grabación. «alFila» recibe cada vuelta según llega. Devuelve { exit, error }. */
async function grabar({ familia, segundos, fin, alFila }) {
  const plan = PLAN[familia];
  if (!plan || !Number.isInteger(segundos) || segundos < 5 || segundos > SEGUNDOS_MAXIMOS)
    throw Error('Grabación fuera de límites.');
  const liberar = puente.reservarCable();
  if (!liberar) return { exit: 3, error: null };
  const cerrojo = path.join(os.tmpdir(), 'titan-cable.lock');
  const latido = setInterval(() => {
    try {
      fs.utimesSync(cerrojo, new Date(), new Date());
    } catch {}
  }, 15000);
  latido.unref();
  try {
    if (!obd(fs.readFileSync(config.bmw.ediabas.obdIni, 'latin1'))) return { exit: 4, error: null };
    return await new Promise((ok) => {
      const hijo = spawn(
        'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', script],
        {
          cwd: config.bmw.ediabas.bin,
          windowsHide: true,
          shell: false,
          stdio: ['ignore', 'pipe', 'ignore'],
          timeout: (segundos + 40) * 1000,
          env: {
            ...config.entornoEdiabas,
            SystemRoot: 'C:\\Windows',
            WINDIR: 'C:\\Windows',
            TEMP: process.env.TEMP,
            TMP: process.env.TMP,
            PATH: config.bmw.ediabas.bin + ';C:\\Windows\\System32;C:\\Windows',
            PSModulePath: 'C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\Modules',
            TITAN_SGBD: plan.sgbd,
            TITAN_JOB: 'STATUS_MOTORDREHZAHL',
            TITAN_FIXED: '',
            TITAN_PRG_HASH: config.sgbd.variantes[plan.sgbd],
            TITAN_REG: [segundos, plan.cada, plan.rapidos.join(), plan.lentos.join()].join(';'),
            TITAN_REG_FIN: fin,
          },
        },
      );
      let resto = '',
        error = null;
      hijo.stdout.setEncoding('utf8');
      hijo.stdout.on('data', (d) => {
        const lineas = (resto + d).split(/\r?\n/);
        resto = lineas.pop().slice(0, 20000);
        for (const l of lineas) {
          if (/^\d{1,3}$/.test(l.trim())) error = Number(l);
          if (!l.startsWith('{')) continue;
          try {
            const x = JSON.parse(l);
            if (Number.isInteger(x.error)) error = x.error;
            else if (Number.isInteger(x.t) && x.c && typeof x.c === 'object') alFila(x);
          } catch {}
        }
      });
      hijo.on('error', () => ok({ exit: -1, error: null }));
      hijo.on('close', (codigo) => ok({ exit: codigo ?? 5, error }));
    });
  } finally {
    clearInterval(latido);
    liberar();
  }
}

/* EDIABAS da los números como texto. Solo pasan los que de verdad lo son. */
function lecturaDe(campos) {
  return Object.entries(campos).flatMap(([clave, v]) => {
    if (!/^STAT_[A-Z0-9_]{1,50}_WERT$/.test(clave) || typeof v !== 'string') return [];
    const t = v.trim().replace(',', '.');
    if (!/^[-+]?\d*\.?\d+(?:e[-+]?\d+)?$/i.test(t)) return [];
    const unidad = campos[clave.replace(/_WERT$/, '_EINH')];
    return [
      {
        clave,
        valor: Number(t),
        ...(typeof unidad === 'string' ? { unidad: unidad.slice(0, 20) } : {}),
      },
    ];
  });
}

/* ---------- Registros de otros programas ---------- */
/* Cabeceras habituales. Lo que no se reconoce se dice y no se usa: nunca se adivina. */
const CABECERAS = [
  ['rpm', /^(?:rpm|n|vueltas|engine speed|engine rpm|motordrehzahl|regimen.*)$/],
  ['velocidad', /^(?:velocidad|vehicle speed|speed|vs)$/],
  ['pedal', /^(?:pedal|pvs|pvs_av|accelerator.*|pedal (?:value|position|angle).*)$/],
  ['mariposa', /^(?:mariposa|tps|tps_av|throttle.*)$/],
  ['caudal', /^(?:caudal|maf_kgh|mass ?air ?flow|air ?mass ?flow|maf)$/],
  ['tension', /^(?:tension|battery voltage)$/],
  ['carga', /^(?:carga(?: calculada)?|load|engine load|relative load)$/],
  ['avance', /^(?:avance|ignition(?: timing| angle| advance)?|timing advance|iga_ign)$/],
  ['inyeccion', /^(?:inyeccion|injection time|injector pulse ?width|ti)$/],
  [
    'refrigerante',
    /^(?:refrigerante|temperatura de refrigerante|coolant temp(?:erature)?|tco|motortemperatur)$/,
  ],
  ['aceite', /^(?:aceite|oil temp(?:erature)?|toil|oeltemperatur)$/],
  ['admision', /^(?:admision|intake (?:air )?temp(?:erature)?|tia|iat)$/],
  [
    'correccion1',
    /^(?:correccion1|(?:lambda|fuel|stft).*(?:integrator|trim|control).*(?:bank )?1)$/,
  ],
  [
    'correccion2',
    /^(?:correccion2|(?:lambda|fuel|stft).*(?:integrator|trim|control).*(?:bank )?2)$/,
  ],
  ['lambda', /^(?:lambda|wideband(?: lambda| afr)?|afr|banda ancha)$/],
];
const PICADO =
  /^(?:picado_([1-6])|(?:knock retard|iga_knk|ignition retard|retardo?(?: por)? picado)[^0-9]*?(?:cyl(?:inder)?|cil(?:indro)?)?\W*([1-6]))$/;
function canalDe(cabecera) {
  const m = /^(.*?)\s*(?:[([]([^)\]]*)[)\]])?\s*$/.exec(cabecera.trim());
  const nombre = m[1].trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''),
    unidad = (m[2] ?? '').slice(0, 20);
  const p = PICADO.exec(nombre);
  if (p) return { clave: 'picado_' + (p[1] ?? p[2]), unidad };
  if (/^stat_[a-z0-9_]{1,50}_wert$/.test(nombre)) return { clave: nombre.toUpperCase(), unidad };
  const k = CABECERAS.find(([, re]) => re.test(nombre));
  // «afr» en el nombre vale como unidad: 14,7 no es una lambda.
  return k ? { clave: k[0], unidad: unidad || (/afr/.test(nombre) ? 'AFR' : '') } : null;
}
/* Imperiales a métricas. Una unidad que no se conoce se deja: el análisis decide si la usa. */
function metrica(clave, v, unidad) {
  if (/^(?:refrigerante|admision|aceite)$/.test(clave) && /^°?\s*f$/i.test(unidad))
    return [((v - 32) * 5) / 9, '°C'];
  if (clave === 'velocidad' && /mph/i.test(unidad)) return [v * 1.609344, 'km/h'];
  if (clave === 'caudal' && /^lb\/min$/i.test(unidad)) return [v * 27.2155, 'kg/h'];
  return [v, unidad];
}
function deCsv(texto, inicio) {
  if (typeof texto !== 'string' || !texto.trim()) throw new MapaError('El archivo está vacío.');
  const lineas = texto
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const primera = lineas[0],
    veces = (c) => primera.split(c).length - 1,
    sep = [';', '\t', ','].sort((a, b) => veces(b) - veces(a))[0];
  if (!veces(sep) || lineas.length < 3) throw new MapaError('No es una tabla CSV con cabecera.');
  if (lineas.length - 2 > FILAS_MAXIMAS)
    throw new MapaError('El registro es demasiado largo. Recórtalo a las tiradas.');
  const partir = (l) => l.split(sep).map((x) => x.trim().replace(/^"(.*)"$/, '$1'));
  const cabeceras = partir(primera);
  if (cabeceras.length > 64) throw new MapaError('El registro tiene demasiadas columnas.');
  const iTiempo = cabeceras.findIndex((c) => /^(?:time|tiempo|zeit|t)\b/i.test(c));
  if (iTiempo < 0) throw new MapaError('Falta la columna de tiempo.');
  const segunda = partir(lineas[1]);
  const conUnidades = /^(?:s|ms)$/i.test(segunda[iTiempo] ?? '');
  if (
    conUnidades &&
    (segunda.length !== cabeceras.length ||
      segunda.some(
        (u) => u.length > 20 || (u && !/^[a-zA-Z°%µΩ][a-zA-Z0-9°%µΩ·/²³ ._-]*$/.test(u)),
      ))
  )
    throw new MapaError('Fila de unidades no válida.');
  const filas = lineas.slice(conUnidades ? 2 : 1).map(partir);
  if (filas.length < 2 || filas.length > FILAS_MAXIMAS)
    throw new MapaError('Cantidad de muestras no válida.');
  const canales = cabeceras.map((c, i) => (i === iTiempo ? null : canalDe(c)));
  if (conUnidades)
    canales.forEach((c, i) => {
      if (!c) return;
      if (c.unidad && segunda[i] && c.unidad !== segunda[i])
        throw new MapaError('Unidades contradictorias.');
      c.unidad ||= segunda[i];
    });
  const claves = canales.filter(Boolean).map((c) => c.clave);
  if (new Set(claves).size !== claves.length)
    throw new MapaError('Hay dos columnas con el mismo dato. Deja solo una.');
  if (!claves.some((c) => c === 'rpm' || /MOTORDREHZAHL/.test(c)))
    throw new MapaError('No encuentro la columna de vueltas (rpm).');
  const num = (x) => {
    const t = sep === ',' ? x : x.replace(',', '.');
    return /^[-+]?\d*\.?\d+(?:e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
  };
  const tiempos = filas.map((f) => num(f[iTiempo] ?? ''));
  const buenos = tiempos.filter(Number.isFinite);
  if (buenos.length < filas.length * 0.9)
    throw new MapaError(
      'La columna de tiempo tiene que ser un número, en segundos o milisegundos.',
    );
  /* Si la cabecera no lo dice, el paso entre filas lo aclara: nadie graba cada 10 segundos. */
  const pasos = buenos
    .slice(1)
    .map((t, i) => t - buenos[i])
    .filter((x) => x > 0)
    .sort((a, b) => a - b);
  const paso = pasos[pasos.length >> 1];
  if (!(paso > 0)) throw new MapaError('El tiempo del registro no avanza.');
  const cabTiempo = cabeceras[iTiempo],
    ms = conUnidades
      ? segunda[iTiempo].toLowerCase() === 'ms'
        ? 1
        : 1000
      : /\bms(?:ec)?\b|milis/i.test(cabTiempo)
        ? 1
        : /\bs(?:ec|eg)?\b|segund|second/i.test(cabTiempo.replace(/^\w+/, ''))
          ? 1000
          : paso >= 5
            ? 1
            : 1000;
  const muestras = [];
  filas.forEach((f, i) => {
    if (!Number.isFinite(tiempos[i])) return;
    const lectura = canales.flatMap((c, j) => {
      const v = c ? num(f[j] ?? '') : NaN;
      if (!Number.isFinite(v)) return [];
      const [valor, unidad] = metrica(c.clave, v, c.unidad);
      return [{ clave: c.clave, valor, ...(unidad ? { unidad } : {}) }];
    });
    if (lectura.length)
      muestras.push({
        fecha: new Date(inicio + (tiempos[i] - buenos[0]) * ms).toISOString(),
        lectura,
      });
  });
  return {
    muestras,
    usadas: cabeceras.filter((_, i) => canales[i]),
    sinUsar: cabeceras.filter((_, i) => i !== iTiempo && !canales[i]).slice(0, 64),
  };
}

/* ---------- Grabación en curso ---------- */
/* Una grabación cada vez. Al terminar queda en la carpeta Grabaciones hasta que se asigna a una
   prueba; el archivo no se borra. */
function crearRegistro({
  root,
  clock = Date.now,
  run = grabar,
  runGrupo = puente.runGrupo,
  tmp = os.tmpdir(),
}) {
  const carpeta = path.join(root, 'Grabaciones');
  const NOMBRE = /^grabacion-\d{8}-\d{6}-[0-9a-f]{8}(?:-demo)?$/;
  // Evidencia local de esta ejecución. Un JSON ajeno no puede autoacreditar su origen.
  const capturas = new Map();
  const huella = (bytes) => createHash('sha256').update(bytes).digest('hex');
  let estado = null;
  const nada = {
    activa: false,
    segundos: 0,
    muestras: 0,
    porSegundo: 0,
    ultima: [],
    grabacion: null,
    error: null,
  };
  function progreso() {
    if (!estado) return { ...nada };
    const { activa, muestras, inicio, grabacion, error, familia, parando, simulado } = estado;
    const n = muestras.length,
      dura = n > 1 ? (Date.parse(muestras[n - 1].fecha) - Date.parse(muestras[0].fecha)) / 1000 : 0;
    return {
      activa,
      parando,
      familia,
      // La procedencia de esta grabación la fijó la identificación (ver iniciar).
      // Solo se afirma cuando hay una grabación en curso o terminada; nunca en un estado inactivo.
      origen: !n || simulado === undefined ? undefined : simulado ? 'SIMULADO' : 'REAL',
      segundos: activa ? Math.round((clock() - inicio) / 1000) : Math.round(dura),
      muestras: n,
      porSegundo: dura > 0 ? Number(((n - 1) / dura).toFixed(1)) : 0,
      ultima: n ? muestras[n - 1].lectura.slice(0, 40) : [],
      grabacion,
      error,
    };
  }
  function guardar(datos, coche) {
    fs.mkdirSync(carpeta, { recursive: true });
    if (fs.lstatSync(carpeta).isSymbolicLink())
      throw new MapaError('La carpeta de grabaciones no es válida.', 500);
    const sello = new Date(clock())
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '-')
      .slice(0, 15);
    const id =
      'grabacion-' + sello + '-' + randomUUID().slice(0, 8) + (datos.ejemplo ? '-demo' : '');
    const bytes = JSON.stringify(datos) + '\n';
    fs.writeFileSync(path.join(carpeta, id + '.json'), bytes, {
      flag: 'wx',
      mode: 0o600,
    });
    capturas.set(id, { coche, origen: datos.origen, huella: huella(bytes) });
    return id;
  }
  async function iniciar({ coche, familia, segundos = 120 }) {
    if (estado?.activa) throw new MapaError('Ya hay una grabación en marcha.', 409);
    if (!Object.hasOwn(PLAN, familia)) throw new MapaError('Elige MS42 o MS43.');
    if (!Number.isInteger(segundos) || segundos < 5 || segundos > SEGUNDOS_MAXIMOS)
      throw new MapaError('La grabación dura entre 5 y ' + SEGUNDOS_MAXIMOS + ' segundos.');
    const e = {
      activa: true,
      parando: false,
      familia,
      inicio: clock(),
      muestras: [],
      grabacion: null,
      error: null,
      fin: path.join(tmp, 'titan-registro-' + randomUUID() + '.fin'),
    };
    estado = e;
    try {
      const g = await runGrupo('motor', 'identificar');
      const motivo = motivoSinDatos(g);
      if (motivo) throw new MapaError(motivo, 502);
      const variante = g.resolvedVariant ?? '';
      if (variante !== PLAN[familia].sgbd)
        throw new MapaError(
          variante
            ? 'El coche conectado no lleva una ' + familia + '. Elige el coche correcto.'
            : 'La centralita del motor no ha dicho cuál es.',
          502,
        );
      if (e.parando) throw new MapaError('Grabación cancelada.');
      // La procedencia la fija la identificación: REAL solo con la marca de EDIABAS; si no, simulada.
      const simulado = g.variantSource !== 'grupo-ediabas';
      e.simulado = simulado;
      const t0 = clock();
      e.inicio = t0;
      const r = await run({
        familia,
        segundos,
        fin: e.fin,
        alFila: ({ t, c }) => {
          const lectura = lecturaDe(c);
          if (lectura.length && e.muestras.length < FILAS_MAXIMAS)
            e.muestras.push({ fecha: new Date(t0 + t).toISOString(), lectura });
        },
      });
      if (r.exit !== 0)
        e.error = motivoSinDatos(r) || 'La grabación se cortó (código ' + r.exit + ').';
      if (e.muestras.length < 2) e.error ??= 'No ha llegado ningún dato.';
      else
        e.grabacion = guardar(
          {
            formato: 'titan-grabacion/1',
            origen: simulado ? 'SIMULADO' : 'REAL',
            fuente: simulado ? 'demo' : 'coche',
            familia,
            fecha: new Date(t0).toISOString(),
            muestras: e.muestras,
          },
          coche,
        );
    } catch (x) {
      e.error = x instanceof MapaError ? x.message : 'No se pudo grabar.';
    } finally {
      fs.rmSync(e.fin, { force: true });
      e.activa = false;
      e.parando = false;
    }
    return progreso();
  }
  function parar() {
    if (estado?.activa) {
      estado.parando = true;
      fs.writeFileSync(estado.fin, '');
    }
    return progreso();
  }
  function importar({ nombre, texto }) {
    if (typeof nombre !== 'string' || !/\.(?:csv|txt|log)$/i.test(nombre))
      throw new MapaError('Elige un registro CSV.');
    const { muestras, usadas, sinUsar } = deCsv(texto, clock() - 3600000);
    if (muestras.length < 2) throw new MapaError('El registro no tiene datos que se puedan usar.');
    const grabacion = guardar({
      formato: 'titan-grabacion/1',
      // Un archivo aportado por quien lo importa no se ha verificado contra el coche:
      // conserva siempre la procedencia APORTADO.
      origen: 'APORTADO',
      fuente: 'archivo',
      fecha: new Date(clock()).toISOString(),
      muestras,
    });
    return { grabacion, origen: 'APORTADO', muestras: muestras.length, usadas, sinUsar };
  }
  function abrir(id, coche) {
    if (typeof id !== 'string' || !NOMBRE.test(id))
      throw new MapaError('Grabación no válida.', 404);
    const file = path.join(carpeta, id + '.json');
    let datos, bytes;
    try {
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.size > 64 * 1024 * 1024) throw Error();
      bytes = fs.readFileSync(file);
      datos = JSON.parse(bytes);
    } catch {
      throw new MapaError('Esa grabación no existe o está dañada.', 404);
    }
    if (datos.formato !== 'titan-grabacion/1' || !Array.isArray(datos.muestras))
      throw new MapaError('Esa grabación está dañada.');
    const evidencia = capturas.get(id);
    const sha256 = huella(bytes);
    if (evidencia && evidencia.huella !== sha256)
      throw new MapaError('Grabación modificada: no se puede acreditar su integridad.');
    if (evidencia?.origen === 'REAL' && coche !== undefined && evidencia.coche !== coche)
      throw new MapaError('La grabación no está vinculada a este coche.');
    const origen = evidencia?.origen ?? (datos.origen === 'SIMULADO' ? 'SIMULADO' : 'APORTADO');
    return {
      ...datos,
      origen,
      importadoEnSesion: evidencia?.origen === 'APORTADO',
      fuente: evidencia ? datos.fuente : 'archivo',
      sha256,
    };
  }

  // La página de ejemplos no puede declarar mediciones ni elegir una ruta.
  const modelo = require('../paginas/registro-conduccion.js');
  function abrirEjemplo(id) {
    const { ejemplo, fecha, muestras, origen, selloEjemplo } = abrir(id);
    const escenario = modelo.escenarios.find((x) => x.id === ejemplo);
    if (
      origen !== 'SIMULADO' ||
      !escenario ||
      !muestras.length ||
      muestras.length > escenario.cantidad ||
      selloEjemplo !== huella(JSON.stringify({ ejemplo, fecha, muestras }))
    )
      throw new MapaError('Ejemplo dañado.');
    const filas = muestras.map(({ fecha: instante, lectura }, i) => {
      const t = Date.parse(instante) - Date.parse(fecha);
      if (t !== i * 250) throw new MapaError('Tiempo de ejemplo no válido.');
      const fila = { t };
      for (const [clave] of modelo.canales) {
        const valor = lectura.find((x) => x.clave === clave)?.valor;
        if (!Number.isFinite(valor)) throw new MapaError('Muestra no válida.');
        fila[clave] = valor;
      }
      return fila;
    });
    return {
      id,
      archivo: 'Grabaciones/' + id + '.json',
      origen,
      fecha,
      nombre: escenario.nombre,
      filas,
    };
  }
  function guardarEjemplo({ escenario: ejemplo, cantidad }) {
    const plantilla = modelo.escenarios.find((x) => x.id === ejemplo);
    if (!plantilla || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > plantilla.cantidad)
      throw new MapaError('Ejemplo o duración no válidos.');
    const inicio = clock(),
      fecha = new Date(inicio).toISOString();
    const muestras = modelo
      .ejemplo(ejemplo)
      .filas.slice(0, cantidad)
      .map((fila) => ({
        fecha: new Date(inicio + fila.t).toISOString(),
        lectura: modelo.canales.map(([clave, , , unidad]) => ({
          clave,
          unidad,
          valor: fila[clave],
        })),
      }));
    const selloEjemplo = huella(JSON.stringify({ ejemplo, fecha, muestras }));
    const id = guardar({
      formato: 'titan-grabacion/1',
      fuente: 'ejemplo',
      origen: 'SIMULADO',
      fecha,
      ejemplo,
      muestras,
      selloEjemplo,
    });
    return abrirEjemplo(id);
  }
  function ejemplos() {
    const registros = [];
    let danadas = 0;
    if (fs.existsSync(carpeta)) {
      if (fs.lstatSync(carpeta).isSymbolicLink())
        throw new MapaError('Carpeta de grabaciones no válida.');
      for (const nombre of fs
        .readdirSync(carpeta)
        .filter((x) => x.endsWith('-demo.json'))
        .sort()
        .reverse()) {
        try {
          registros.push(abrirEjemplo(nombre.slice(0, -5)));
        } catch {
          danadas++;
        }
      }
    }
    return { registros, danadas };
  }
  return { iniciar, parar, progreso, importar, abrir, guardarEjemplo, ejemplos };
}

module.exports = { crearRegistro, grabar, deCsv, lecturaDe, script, PLAN, SEGUNDOS_MAXIMOS };
