'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const leer = (f) => fs.readFileSync(path.join(__dirname, '../app', f), 'utf8');
test('B0 UI inicia el panel con simulación seleccionada y sin preseleccionar hardware', () => {
  assert.match(leer('panel.html'), /value="demo" selected>Simulación, sin coche/);
  assert.doesNotMatch(leer('iniciar.cjs'), /__MODO_FISICO__.*'selected'/);
});
test('B0 UI recargar, restaurar o cambiar el selector sin interacción nunca habilita coche real', () => {
  const src = leer('rev6-ui.js').match(/function crearModoSesion[^]*?\n}/)?.[0];
  assert.ok(src);
  const crear = vm.runInNewContext('(' + src + ')');
  const s = { value: 'fisico', options: [{ value: 'fisico', disabled: false }] };
  let m = crear(s);
  assert.equal(s.value, 'demo');
  assert.equal(m.actual(), 'demo');
  s.value = 'fisico';
  m.elegir({ isTrusted: false });
  assert.equal(m.actual(), 'demo');
  s.value = 'fisico';
  m.elegir({ isTrusted: true });
  assert.equal(m.actual(), 'fisico');
  m = crear(s);
  assert.equal(m.actual(), 'demo');
  assert.equal(s.value, 'demo');
  s.value = 'fisico';
  assert.equal(m.actual(), 'demo');
  s.options[0].disabled = true;
  m.elegir({ isTrusted: true });
  assert.equal(m.actual(), 'demo');
  s.options[0].disabled = false;
  s.value = 'fisico';
  m.elegir({ isTrusted: true });
  m.desconectar();
  assert.equal(m.actual(), 'demo');
  assert.equal(s.value, 'demo');
});
