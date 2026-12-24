'use strict';
// Rutas, huellas y registro de operaciones compartidos por el servicio de IA.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const raizApp = path.resolve(__dirname, '..', '..');
const sha256 = (x) => createHash('sha256').update(x).digest('hex');

function rutas(env = process.env) {
  const datos = path.resolve(env.TITAN_DATOS || raizApp);
  const ia = path.resolve(
    env.TITAN_IA_DIR || path.join(env.LOCALAPPDATA || os.homedir(), 'TITAN', 'ia'),
  );
  return { raizApp, datos, ia };
}

function asegurar(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function leerJson(file, porDefecto) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return porDefecto;
    throw Error('El archivo ' + path.basename(file) + ' está dañado. Revísalo antes de seguir.');
  }
}

function escribirJson(file, valor) {
  asegurar(path.dirname(file));
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(valor, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function crearRegistro(dirIa, clock = Date.now) {
  const file = path.join(asegurar(dirIa), 'operaciones.jsonl');
  return {
    anotar(evento) {
      fs.appendFileSync(
        file,
        JSON.stringify({ fecha: new Date(clock()).toISOString(), ...evento }) + '\n',
      );
    },
    ultimos(n = 100) {
      try {
        return fs
          .readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .slice(-n)
          .map((l) => JSON.parse(l));
      } catch (e) {
        if (e.code === 'ENOENT') return [];
        throw e;
      }
    },
  };
}

class ErrorTitan extends Error {
  constructor(mensaje, codigo = 'error', estado = 422) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
  }
}
const fallar = (mensaje, codigo, estado) => {
  throw new ErrorTitan(mensaje, codigo, estado);
};
const noDisponible = (mensaje) => fallar(mensaje, 'no_disponible', 501);

module.exports = {
  rutas,
  raizApp,
  sha256,
  asegurar,
  leerJson,
  escribirJson,
  crearRegistro,
  ErrorTitan,
  fallar,
  noDisponible,
};
