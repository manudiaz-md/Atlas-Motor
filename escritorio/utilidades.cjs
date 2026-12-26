const bmw = require('./config.cjs').bmw.programas;
// NCS Dummy es opcional y funciona sin cable: se lanza igual que las demás, pero si no está declarado no se incluye.
const ids = ['ncs', 'winkfp', 'tool32', ...(bmw.ncsdummy ? ['ncsdummy'] : [])];
const pins = Object.fromEntries(ids.map((id) => [id, [bmw[id].ruta, bmw[id].sha256]]));
const fs = require('node:fs'),
  path = require('node:path');
const running = new Map();
function valid(id) {
  try {
    const [exe, sha] = pins[id];
    return (
      fs.realpathSync.native(exe).toLowerCase() === exe.toLowerCase() &&
      require('node:crypto')
        .createHash('sha256')
        .update(fs.readFileSync(exe))
        .digest('hex')
        .toUpperCase() === sha
    );
  } catch {
    return false;
  }
}
module.exports = async (id) => {
  if (id === 'estado') return Object.fromEntries(Object.keys(pins).map((k) => [k, valid(k)]));
  if (!Object.hasOwn(pins, id) || !valid(id)) throw Error('Archivo no verificado');
  if (running.has(id)) return { message: 'Ya abierta desde esta sesión.' };
  const [exe] = pins[id];
  return new Promise((resolve, reject) => {
    const child = require('node:child_process').spawn(exe, [], {
      cwd: path.dirname(exe),
      shell: false,
      detached: true,
      stdio: 'ignore',
    });
    running.set(id, child);
    child.once('error', (e) => {
      running.delete(id);
      reject(e);
    });
    child.once('exit', () => running.delete(id));
    child.once('spawn', () => {
      child.unref();
      resolve({ message: 'Inicio solicitado. Comprueba la ventana.' });
    });
  });
};
