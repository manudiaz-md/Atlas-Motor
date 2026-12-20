'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const iniciar = require('../app/iniciar.cjs');

async function prueba(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-informes-http-'));
  const server = iniciar({
    root,
    ventanaNativa: true,
    runCatalog: () => assert.fail('No tocar hardware.'),
    readState: async () => [{ k: null, ftdi: [{ puerto: 'COM3', codigo: 0 }] }, false],
    ...opts,
  });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (
      path.dirname(root) === os.tmpdir() &&
      path.basename(root).startsWith('titan-informes-http-') &&
      fs.realpathSync(root) === root
    )
      fs.rmSync(root, { recursive: true, force: true });
  });
  if (!server.listening) await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const home = await (await fetch(url)).text();
  const key = JSON.parse(home.match(/id="rev6-session">([^<]+)/)[1]);
  const post = (route, body, session = key) =>
    fetch(url + route, {
      method: 'POST',
      headers: {
        Origin: url,
        'X-Session': session,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { root, url, post, home };
}
test('primer arranque local sirve guía y PDF offline, no anuncia IA sin conexión comprobada', async (t) => {
  const { url, post, home } = await prueba(t);
  const arranque = await (await post('/primeros-pasos/estado')).json();
  assert.equal(arranque.iaConectada, false);
  assert.equal(arranque.receta, null);
  assert.match(home, /Guía sin conexión/);
  const guida = await fetch(url + arranque.guia);
  assert.equal(guida.status, 200);
  const text = await guida.text();
  assert.doesNotMatch(text, /(?:src|href)=["']https?:\/\//i);
  const pdf = await fetch(url + '/Primeros%20pasos.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
});
test('el asistente y el informe de conexión muestran COM alternativo sin inventar contacto o tensión', async (t) => {
  const { post } = await prueba(t);
  const r = await (await post('/estado')).json();
  assert.equal(r.asistente.puertoDetectado, 'COM3');
  assert.match(r.asistente.pasos.find((p) => p.id === 'cable').detalle, /COM3/);
  assert.equal(r.asistente.pasos.find((p) => p.id === 'contacto').estado, 'pendiente');
  assert.equal(r.tension, undefined);
  const result = await (await post('/informes/conexion')).json();
  const html = await (await post('/informes/archivo', { archivo: result.html })).text();
  assert.match(html, /Informe de conexión/);
  assert.match(html, /COM3/);
});
test('informe de vehículo en HTML y PDF protege sesión y no expone bastidor ni archivos arbitrarios', async (t) => {
  const { root, post } = await prueba(t);
  assert.equal((await post('/informes/vehiculo', { modo: 'fisico' })).status, 403);
  assert.equal(
    (await post('/informes/vehiculo', { modo: 'fisico', confirmado: true, tension: 12.1 })).status,
    422,
  );
  assert.equal(
    (await post('/informes/vehiculo', { modo: 'demo', accion: 'borrar-averias' })).status,
    400,
  );
  assert.equal((await post('/informes/vehiculo', { modo: 'demo' }, '0'.repeat(64))).status, 403);
  const r = await post('/informes/vehiculo', { modo: 'demo' });
  assert.equal(r.status, 200);
  const ref = await r.json();
  assert.match(ref.html, /Informe del vehículo\.html$/);
  const html = await (await post('/informes/archivo', { archivo: ref.html })).text();
  assert.match(html, /Datos simulados/);
  assert.match(html, /Número de pieza: [0-9]/);
  assert.match(html, /Original \(alemán\): Lambdasonde/);
  assert.match(html, /Inmovilizador/);
  assert.doesNotMatch(html, /\b[A-HJ-NPR-Z0-9]{17}\b/i);
  const pdf = await post('/informes/archivo', { archivo: ref.pdf });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
  assert.equal((await post('/informes/archivo', { archivo: '../package.json' })).status, 404);
  assert.equal(
    (await post('/informes/archivo', { archivo: ref.html }, 'f'.repeat(64))).status,
    403,
  );
  assert.deepEqual(fs.readdirSync(path.join(root, 'informes')).sort(), [ref.html, ref.pdf].sort());
});
test('ningún segundo trabajo comienza mientras el informe ocupa el vehículo', async (t) => {
  let release, signal;
  const started = new Promise((resolve) => {
    signal = resolve;
  });
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const { post } = await prueba(t, {
    workshop: {
      action: async ({ accion }) => {
        calls++;
        if (calls === 1) {
          signal();
          await wait;
        }
        if (accion === 'identificar')
          return { modo: 'demo', identidad: [{ clave: 'ID_SW_NR', valor: '1000' }] };
        return accion === 'leer-averias' ? { averias: [] } : { lectura: [] };
      },
    },
  });
  const p = post('/informes/vehiculo', { modo: 'demo' });
  await started;
  try {
    const overlap = await post('/taller/accion', {
      modo: 'demo',
      modulo: 'motor',
      accion: 'identificar',
      destino: 'coche',
    });
    assert.equal(overlap.status, 409);
    assert.equal(calls, 1);
  } finally {
    release();
  }
  assert.equal((await p).status, 200);
});
