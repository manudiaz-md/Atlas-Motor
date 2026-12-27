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
test('El español de taller mantiene intacta la referencia original y señala la incertidumbre', () => {
  const { faultDescription } = require('../app/averias-taller.js');
  const f = Object.freeze({ texto: 'Regensensor', tipo: 'kein Signal', codigo: '37' });
  a.match(faultDescription(f), /Sensor de lluvia: sin señal/);
  a.match(
    faultDescription({ texto: 'Beispiel unbekannt' }),
    /Sin traducción verificada.*Beispiel unbekannt/,
  );
  a.equal(f.texto, 'Regensensor');
});
