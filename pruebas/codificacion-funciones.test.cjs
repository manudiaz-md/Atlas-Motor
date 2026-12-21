'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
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
test('deshacer conserva la primera lectura incluso tras varios cambios y repetición', () => {
  const s = crearSesion(cat);
  const id = 'gm5';
  const original = s.leer(id).actual;
  const funciones = cat.modulos[id].funciones.filter((f) => f.editable).slice(0, 2);
  assert.equal(funciones.length, 2);
  s.configurarPin('123456');
  for (const f of funciones) {
    const otro = f.opciones.find((o) => o.id !== original[f.clave]).id;
    const cambios = { ...s.leer(id).actual, [f.clave]: otro };
    assert.equal(s.aplicar(s.previa(id, cambios), '123456').verificada, true);
    assert.deepEqual(s.leer(id).respaldo, original);
  }
  assert.equal(s.deshacer(id).cambios.length, 2);
  assert.equal(s.aplicar(s.deshacer(id), '123456').verificada, true);
  assert.deepEqual(s.deshacer(id).cambios, []);
  assert.throws(() => s.aplicar(s.deshacer(id), '123456'), /no hay cambios/);
  assert.deepEqual(s.leer(id).actual, original);
});
test('el quinto PIN erróneo bloquea todos los módulos de la sesión ficticia', () => {
  const s = crearSesion(cat);
  s.configurarPin('123456');
  const planes = ['gm5', 'lsz'].map((id) => {
    const { actual } = s.leer(id);
    const f = cat.modulos[id].funciones.find((x) => x.editable);
    const otro = f.opciones.find((o) => o.id !== actual[f.clave]).id;
    return s.previa(id, { ...actual, [f.clave]: otro });
  });
  for (let i = 0; i < 4; i++) {
    assert.throws(() => s.aplicar(planes[i % 2], '000000'), /PIN incorrecto/);
    assert.equal(s.pinBloqueado(), false);
  }
  assert.throws(() => s.aplicar(planes[0], '000000'), /PIN bloqueado/);
  assert.equal(s.pinBloqueado(), true);
  for (const p of planes) {
    assert.throws(() => s.aplicar(p, '123456'), /PIN bloqueado/);
    assert.equal(s.leer(p.id).version, 0);
  }
  assert.equal(crearSesion(cat).pinBloqueado(), false);
});
test('Volver a TITÁN solo aparece en los dos orígenes HTTP locales', () => {
  const script = fs.readFileSync(require.resolve('../paginas/codificacion-funciones.js'), 'utf8');
  for (const [url, visible] of [
    ['http://localhost:5510/paginas/codificacion-funciones.html', true],
    ['http://127.0.0.1:5510/paginas/codificacion-funciones.html', true],
    ['file:///C:/TITAN/paginas/codificacion-funciones.html', false],
    ['http://localhost.example.com/codificacion-funciones.html', false],
  ]) {
    const nodos = new Map();
    const nodo = () => ({ value: '', options: [], append() {}, addEventListener() {} });
    vm.runInNewContext(script, {
      TitanCatalogoCodificacion: cat,
      TitanPreferencias: { crearSesion },
      document: {
        createElement: nodo,
        getElementById(id) {
          if (!nodos.has(id)) nodos.set(id, nodo());
          return nodos.get(id);
        },
      },
      location: new URL(url),
    });
    assert.equal(nodos.get('volver').hidden, !visible, url);
  }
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
  assert.match(home, /registro-conduccion\.html/);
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
