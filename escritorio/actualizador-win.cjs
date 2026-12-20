'use strict';
const fs = require('node:fs/promises');
const sync = require('node:fs');
const path = require('node:path');
const { crearCopias } = require('./actualizador-copia.cjs');
const { randomBytes } = require('node:crypto');

const idValido = (x) => typeof x === 'string' && x.length === 32 && /^[a-f0-9]{32}$/.test(x);
const versionValida = (x) =>
  typeof x === 'string' &&
  /^(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})$/.test(x) &&
  !/[\r\n]/.test(x);
const nonce = () => randomBytes(16).toString('hex');
const seguroIncierto = () => ({ busy: true, speed: null, stationary: false });
const noDisponible = () => {
  throw Error('La instalación automática y la vuelta atrás aún no están habilitadas en Windows.');
};
const capArchivos = Object.freeze({
  'version.json': 1024,
  'manifiesto.json': 16384,
  'manifiesto.ed25519': 64,
  'instalador.exe': 384 * 1024 ** 2,
});
const equiv = (a, b) => a.toLowerCase() === b.toLowerCase();
function carpetaReal(dir) {
  const status = sync.lstatSync(dir);
  if (
    !status.isDirectory() ||
    status.isSymbolicLink() ||
    !equiv(sync.realpathSync.native(dir), path.resolve(dir))
  )
    throw Error('Carpeta local no verificable.');
  return dir;
}
async function abrirDir(dir) {
  try {
    await fs.mkdir(dir);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  return carpetaReal(dir);
}
async function contenido(file, limite) {
  const s = await fs.lstat(file);
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    s.size < 1 ||
    s.size > limite ||
    !equiv(await fs.realpath(file), file)
  )
    throw Error('Archivo local no verificable.');
  const fh = await fs.open(file, 'r');
  try {
    const st = await fh.stat();
    if (st.size !== s.size || st.ino !== s.ino || st.dev !== s.dev)
      throw Error('El archivo local cambió.');
    const bytes = Buffer.alloc(st.size),
      { bytesRead } = await fh.read(bytes, 0, st.size, 0);
    if (bytesRead !== st.size || (await fh.stat()).size !== st.size)
      throw Error('El archivo local cambió.');
    return bytes;
  } finally {
    await fh.close();
  }
}
function crearPlataformaWindows({
  root,
  leerSeguridad,
  localAppData = process.env.LOCALAPPDATA,
} = {}) {
  if (
    process.platform !== 'win32' ||
    typeof localAppData !== 'string' ||
    !path.isAbsolute(localAppData) ||
    typeof root !== 'string'
  )
    return null;
  const app = path.resolve(localAppData, 'Programs', 'TITAN');
  if (!equiv(path.resolve(root), app)) return null;
  try {
    carpetaReal(localAppData);
    carpetaReal(app);
  } catch {
    return null;
  }
  const estado = path.resolve(localAppData, 'TITAN', 'Actualizaciones');
  const copias = crearCopias({ root: app, data: estado });
  const dirEstado = async () => {
    await abrirDir(path.dirname(estado));
    return abrirDir(estado);
  };
  const dirEtapas = async () => abrirDir(path.join(await dirEstado(), 'Preparadas'));
  const fileState = async (nombre) => path.join(await dirEstado(), nombre);
  async function leer(nombre) {
    const file = await fileState(nombre);
    try {
      return JSON.parse((await contenido(file, 16384)).toString('utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }
  async function guardar(nombre, value) {
    const file = await fileState(nombre);
    if (value === null) {
      try {
        const s = await fs.lstat(file);
        if (!s.isFile() || s.isSymbolicLink()) throw Error('Estado no verificable.');
        await fs.unlink(file);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      return;
    }
    const bytes = Buffer.from(JSON.stringify(value) + '\n');
    if (bytes.length > 16384) throw Error('Estado local demasiado grande.');
    const temp = await fileState(nonce() + '.tmp');
    try {
      await fs.writeFile(temp, bytes, { flag: 'wx' });
      try {
        const s = await fs.lstat(file);
        if (!s.isFile() || s.isSymbolicLink()) throw Error('Estado no verificable.');
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      await fs.rename(temp, file);
    } finally {
      await fs.unlink(temp).catch(() => {});
    }
  }
  async function stage({ version, manifestBytes, signatureBytes, installerBytes }) {
    if (
      !versionValida(version) ||
      !Buffer.isBuffer(manifestBytes) ||
      !Buffer.isBuffer(signatureBytes) ||
      signatureBytes.length !== 64 ||
      !Buffer.isBuffer(installerBytes)
    )
      throw Error('Descarga local no válida.');
    const id = nonce();
    const base = await dirEtapas(),
      dir = path.join(base, id);
    await fs.mkdir(dir);
    carpetaReal(dir);
    const bytes = {
      'version.json': Buffer.from(JSON.stringify({ version })),
      'manifiesto.json': manifestBytes,
      'manifiesto.ed25519': signatureBytes,
      'instalador.exe': installerBytes,
    };
    const creados = [];
    try {
      for (const [name, data] of Object.entries(bytes)) {
        if (!data.length || data.length > capArchivos[name])
          throw Error('Tamaño de descarga no permitido.');
        const fn = path.join(dir, name);
        const fh = await fs.open(fn, 'wx');
        creados.push(fn);
        try {
          await fh.writeFile(data);
          await fh.sync();
        } finally {
          await fh.close();
        }
      }
      return id;
    } catch (e) {
      for (const fn of creados) await fs.unlink(fn).catch(() => {});
      await fs.rmdir(dir).catch(() => {});
      throw e;
    }
  }
  async function readStage(id) {
    if (!idValido(id)) throw Error('Referencia de descarga no válida.');
    const dir = carpetaReal(path.join(await dirEtapas(), id));
    const read = (name) => contenido(path.join(dir, name), capArchivos[name]);
    const { version } = JSON.parse((await read('version.json')).toString('utf8'));
    if (!versionValida(version)) throw Error('Versión local no válida.');
    const [manifestBytes, signatureBytes, installerBytes] = await Promise.all(
      ['manifiesto.json', 'manifiesto.ed25519', 'instalador.exe'].map(read),
    );
    return { version, manifestBytes, signatureBytes, installerBytes };
  }
  async function withLock(fn) {
    const file = await fileState('actualizador.lock');
    let fh;
    try {
      fh = await fs.open(file, 'wx');
    } catch (e) {
      if (e.code === 'EEXIST')
        throw Object.assign(Error('Otra actualización local está en curso.'), {
          code: 'pendiente',
        });
      throw e;
    }
    try {
      return await fn();
    } finally {
      await fh.close();
      await fs.unlink(file);
    }
  }
  return Object.freeze({
    capacidadInstalar: false,
    stage,
    readStage,
    withLock,
    readPending: () => leer('pendiente.json'),
    savePending: (x) => guardar('pendiente.json', x),
    readPrevious: () => leer('anterior.json'),
    savePrevious: (x) => guardar('anterior.json', x),
    report: (x) => guardar('resultado.json', x),
    leerResultado: () => leer('resultado.json'),
    async leerSeguridad() {
      // Sin comprobación independiente del proceso externo no se autoriza instalar.
      if (typeof leerSeguridad !== 'function') return seguroIncierto();
      try {
        return await leerSeguridad();
      } catch {
        return seguroIncierto();
      }
    },
    launchRecovery: noDisponible,
    waitForExit: noDisponible,
    backup: copias.backup,
    install: noDisponible,
    restore: copias.restore,
    launchAndCheck: noDisponible,
  });
}
module.exports = { crearPlataformaWindows };
