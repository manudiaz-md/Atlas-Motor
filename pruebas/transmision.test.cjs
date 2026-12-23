'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const t = require('../paginas/transmision.js'),
  b = require('../paginas/banco-analisis.js'),
  d = require('../paginas/virtual-dyno.js');
const config = {
  caja: '4,21 2,49 1,66 1,24 1',
  ancho: 225,
  perfil: 45,
  llanta: 17,
  medida: '2',
  rpm: 4000,
  par: 250,
  ef: 100,
  grupos: [2.93, 3.38, 3.62, '4,20'].map((relacion, i) => ({
    nombre: 'G' + i,
    relacion,
    tipo: t.tipos[i],
  })),
};
const m = t.calcular(config);
test('el desarrollo usa la rodadura efectiva y la caída de RPM solo depende de la caja', () => {
  const quinta = m.filas[4].datos[3];
  assert.equal(quinta.nm, 1050);
  assert.ok(Math.abs(quinta.kmh - 480 / 4.2) < 1e-8);
  assert.equal(m.filas[4].siguiente, null);
  assert.equal(m.filas[3].siguiente, 4000 / 1.24);
  assert.ok(Math.abs(t.calcular({ ...config, medida: '' }).metros - Math.PI * 0.6343) < 1e-8);
  assert.throws(() => t.calcular({ ...config, caja: '4 1 2' }));
  assert.throws(() => t.calcular({ ...config, grupos: [{ ...config.grupos[0], relacion: 0 }] }));
});
const csv = [
  'Tiempo;Régimen del motor;Velocidad;Marcha',
  's;rpm;km/h;marcha',
  ...Array.from({ length: 11 }, (_, i) => [i, 2800, 80, 5].join(';')),
].join('\n');
test('un CSV estable identifica el 4,20 como candidato sin inferir el bloqueo', () => {
  const rows = b.lecturasTransmision(csv);
  assert.deepEqual(t.estimar(rows, m, 5, true).compatibles, ['G3']);
  assert.equal(t.estimar(rows, m, 5, true).confirmado, false);
  assert.throws(() => t.estimar(rows, m, 4, true));
  assert.throws(() => t.estimar(rows, m, 5, false));
  assert.throws(() => t.estimar(rows.slice(0, 5), m, 5, true));
  rows[5].rpm = 4200;
  assert.throws(() => t.estimar(rows, m, 5, true));
});
test('Virtual Dyno distingue grupos, cajas y ruedas incluso en el control de validación', () => {
  const csv = d.ejemplo();
  for (const x of ['1.66;4.2;1.99', '1.24;2.93;1.99', '1.66;2.93;2.1']) {
    const otro = csv.replace('1.66;2.93;1.99', x);
    assert.throws(() => d.evaluar(otro), /diferenciales/);
  }
  const antiguo = csv
    .split('\n')
    .map((l) => l.split(';').slice(0, 13).join(';'))
    .join('\n');
  assert.equal(d.evaluar(antiguo).simulaciones, 0);
  const control = csv.split('\n').slice(0, 18).join('\n').replaceAll(';2.93;', ';4.2;');
  assert.throws(() => d.validar(csv, control), /condiciones/);
});
