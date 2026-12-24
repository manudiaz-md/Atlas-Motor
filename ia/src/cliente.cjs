'use strict';
// Localiza el servicio de TITÁN y lo arranca si hace falta. Sin interfaz gráfica.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { rutas, leerJson } = require('./base.cjs');
const { PUERTO } = require('./servicio.cjs');

async function vivo(puerto) {
  try {
    const r = await fetch('http://127.0.0.1:' + puerto + '/salud', { signal: AbortSignal.timeout(1500) });
    return (await r.json()).servicio === 'titan-ia';
  } catch {
    return false;
  }
}

async function asegurarServicio(env = process.env) {
  const dir = rutas(env).ia;
  const puertoActual = () => leerJson(path.join(dir, 'servicio.json'), null)?.puerto;
  let puerto = puertoActual() ?? Number(env.TITAN_IA_PUERTO ?? PUERTO);
  if (!(await vivo(puerto))) {
    spawn(process.execPath, [path.join(__dirname, 'servicio.cjs')], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env,
    }).unref();
    for (let i = 0; i < 60; i++) {
      await new Promise((ok) => setTimeout(ok, 250));
      puerto = puertoActual() ?? puerto;
      if (await vivo(puerto)) break;
      if (i === 59) throw Error('El servicio de TITÁN no arrancó.');
    }
  }
  const token = env.TITAN_TOKEN || fs.readFileSync(path.join(dir, 'token-local'), 'utf8').trim();
  return { base: 'http://127.0.0.1:' + puerto, token };
}

module.exports = { asegurarServicio, vivo };
