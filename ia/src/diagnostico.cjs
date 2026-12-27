'use strict';
// Autodiagnóstico: dependencias, configuración y estado real de la comunicación.
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const { rutas, sha256 } = require('./base.cjs');
const config = require('../../escritorio/config.cjs');
const obdValido = require('../../escritorio/obd.cjs');

const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const SONDA = `$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$p=@(Get-CimInstance Win32_PnPEntity | Where-Object { $_.Present -and $_.PNPDeviceID -match '^(FTDIBUS|USB\\\\VID_0403)' } | ForEach-Object {
 $l=(Get-ItemProperty -LiteralPath ('HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\'+$_.PNPDeviceID+'\\Device Parameters') -Name LatencyTimer).LatencyTimer
 @{nombre=$_.Name;clase=$_.PNPClass;codigo=$_.ConfigManagerErrorCode;latencia=$l} })
$d=@(Get-CimInstance Win32_PnPSignedDriver -Filter "DriverProviderName='FTDI'" | ForEach-Object { $_.DriverVersion } | Sort-Object -Unique)
$inf=@(Get-ChildItem "$env:SystemRoot\\System32\\DriverStore\\FileRepository" -Directory -Filter 'ftdi*.inf_*' | ForEach-Object Name)
$procesos=@(Get-Process INPA,INPALOAD,Tool32,WinKFP,winkfpt,NCSEXPER,BMWScan140 | ForEach-Object ProcessName)
$puertos=[IO.Ports.SerialPort]::GetPortNames()
@{dispositivos=$p;controladores=$d;almacen=$inf;procesos=$procesos;puertos=@($puertos)}|ConvertTo-Json -Depth 4 -Compress`;

