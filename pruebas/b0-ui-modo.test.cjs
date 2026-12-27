'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const leer = (f) => fs.readFileSync(path.join(__dirname, '../app', f), 'utf8');
test('Taller inicial sin sondeo automático y selector accesible', () => {
  const ui = leer('rev6-ui.js'),
    page = leer('panel.html');
  assert.ok(page.indexOf('id="modo"') < page.indexOf('id="portada"'));
  assert.ok(!/void comprobarConexion\(\)|setInterval\(comprobarConexion/.test(ui));
});
test('Modo de sesión explícito, recarga, transiciones y agente restringido', () => {
  const crear = vm.runInNewContext(
    '(' + leer('modo-taller.js').match(/function crearModoSesion[^]*?\n}/)[0] + ')',
  );
  const s = { options: [{ value: 'fisico', disabled: false }] },
    store = new Map(),
    storage = { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) };
  let m = crear(s, storage);
  assert.equal(m.actual(), 'fisico');
  s.value = 'demo';
  m.elegir({ isTrusted: true });
  assert.equal(m.actual(), 'demo');
  m = crear(s, storage);
  assert.equal(m.actual(), 'demo');
  s.value = 'fisico';
  m.elegir({ isTrusted: false });
  assert.equal(m.actual(), 'demo');
  s.value = 'fisico';
  m.elegir({ isTrusted: true });
  assert.equal(m.actual(), 'fisico');
  assert.equal(crear(s, storage).actual(), 'fisico');
  s.options[0].disabled = true;
  assert.equal(crear(s, storage).actual(), 'demo');
});

test('Los controladores del panel y mapas se pueden cargar en el navegador', () => {
  for (const nombre of ['rev6-ui.js', 'mapas-ui.js', 'modo-taller.js']) new vm.Script(leer(nombre));
});
