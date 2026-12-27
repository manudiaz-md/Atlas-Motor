'use strict';
// Una lectura correcta que no dice de qué módulo viene, o que dice otro, no se da por válida.
const test = require('node:test');
const assert = require('node:assert/strict');
const { modules } = require('../escritorio/catalogo-rev6.cjs');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');

const store = {
  registrar() {},
  guardarCopia: (v) => ({ archivo: 'copias/x.json', sha256: 'x', variante: v.variante }),
  verificarCopia: () => true,
  guardarAverias: () => ({ archivo: 'capturas/x.json', sha256: 'x' }),
  verificarAverias: () => true,
};
const trabajos = {
  identificar: ['IDENT', { ID_BMW_NR: '7500255', ID_HW_NR: '15' }],
  'leer-averias': ['FS_LESEN', { F_ANZ_NR: '0' }],
};
// Respuesta completa y sin errores; cada caso solo cambia la procedencia.
const identificar = (cambiar = () => {}) =>
  makeWorkshop({
    catalog: modules,
    store,
    runCatalog: async (modulo, accion, sgbd = 'MS430DS0') => {
      const [job, campos] = trabajos[accion];
      const r = {
        unit: sgbd,
        job,
        exit: 0,
        error: 0,
        complete: true,
        lastSet: 1,
        statuses: [{ set: 1, valor: 'OKAY' }],
        variantSource: 'sgbd-fijo',
        reportedVariant: sgbd,
        rows: [
          { set: 0, campos: { VARIANTE: sgbd } },
          { set: 1, campos: { JOB_STATUS: 'OKAY', ...campos } },
        ],
      };
      cambiar(r);
      return r;
    },
  }).action({
    modo: 'fisico',
    destino: 'coche',
    modulo: 'motor',
    accion: 'identificar',
    tension: null,
    confirmado: true,
  });

test('la lectura completa del módulo pedido se acepta', async () => {
  assert.equal((await identificar()).variante, 'MS420DS0');
});

for (const [caso, cambiar] of [
  ['sin módulo', (r) => delete r.unit],
  [
    'sin módulo ni variante',
    (r) => {
      delete r.unit;
      r.rows[0].campos = {};
    },
  ],
  ['con el módulo a null', (r) => (r.unit = null)],
  ['con el módulo vacío', (r) => (r.unit = '')],
  ['de otro módulo', (r) => (r.unit = 'OTRO')],
  ['simulada', (r) => (r.origin = 'sintetico')],
])
  test('una lectura completa ' + caso + ' se rechaza', async () => {
    await assert.rejects(identificar(cambiar), /no coincide con el catálogo/);
  });