async function sondaWindows() {
  if (process.platform !== 'win32') return null;
  try {
    const { stdout } = await exec(PS, ['-NoProfile', '-NonInteractive', '-Command', SONDA], {
      windowsHide: true,
      timeout: 30000,
    });
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

function archivo(ruta, hash) {
  if (!fs.existsSync(ruta)) return { ruta, presente: false, verificado: false };
  if (!hash) return { ruta, presente: true, verificado: null };
  const h = sha256(fs.readFileSync(ruta)).toUpperCase();
  return { ruta, presente: true, verificado: h === hash, sha256: h };
}
function arquitecturaPE(ruta) {
  try {
    const fd = fs.openSync(ruta, 'r'),
      b = Buffer.alloc(4096);
    fs.readSync(fd, b, 0, 4096, 0);
    fs.closeSync(fd);
    const m = b.readUInt16LE(b.readUInt32LE(0x3c) + 4);
    return { 0x14c: '32 bits', 0x8664: '64 bits' }[m] ?? 'desconocida';
  } catch {
    return null;
  }
}
const contar = (dir, re) => {
  try {
    return fs.readdirSync(dir).filter((f) => re.test(f)).length;
  } catch {
    return null;
  }
};

function dependencias() {
  const { programas, ediabas } = config.bmw;
  // NCS Dummy es opcional y funciona sin cable: no cuenta como dependencia obligatoria.
  const { ncsdummy, ...obligatorios } = programas;
  const prgs = Object.entries(config.sgbd.variantes).map(([n, h]) => ({
    nombre: n + '.PRG',
    ...archivo(path.join(ediabas.ecu, n + '.PRG'), h),
  }));
  const grupos = Object.entries(config.sgbd.grupos).map(([n, h]) => ({
    nombre: n,
    ...archivo(path.join(ediabas.ecu, n), h),
  }));
  return {
    programas: Object.fromEntries(
      Object.entries(obligatorios).map(([k, v]) => [k, archivo(v.ruta, v.sha256)]),
    ),
    herramientasOpcionales: {
      // Visor de codificación sin cable. Su ausencia no es un fallo.
      ncsDummy: ncsdummy
        ? archivo(ncsdummy.ruta, ncsdummy.sha256)
        : { presente: false, verificado: false },
    },
    sgbd: { prg: prgs, grupos },
    spDaten: {
      ecu: { ruta: ediabas.ecu, prg: contar(ediabas.ecu, /\.prg$/i) },
      ncsE46: { ruta: 'C:\\NCSEXPER\\DATEN\\E46', archivos: contar('C:\\NCSEXPER\\DATEN\\E46', /./) },
      sgdat: { ruta: 'C:\\NCSEXPER\\SGDAT', archivos: contar('C:\\NCSEXPER\\SGDAT', /./) },
      winkfp: { ruta: 'C:\\EC-APPS\\NFS\\DATA', archivos: contar('C:\\EC-APPS\\NFS\\DATA', /./) },
      version: null,
    },
  };
}

function leerTexto(f) {
  try {
    return fs.readFileSync(f, 'latin1');
  } catch {
    return null;
  }
}

async function ejecutar({ env = process.env, sonda = sondaWindows, motor, servicio } = {}) {
  const dep = dependencias();
  const win = await sonda();
  const problemas = [];
  const problema = (area, causa, solucion, gravedad = 'error') =>
    problemas.push({ area, gravedad, causa, solucion });

  const faltan = Object.entries(dep.programas).filter(([, v]) => !v.presente);
  if (faltan.length)
    problema(
      'Dependencias',
      'No están instalados: ' + faltan.map(([k, v]) => k + ' (' + v.ruta + ')').join(', ') + '.',
      'Instala BMW Standard Tools desde un soporte que tengas derecho a usar y vuelve a ejecutar el autodiagnóstico.',
    );
  const distintos = Object.entries(dep.programas).filter(([, v]) => v.presente && !v.verificado);
  if (distintos.length)
    problema(
      'Dependencias',
      'Versión distinta de la verificada: ' + distintos.map(([k]) => k).join(', ') + '.',
      'TITÁN bloquea binarios con huella distinta. Revisa su procedencia antes de registrar la nueva huella.',
    );
  const sinPrg = [...dep.sgbd.prg, ...dep.sgbd.grupos].filter((x) => !x.verificado);
  if (sinPrg.length)
    problema(
      'SGBD',
      sinPrg.length +
        ' descripciones PRG/GRP ausentes o distintas: ' +
        sinPrg.slice(0, 6).map((x) => x.nombre).join(', ') +
        (sinPrg.length > 6 ? '…' : '.'),
      'Completa C:\\EDIABAS\\ECU con SP-Daten E46 coherentes.',
    );
  if (!dep.spDaten.ncsE46.archivos)
    problema(
      'SP-Daten',
      'No hay datos de codificación E46 para NCS Expert.',
      'Instala los SP-Daten E46 completos en C:\\NCSEXPER\\DATEN\\E46.',
    );

  const ini = leerTexto(config.bmw.ediabas.ediabasIni);
  const obdIni = leerTexto(config.bmw.ediabas.obdIni);
  let ediabasConfigurado = false;
  if (ini === null)
    problema('EDIABAS', 'No existe EDIABAS.INI.', 'Instala EDIABAS; su ruta esperada es C:\\EDIABAS\\BIN.');
  else {
    const valor = (k) => new RegExp('^' + k + '\\s*=\\s*(.*?)\\s*$', 'im').exec(ini)?.[1];
    if (valor('Interface') !== config.obd.interfaz)
      problema('EDIABAS', 'Interface no es ' + config.obd.interfaz + '.', 'Cambia Interface en EDIABAS.INI.');
    else if (valor('EcuPath') !== config.bmw.ediabas.ecu)
      problema('EDIABAS', 'EcuPath no apunta a ' + config.bmw.ediabas.ecu + '.', 'Corrige EcuPath.');
    else if (valor('Simulation') === '1')
      problema('EDIABAS', 'EDIABAS está en modo simulación.', 'Pon Simulation = 0.');
    else ediabasConfigurado = true;
  }
  if (obdIni !== null && !obdValido(obdIni)) {
    ediabasConfigurado = false;
    problema(
      'Puerto',
      'OBD.INI no coincide con ' + config.obd.puerto + ' y hardware ' + config.obd.hardware + '.',
      'Ajusta OBD.INI o cambia el puerto de TITÁN.',
    );
  }
  const dllArq = arquitecturaPE(config.bmw.programas.apiNet32.ruta);
  if (dllArq && dllArq !== '32 bits')
    problema('Arquitectura', 'apiNET32.dll no es de 32 bits.', 'Reinstala EDIABAS.');
  const ps32 = fs.existsSync('C:\\Windows\\SysWOW64\\WindowsPowerShell\\v1.0\\powershell.exe');
  if (!ps32)
    problema('Arquitectura', 'Falta PowerShell de 32 bits.', 'El puente EDIABAS lo necesita.');

  const controlador = !!win && (win.controladores.length > 0 || win.almacen.length > 0);
  const serie = win?.dispositivos.filter((d) => d.clase === 'Ports') ?? [];
  const enPuerto = serie.find((d) => d.nombre?.includes('(' + config.obd.puerto + ')'));
  if (!win) problema('Windows', 'No se pudo consultar el estado de dispositivos.', 'Ejecuta TITÁN en Windows.', 'aviso');
  else {
    if (!controlador)
      problema('Controlador', 'No hay controlador FTDI instalado.', 'Instala el paquete FTDI WHQL incluido.');
    if (!serie.length)
      problema('Cable', 'No se detecta ningún cable FTDI K+DCAN.', 'Conecta el cable al portátil.', 'aviso');
    else if (!enPuerto)
      problema(
        'Puerto',
        'El cable no está en ' + config.obd.puerto + '.',
        'Asigna ' + config.obd.puerto + ' en el Administrador de dispositivos o cambia el puerto en TITÁN.',
      );
    else if (enPuerto.codigo !== 0)
      problema('Controlador', 'Windows informa del código ' + enPuerto.codigo + ' en el adaptador.', 'Reinstala el controlador FTDI.');
    if (enPuerto?.latencia > 1)
      problema('Puerto', 'Latencia FTDI de ' + enPuerto.latencia + ' ms.', 'Ponla en 1 ms en las propiedades avanzadas del puerto.', 'aviso');
    if (win.procesos.length)
      problema('EDIABAS', 'Programas BMW abiertos: ' + win.procesos.join(', ') + '.', 'Ciérralos: ocupan el puerto.');
  }

  let escritura = true;
  try {
    const f = path.join(rutas(env).datos, '.prueba-escritura');
    fs.writeFileSync(f, '');
    fs.unlinkSync(f);
  } catch {
    escritura = false;
    problema('Archivos', 'No se puede escribir en la carpeta de datos.', 'Revisa los permisos de la carpeta.');
  }

  const respuesta = motor?.ultimaRespuesta() ?? null;
  const reciente = !!respuesta && Date.now() - respuesta.fecha < 60000;
  const etapas = {
    controladorInstalado: controlador,
    cableDetectado: serie.length > 0,
    puertoDisponible: !!enPuerto && enPuerto.codigo === 0 && !win.procesos.length,
    ediabasOperativo: ediabasConfigurado && !!dep.programas.apiNet32.verificado,
    vehiculoConectado: reciente,
    centralitaIdentificada: reciente,
    comunicacionRealValidada: reciente,
  };
  return {
    fecha: new Date().toISOString(),
    puerto: config.obd.puerto,
    etapas,
    notaEtapas:
      'Detectar el cable no acredita comunicación. Las tres últimas etapas exigen una respuesta real de una centralita en el último minuto.',
    servicio: servicio ?? null,
    escrituraDatos: escritura,
    arquitectura: { node: process.arch, apiNet32: dllArq, powershell32: ps32 },
    ftdi: win ? { controladores: win.controladores, puertos: serie, puertosSerie: win.puertos } : null,
    problemas,
    correcto: !problemas.some((p) => p.gravedad === 'error'),
  };
}

module.exports = { ejecutar, dependencias, sondaWindows };
