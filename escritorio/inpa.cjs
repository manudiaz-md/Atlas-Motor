const fs = require('node:fs'),
  cp = require('node:child_process'),
  crypto = require('node:crypto');
const { ruta: exe, sha256: hash } = require('./config.cjs').bmw.programas.inpa;
const cwd = require('node:path').win32.dirname(exe);
let next = 0;
function check() {
  const fail = (message) => ({ path: exe, ready: false, message });
  if (process.platform !== 'win32') return fail('Se necesita Windows.');
  try {
    if (
      fs.realpathSync.native(exe).toLowerCase() !== exe.toLowerCase() ||
      crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex').toUpperCase() !== hash
    )
      return fail('La ruta o el archivo difieren del INPA verificado. Inicio bloqueado.');
    return { path: exe, ready: true, message: 'INPA 5.0.6 disponible' };
  } catch (e) {
    return fail(
      e.code === 'ENOENT'
        ? 'No se encontró INPALOAD.exe en la ruta indicada.'
        : 'Windows no permite leer INPALOAD.exe.',
    );
  }
}
async function action(open) {
  const state = check();
  if (!open || !state.ready) return state;
  if (Date.now() < next) return { ...state, message: 'Espera tres segundos antes de repetir.' };
  next = Date.now() + 3000;
  await new Promise((resolve, reject) => {
    const child = cp.spawn(exe, [], { cwd, shell: false, stdio: 'ignore', detached: true });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
  return { ...state, message: 'Inicio solicitado. Comprueba la ventana de INPA.' };
}
module.exports = action;
