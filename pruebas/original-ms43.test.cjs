'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');

test('conserva originales de banco distintos y rechaza una copia alterada sin reemplazarla', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-ms43-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = makeStore({ root });
  const a = Buffer.alloc(524288);
  assert.throws(() => store.conservarOriginalDme(a));
  a.write('430069', 0x70042);
  assert.throws(() => store.conservarOriginalDme(a.subarray(0, 65536)));
  const first = store.conservarOriginalDme(a);
  const file = path.join(root, first.archivo);
  assert.equal(first.existente, false);
  assert.equal(store.conservarOriginalDme(a).existente, true);
  const b = Buffer.from(a);
  b[0] = 4;
  assert.notEqual(store.conservarOriginalDme(b).archivo, first.archivo);
  assert.deepEqual(fs.readFileSync(file), a);
  fs.writeFileSync(file, b);
  assert.throws(() => store.conservarOriginalDme(a));
  assert.deepEqual(fs.readFileSync(file), b);
});

test('historial local separa familias, unidades, coches y simulación y detecta cambios', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-casos-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const guardar = makeStore({ root }).historialBanco;
  const caso = {
    modo: 'fisico',
    familia: 'MS43',
    coche: '330Ci',
    unidad: 'DME-2',
    tipo: 'Tanda',
    estado: 'Pendiente',
    contexto: 'Sesión 1',
    accion: 'Medir',
    resultado: 'Repetir',
  };
  for (const extra of [
    {},
    { modo: 'demo' },
    { familia: 'MS42' },
    { coche: 'Otro' },
    { unidad: 'DME-1' },
  ])
    guardar({ ...caso, ...extra }, true);
  const buscar = makeStore({ root }).historialBanco;
  const filtro = { ...caso, busca: 'sesion' };
  assert.equal(buscar(filtro).total, 1);
  assert.equal(buscar({ ...filtro, coche: '', unidad: '' }).total, 3);
  assert.equal(buscar({ ...filtro, busca: 'confirmado' }).total, 0);
  assert.throws(() => guardar({ ...caso, familia: '../' }, true));
  assert.throws(() => guardar({ ...caso, coche: '' }, true));
  assert.throws(() => guardar({ ...caso, resultado: 'x'.repeat(301) }, true));
  const dir = path.join(root, 'Conocimiento', 'MS43');
  fs.appendFileSync(path.join(dir, fs.readdirSync(dir)[0]), ' ');
  assert.equal(buscar({ ...filtro, coche: '', unidad: '' }).omitidos, 1);
});
