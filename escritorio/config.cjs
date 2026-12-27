'use strict';

const config = structuredClone(require('./config.json'));
const hue = /^[0-9A-F]{64}$/;
const win = /^[A-Za-z]:\\(?:[^<>:"/\\|?*\x00-\x1f]+\\)*[^<>:"/\\|?*\x00-\x1f]+$/u;
const sgbd = /^[A-Z0-9_]{1,48}$/;
const grupo = /^[A-Za-z0-9_]{1,48}\.grp$/i;
const port = /^COM[1-9]\d{0,2}$/;
const mode = /^[A-Z0-9]+(?::[A-Z0-9]+)?$/;
const exact = (re, value) => typeof value === 'string' && re.exec(value)?.[0] === value;
const volts = (value) => Number.isFinite(value) && value >= 0 && value <= 30;

// Estos tres se codifican con el mismo fichero con el que se diagnostican.
for (const name of ['ZKE5', 'ZKE5_S12', 'KOMBI46R'])
  config.sgbd.codificacion[name] = config.sgbd.variantes[name];

// Puerto elegido por el propietario. Solo cambia el puerto: huellas y rutas siguen fijas.
try {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = process.env.TITAN_IA_DIR || path.join(process.env.LOCALAPPDATA || '', 'TITAN', 'ia');
  const elegido = JSON.parse(fs.readFileSync(path.join(dir, 'puerto.json'), 'utf8')).puerto;
  if (/^COM[1-9]\d{0,2}(?![\s\S])/.test(elegido)) config.obd.puerto = elegido;
} catch {}

function reject() {
  throw Error('Configuración local de TITÁN incompleta o inválida.');
}

if (
  config.version !== 1 ||
  !exact(hue, config.node?.sha256) ||
  !exact(hue, config.node?.licenciaSha256) ||
  !exact(hue, config.node?.zipSha256) ||
  !exact(/^\d+\.\d+\.\d+$/, config.node?.version) ||
  !exact(/^[a-z0-9-]+$/, config.node?.paquete)
)
  reject();

for (const name of ['inpa', 'ncs', 'winkfp', 'tool32', 'apiNet32']) {
  const b = config.bmw?.programas?.[name];
  if (!exact(win, b?.ruta) || !exact(hue, b?.sha256)) reject();
}

// NCS Dummy es opcional: si se declara, se valida como las demás; su ausencia no invalida la configuración.
const ncsdummy = config.bmw?.programas?.ncsdummy;
if (ncsdummy && (!exact(win, ncsdummy.ruta) || !exact(hue, ncsdummy.sha256))) reject();

for (const name of ['bin', 'ecu', 'ediabasIni', 'obdIni']) {
  if (!exact(win, config.bmw?.ediabas?.[name])) reject();
}

if (
  !exact(port, config.obd?.puerto) ||
  !exact(mode, config.obd?.interfaz) ||
  !exact(mode, config.obd?.hardware) ||
  !volts(config.tensiones?.lectura) ||
  !volts(config.tensiones?.programacion) ||
  config.tensiones.programacion < config.tensiones.lectura
)
  reject();

for (const [name, digest] of [
  ...Object.entries(config.sgbd?.variantes ?? {}),
  ...Object.entries(config.sgbd?.codificacion ?? {}),
]) {
  if (!exact(sgbd, name) || !exact(hue, digest)) reject();
}
for (const [name, digest] of Object.entries(config.sgbd?.grupos ?? {})) {
  if (!exact(grupo, name) || !exact(hue, digest)) reject();
}
for (const name of Object.values(config.sgbd?.fijos ?? {})) {
  if (!exact(sgbd, name) || !Object.hasOwn(config.sgbd.variantes, name)) reject();
}
if (!config.sgbd?.fijos?.motor) reject();

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

config.entornoEdiabas = {
  TITAN_ECU_ROOT: config.bmw.ediabas.ecu,
  TITAN_API_DLL: config.bmw.programas.apiNet32.ruta,
  TITAN_API_HASH: config.bmw.programas.apiNet32.sha256,
  TITAN_EDIABAS_INI: config.bmw.ediabas.ediabasIni,
  TITAN_OBD_PORT: config.obd.puerto,
  TITAN_EDIABAS_IF: config.obd.interfaz,
};

module.exports = freeze(config);
