'use strict';
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);

// Espera larga: Windows puede estar preguntando por el permiso de administrador.
module.exports = async function prepararCable() {
  try {
    const { stdout } = await run(
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(__dirname, 'preparar-cable.ps1'),
      ],
      { windowsHide: true, timeout: 120000 },
    );
    return { mensaje: stdout.trim() };
  } catch (e) {
    return { mensaje: String(e.stdout || '').trim() || 'No se pudo preparar el cable.' };
  }
};
