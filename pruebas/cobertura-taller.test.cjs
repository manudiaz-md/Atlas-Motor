'use strict';
const test = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path');
const ui = fs.readFileSync(path.join(__dirname, '../app/rev6-ui.js'), 'utf8');
test('Cobertura distingue ausencia declarada, omisión, falta de respuesta y detección', () => {
  const estado = vm.runInNewContext('(' + ui.match(/function estadoCobertura[^]*?\n}/)[0] + ')');
  a.equal(estado('', null), 'No comprobado');
  a.equal(estado('presente', null), 'Equipado · No comprobado');
  a.equal(estado('presente', 'sin respuesta'), 'Equipado · Sin respuesta');
  a.equal(estado('ausente', null), 'No instalado según declaración');
  a.equal(estado('ausente', 'detectado'), 'Detectado por respuesta');
});
