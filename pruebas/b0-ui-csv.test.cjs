'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deCsv, crearRegistro } = require('../escritorio/registro-marcha.cjs');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const csv = [
  'Tiempo;Régimen del motor;Temperatura de refrigerante;Tensión;Carga calculada;Velocidad',
  's;rpm;°C;V;%;km/h',
  '0;747;86;13.8;16;0',
  '5;728;85;13.7;15;1',
].join('\r\n');
test('B0 UI CSV conserva unidades, segundos y canales sin elevar el origen', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-csv-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const registro = crearRegistro({ root });
  const r = registro.importar({ nombre: 'datos.csv', texto: csv });
  const g = registro.abrir(r.grabacion);
  assert.equal(g.origen, 'APORTADO');
  assert.equal(g.muestras.length, 2);
  assert.equal(Date.parse(g.muestras[1].fecha) - Date.parse(g.muestras[0].fecha), 5000);
  assert.deepEqual(
    g.muestras[0].lectura.map((x) => [x.clave, x.valor, x.unidad]),
    [
      ['rpm', 747, 'rpm'],
      ['refrigerante', 86, '°C'],
      ['tension', 13.8, 'V'],
      ['carga', 16, '%'],
      ['velocidad', 0, 'km/h'],
    ],
  );
  for (const texto of [
    csv.replace('s;rpm', 's;123'),
    csv.replace('s;rpm', 's'),
    csv.replace('0;747', 'x;747'),
    csv.split('\r\n').slice(0, 3).join('\n'),
  ])
    assert.throws(() => registro.importar({ nombre: 'mal.csv', texto }));
  assert.equal(
    deCsv(csv.replace('s;rpm', 'ms;rpm'), 0).muestras[1].fecha,
    new Date(5).toISOString(),
  );
});
