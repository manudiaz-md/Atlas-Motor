'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const { once } = require('node:events');
const { crearSesion } = require('../paginas/codificacion-sesion.js');
const cat = require('../paginas/codificacion-catalogo.js');
test('simulación: un módulo leído, solo diferencias, PIN, relectura y vuelta atrás', () => {
  const s = crearSesion(cat),
    id = 'gm5',
    f = cat.modulos[id].funciones[0];
  assert.equal(s.orden.caja, 'manual');
  assert.ok(!s.orden.opciones.includes('S205A'));
  assert.throws(() => s.previa(id, s.fabrica(id)), /Lee primero/);
  const initial = s.leer(id),
    actual = { ...initial.actual, [f.clave]: f.opciones[1].id };
  const p = s.previa(id, actual);
  assert.equal(p.cambios.length, 1);
  assert.throws(() => s.aplicar(p, '123456'), /PIN incorrecto/);
  s.configurarPin('123456');
  assert.throws(() => s.aplicar(p, '000000'), /PIN incorrecto/);
  assert.equal(s.aplicar(p, '123456').verificada, true);
  assert.throws(() => s.aplicar(p, '123456'), /vista previa/);
  assert.equal(s.aplicar(s.deshacer(id), '123456').verificada, true);
  assert.deepEqual(s.leer(id).actual, initial.actual);
});
test('perfiles no ejecutan cambios, excluyen módulos ausentes y requieren huella idéntica', () => {
  const s = crearSesion(cat);
  const a = s.fabrica('gm5'),
    b = s.fabrica('lsz');
  const global = s.exportar(null, { gm5: a, lsz: b });
  assert.deepEqual(s.importar(global), { gm5: a, lsz: b });
  assert.deepEqual(Object.keys(s.exportar('lsz', { gm5: a, lsz: b }).modulos), ['lsz']);
  assert.throws(() => s.importar({ ...global, huella: 'otro' }), /Perfil no admitido/);
  assert.throws(
    () => s.importar({ ...global, modulos: { ...global.modulos, ews: {} } }),
    /sin respuesta/,
  );
  assert.throws(() => s.previa('gm5', a), /Lee primero/);
});
test('entrada del panel enlaza la página local sin conexión y sirve su código', async (t) => {
  const s = require('../app/iniciar.cjs')({
    ventanaNativa: true,
    runCatalog: () => assert.fail('hardware'),
    readState: () => assert.fail('hardware'),
  });
  t.after(() => s.close());
  if (!s.listening) await once(s, 'listening');
  const url = 'http://127.0.0.1:' + s.address().port;
  const home = await (await fetch(url)).text();
  assert.match(home, /codificacion-funciones\.html/);
  const html = await (await fetch(url + '/paginas/codificacion-funciones.html')).text();
  assert.match(html, /connect-src 'none'/);
  for (const name of ['catalogo', 'sesion', 'funciones']) {
    const r = await fetch(url + '/paginas/codificacion-' + name + '.js');
    assert.equal(r.status, 200);
  }
  assert.doesNotMatch(
    fs.readFileSync(require.resolve('../paginas/codificacion-funciones.js'), 'utf8'),
    /\b(?:fetch|WebSocket|XMLHttpRequest)\b|\/taller\//,
  );
});
