'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { evaluar, ejemplo, cv } = require('../paginas/virtual-dyno.js');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');
const { modules } = require('../escritorio/catalogo-rev6.cjs');
const csv = ejemplo(),
  una = csv.split('\n').slice(0, 18).join('\n');
test('una pasada solo da referencia y convierte Nm a CV', () => {
  const d = evaluar(una);
  assert.equal(d.simulaciones, 0);
  assert.equal(d.candidatos.length, 0);
  assert.equal(d.grabable, false);
  assert.ok(Math.abs(cv(100, 3000) - 42.713) < 0.01);
});
test('barrido limitado con tres niveles, datos repetidos y tres objetivos', () => {
  const d = evaluar(csv);
  assert.equal(d.simulaciones, 1000);
  assert.equal(d.ensayos, 6);
  assert.equal(d.candidatos.length, 3);
  assert.ok(d.candidatos.every((c) => c.nivel >= 0 && c.nivel <= 100));
  assert.ok(d.errorNm.every((v) => v > 0));
  assert.equal(evaluar(csv.replaceAll(';27;89', ';49;89')).simulaciones, 0);
});
test('excluye marchas distintas, duplicados, huecos, tiempo invertido, muestras insuficientes y cambios de origen', () => {
  for (const bad of [
    csv.replace(';3;98', ';4;98'),
    csv.replace('demo;', 'banco;'),
    csv.replace(';250;2250', ';700;2250'),
    csv.replace(';250;2250', ';0;2250'),
    una.split('\n').slice(0, 15).join('\n'),
    una + '\n' + una.split('\n').slice(1).join('\n').replaceAll('D0R1', 'otro'),
  ])
    assert.throws(() => evaluar(bad));
});
test('graba dos muestras en simulación, guarda el CSV y permite una nueva sesión', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-rec-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let time = Date.now();
  const w = makeWorkshop({
    catalog: modules,
    store: makeStore({ root }),
    clock: () => (time += 250),
  });
  const enviar = (accion) => w.action({ modulo: 'motor', destino: 'coche', modo: 'demo', accion });
  await enviar('iniciar-csv');
  for (let i = 0; i < 2; i++) assert.equal((await enviar('datos-vivo')).grabando, true);
  const r = await enviar('guardar-csv');
  assert.equal(r.grabando, false);
  assert.match(r.archivo, /\.csv$/);
  assert.equal(
    fs.readFileSync(path.join(root, r.archivo), 'utf8').trim().split(/\r?\n/).slice(2).length,
    2,
  );
  await enviar('iniciar-csv');
  assert.equal((await enviar('guardar-csv')).sinMuestras, true);
});
