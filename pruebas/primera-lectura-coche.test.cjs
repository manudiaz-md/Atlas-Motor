'use strict';

// Fallos vistos en el 330Ci el 24 dic 2026: la consulta periódica rechazaba los botones
// y la tensión de la DME llegaba en un formato que TITÁN no interpretaba.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const start = require('../app/iniciar.cjs');
const { modules } = require('../escritorio/catalogo-rev6.cjs');
const { fichaTensionDme, leerRespuestaDme } = require('../escritorio/voltaje.cjs');

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ubatt = (campos) => ({
  unit: 'MS430DS0',
  job: 'STATUS_UBATT',
  exit: 0,
  error: 0,
  complete: true,
  lastSet: 1,
  statuses: [{ set: 1, valor: 'OKAY' }],
  rows: [
    { set: 0, campos: {} },
    { set: 1, campos: { JOB_STATUS: 'OKAY', ...campos } },
  ],
});

async function abrir(t, { respuesta = null, demora = 120 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-lectura-'));
  const recibidas = [];
  const server = start({
    root,
    store: {},
    readState: async () => {
      await espera(demora);
      return [{ k: 0, idK: 'cable' }, true];
    },
    runCatalog: async () => respuesta,
    workshop: {
      async action(datos) {
        recibidas.push(datos.tension);
        return { modo: 'fisico', identidad: { pieza: '1234567' } };
      },
    },
  });
  if (!server.listening) await once(server, 'listening');
  t.after(async () => {
    const fin = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await fin;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const url = 'http://127.0.0.1:' + server.address().port;
  const key = (await (await fetch(url)).text()).match(/id="rev6-session">"([a-f0-9]{64})"/)[1];
  const post = async (ruta, datos) => {
    const r = await fetch(url + ruta, {
      method: 'POST',
      headers: {
        Origin: url,
        'X-Session': key,
        ...(datos ? { 'Content-Type': 'application/json' } : {}),
      },
      body: datos ? JSON.stringify(datos) : '',
    });
    return [r.status, await r.json()];
  };
  return { post, recibidas };
}
const identificar = {
  modo: 'fisico',
  modulo: 'motor',
  accion: 'identificar',
  confirmado: true,
  destino: 'coche',
};

test('guardar la tensión y leer esperan a la consulta periódica en vez de fallar', async (t) => {
  const { post, recibidas } = await abrir(t);
  for (const [ruta, datos] of [
    ['/tension/manual', { valor: 12.6, destino: 'coche' }],
    ['/dme/ident', identificar],
  ]) {
    const consulta = post('/estado');
    await espera(40);
    const [estado, cuerpo] = await post(ruta, datos);
    assert.equal(estado, 200, JSON.stringify(cuerpo));
    await consulta;
  }
  assert.deepEqual(recibidas, [12.6]);
});

test('guardar la tensión también espera a Comprobar conexión', async (t) => {
  const { post } = await abrir(t);
  const medida = post('/tension/medir', { destino: 'coche' });
  await espera(40);
  assert.equal((await post('/tension/manual', { valor: 13 }))[0], 200);
  assert.equal((await medida)[0], 200);
});

test('la consulta periódica no borra el estado del cable durante una lectura', async (t) => {
  const { post } = await abrir(t);
  await post('/tension/manual', { valor: 12.6 });
  const lectura = post('/dme/ident', identificar);
  await espera(40);
  const [estado, datos] = await post('/estado');
  assert.equal(estado, 200);
  assert.equal(datos.k, true);
  assert.deepEqual(datos.tension, { valor: 12.6, origen: 'manual' });
  assert.equal((await lectura)[0], 200);
});

test('dos lecturas a la vez siguen rechazándose', async (t) => {
  const { post } = await abrir(t);
  await post('/tension/manual', { valor: 12.6 });
  const estados = await Promise.all([
    post('/dme/ident', identificar),
    post('/dme/ident', identificar),
  ]);
  assert.deepEqual(estados.map(([codigo]) => codigo).sort(), [200, 409]);
});

test('admite el formato exponencial de EDIABAS y un alias vacío', () => {
  const ficha = fichaTensionDme(modules);
  for (const campos of [
    { STAT_UBATT_WERT: '1.262400E+01', STAT_UBATT_EINH: 'V' },
    { STAT_UBATT_WERT: '1.262400e+001', STATUS_UBATT_WERT: '', STAT_UBATT_EINH: 'Volt' },
    { STAT_UBATT_WERT: '1.2624E+04', STAT_UBATT_EINH: 'mV' },
  ])
    assert.deepEqual(leerRespuestaDme(ubatt(campos), ficha).tension, {
      valor: 12.624,
      origen: 'dme',
    });
  for (const valor of ['1.2624E+02', '1.26E', 'E+01', ''])
    assert.equal(
      leerRespuestaDme(ubatt({ STAT_UBATT_WERT: valor, STAT_UBATT_EINH: 'V' }), ficha).tension,
      null,
    );
});
