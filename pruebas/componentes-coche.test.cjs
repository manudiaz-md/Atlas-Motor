'use strict';
/* Probar componentes con un cable inventado: qué se ordena, que se para y que nada va sin permiso. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../escritorio/config.cjs');
const { crearComponentes, pruebasDe, MODULOS } = require('../escritorio/componentes-coche.cjs');
const { ficherosDe, comprobar } = require('../escritorio/trabajos-prg.cjs');

// Los ficheros de BMW no están en el repositorio: sin ellos no hay nada que comparar.
const sinBmw = !fs.existsSync(path.join(config.bmw.ediabas.ecu, 'MS420DS0.PRG'));
const bien = { exit: 0, complete: true };
function banco(run = async () => bien) {
  const pedidos = [],
    esperas = [];
  const c = crearComponentes({
    run: async (p) => (pedidos.push(p), run(p, pedidos.length)),
    esperar: async (ms) => void esperas.push(ms),
  });
  return { c, pedidos, esperas };
}

test('cada prueba existe en su fichero de BMW y nunca graba ni toca lo protegido', { skip: sinBmw }, () => {
  let total = 0;
  for (const modulo of MODULOS)
    for (const sgbd of ficherosDe(modulo)) {
      const pruebas = pruebasDe(modulo, sgbd);
      assert.equal(new Set(pruebas.map((p) => p.id)).size, pruebas.length, sgbd);
      for (const p of pruebas)
        for (const o of p.opciones) {
          const t = comprobar({ modulo, sgbd, trabajo: p.trabajo, argumentos: o.args });
          assert.equal(t.clase, p.ajuste ? 'ajuste' : 'actuador', sgbd + ' ' + p.id);
          total++;
        }
    }
  assert.ok(total > 100);
  for (const [modulo, sgbd] of [
    ['motor', 'MS420DS0'],
    ['motor', 'MS430DS0'],
    ['luces', 'LSZ'],
    ['confort', 'ZKE5'],
    ['cuadro', 'KOMBI46'],
    ['clima', 'IHKA46'],
    ['dsc', 'DSC_MK60'],
  ])
    assert.ok(pruebasDe(modulo, sgbd).length >= 4, sgbd);
});
test('mueve, espera y para; los ajustes no llevan parada', { skip: sinBmw }, async () => {
  const { c, pedidos, esperas } = banco();
  const x = { modulo: 'motor', sgbd: 'MS420DS0', prueba: 'electroventilador', opcion: '60' };
  await assert.rejects(c.probar(x), /permiso/);
  assert.equal(pedidos.length, 0);
  await c.probar({ ...x, confirmado: true });
  assert.deepEqual(
    pedidos.map((p) => [p.trabajo, p.argumentos]),
    [
      ['STEUERN_E_LUEFTER', '60'],
      ['DIAGNOSE_ENDE', ''],
    ],
  );
  assert.deepEqual(esperas, [4000]);
  pedidos.length = 0;
  await c.probar({
    modulo: 'cuadro',
    sgbd: 'KOMBI46',
    prueba: 'servicio',
    opcion: 'aceite',
    confirmado: true,
  });
  assert.deepEqual(
    pedidos.map((p) => p.argumentos),
    ['Oel_Reset'],
  );
});
test('si falla la orden también se para, y si no se puede parar lo dice', { skip: sinBmw }, async () => {
  const x = { modulo: 'luces', sgbd: 'LSZ', prueba: 'freno', confirmado: true };
  const a = banco(async (p) => (p.trabajo === 'DIAGNOSE_ENDE' ? bien : { exit: 6, error: 98 }));
  await assert.rejects(a.c.probar(x), /no aceptó la orden/);
  assert.equal(a.pedidos.at(-1).trabajo, 'DIAGNOSE_ENDE');
  const b = banco(async (p) => (p.trabajo === 'DIAGNOSE_ENDE' ? { exit: 5 } : bien));
  await assert.rejects(b.c.probar(x), /Quita el contacto/);
  assert.equal(b.pedidos.length, 3);
});
test('lo que no está en la lista no se ordena', { skip: sinBmw }, async () => {
  const { c, pedidos } = banco();
  for (const x of [
    { modulo: 'ews', sgbd: 'EWS3', prueba: 'si' },
    { modulo: 'airbag', sgbd: 'MRS4', prueba: 'si' },
    { modulo: 'motor', sgbd: 'LSZ', prueba: 'freno' },
    { modulo: 'motor', sgbd: 'MS420DS0', prueba: 'electroventilador', opcion: '100;1' },
  ])
    await assert.rejects(c.probar({ ...x, confirmado: true }));
  assert.deepEqual(pedidos, []);
});
test('si TITÁN está comprobando el cable, la prueba espera su turno', { skip: sinBmw }, async (t) => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'titan-turno-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let soltar;
  const ordenes = [];
  const servidor = require('../app/iniciar.cjs')({
    root,
    readState: () => new Promise((ok) => (soltar = () => ok([{ k: null }, true]))),
    runTrabajo: async (p) => (ordenes.push(p.trabajo), bien),
  });
  t.after(() => servidor.close());
  if (!servidor.listening) await new Promise((ok) => servidor.once('listening', ok));
  const base = 'http://127.0.0.1:' + servidor.address().port;
  const clave = /[0-9a-f]{64}/.exec(await (await fetch(base)).text())[0];
  const pedir = (ruta, body) =>
    fetch(base + ruta, {
      method: 'POST',
      headers: {
        Origin: base,
        'X-Session': clave,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const sondeo = pedir('/estado');
  while (!soltar) await new Promise((ok) => setTimeout(ok, 5));
  const prueba = pedir('/componentes/probar', {
    modulo: 'cuadro',
    sgbd: 'KOMBI46',
    prueba: 'servicio',
    opcion: 'aceite',
    confirmado: true,
  });
  await new Promise((ok) => setTimeout(ok, 150));
  assert.deepEqual(ordenes, []);
  soltar();
  assert.equal((await sondeo).status, 200);
  assert.equal((await prueba).status, 200);
  assert.deepEqual(ordenes, ['SIA_RESET']);
});