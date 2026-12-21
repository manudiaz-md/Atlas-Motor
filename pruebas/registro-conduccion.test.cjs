'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const m = require('../paginas/registro-conduccion.js');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('registros de ejemplo deterministas, con todos los canales pedidos', () => {
  const a = m.ejemplo('estable'),
    b = m.ejemplo('escalon');
  assert.equal(a.origen, 'simulado');
  assert.deepEqual(a, m.ejemplo('estable'));
  assert.notDeepEqual(a.filas, b.filas);
  assert.throws(() => m.ejemplo('fisico'));
  assert.equal(m.canales.length, 10);
  for (const [id] of m.canales) assert.ok(a.filas.every((f) => Number.isFinite(f[id])));
});

test('dos tramos son independientes; ni se estiran ni se mezclan las muestras', () => {
  const a = m.ejemplo('estable'),
    b = m.ejemplo('escalon');
  const ta = m.tramo(a, 10, 20),
    tb = m.tramo(b, 35, 60);
  assert.deepEqual([ta.length, tb.length], [11, 26]);
  assert.deepEqual([ta[0].t, tb[0].t], [2500, 8750]);
  const sa = m.estadistica(ta, 'rpm'),
    sb = m.estadistica(tb, 'rpm');
  assert.notEqual(sa.media, sb.media);
  assert.ok(sa.min <= sa.media && sa.max >= sa.media);
  assert.throws(() => m.tramo(a, 3, 2));
  assert.throws(() => m.tramo({ ...a, origen: 'fisico' }, 0, 1));
});

test('CSV RomRaider es plano, con canales y unidades en cabecera, milisegundos relativos y punto decimal', () => {
  const a = m.ejemplo('estable'),
    csv = m.csvRomRaider(a, 13, 16);
  const [header, ...filas] = csv
    .trimEnd()
    .split('\r\n')
    .map((l) => l.split(','));
  assert.deepEqual(header, [
    'Time (msec)',
    'Engine Speed (rpm)',
    'Engine Load (%)',
    'Coolant Temperature (C)',
    'Intake Air Temperature (C)',
    'Fuel Trim Bank 1 (%)',
    'Fuel Trim Bank 2 (%)',
    'VANOS Intake Position (deg)',
    'VANOS Exhaust Position (deg)',
    'Ignition Timing (deg)',
    'Battery Voltage (V)',
  ]);
  assert.deepEqual(
    filas.map((f) => f[0]),
    ['0', '250', '500', '750'],
  );
  assert.ok(
    filas.every((f) => f.length === header.length && f.every((n) => /^-?\d+(?:\.\d+)?$/.test(n))),
  );
  assert.equal(Number(filas[2][1]), a.filas[15].rpm);
});

test('pantalla y ruta de entrada del panel, sin llamadas al servidor ni a dispositivos', () => {
  assert.match(read('app/panel.html'), /href="\/paginas\/registro-conduccion\.html"/);
  assert.match(read('paginas/registro-conduccion.html'), /Simulación · sin vehículo/);
  for (const f of [
    'registro-conduccion.html',
    'registro-conduccion.js',
    'registro-conduccion-ui.js',
  ]) {
    assert.match(
      read('instalador/TITAN.iss'),
      new RegExp('paginas\\\\' + f.replaceAll('.', '\\.') + '"'),
    );
  }
  for (const f of ['registro-conduccion.js', 'registro-conduccion-ui.js'])
    assert.doesNotMatch(
      read('paginas/' + f),
      /\b(?:fetch|WebSocket|XMLHttpRequest|navigator\.(?:usb|serial))\b/,
    );
});
