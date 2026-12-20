'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { recogerVehiculo } = require('../escritorio/recoger-vehiculo.cjs');
const actions = [
  'identificar',
  'leer-averias',
  'borrar-averias',
  'datos-vivo',
  'aceite',
  'programar',
  'leer-memoria',
].map((id) => ({ id, disponible: true, fisico: true, demo: true }));
test('el informe reúne cada módulo secuencialmente y solo opera en lectura', async () => {
  const calls = [];
  let active = 0,
    peak = 0;
  const r = await recogerVehiculo({
    catalogo: [
      { id: 'motor', nombre: 'Motor', acciones: actions },
      { id: 'cuadro', nombre: 'Cuadro', acciones: actions },
      { id: 'dsc', nombre: 'Frenos', acciones: [] },
    ],
    ejecutar: async (x) => {
      calls.push([x.modulo, x.accion]);
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      if (x.modulo === 'cuadro') throw Error('El módulo no responde.');
      if (x.accion === 'identificar')
        return {
          ...x,
          identidad: { ID_SW_NR: '1000' },
          variante: 'MS43',
          copia: { sha256: 'a'.repeat(64) },
        };
      if (x.accion === 'leer-averias') return { ...x, averias: [] };
      return { ...x, lectura: [{ etiqueta: 'Régimen', valor: 800, unidad: 'rpm' }] };
    },
  });
  assert.deepEqual(calls, [
    ['motor', 'identificar'],
    ['motor', 'leer-averias'],
    ['motor', 'datos-vivo'],
    ['cuadro', 'identificar'],
  ]);
  assert.equal(peak, 1);
  assert.deepEqual(
    r.modulos.map((x) => x.estado),
    ['ok', 'sin respuesta', 'sin respuesta'],
  );
  assert.match(r.modulos[1].motivo, /no responde/);
  assert.match(r.modulos[2].motivo, /pendiente de ficha/);
});
test('la recogida física se rechaza sin confirmación y un error de averías no falsea el estado', async () => {
  await assert.rejects(
    recogerVehiculo({ catalogo: [], ejecutar: () => assert.fail(), modo: 'fisico' }),
    /Confirma/,
  );
  const r = await recogerVehiculo({
    catalogo: [{ id: 'motor', acciones: actions }],
    ejecutar: async (x) => {
      const { accion } = x;
      if (accion === 'identificar') return { ...x, identidad: { ID_SW_NR: '1000' } };
      if (accion === 'leer-averias') throw Error('Averías no disponibles');
      return { ...x, lectura: [] };
    },
  });
  assert.equal(r.modulos[0].estado, 'parcial');
  assert.equal(r.modulos[0].averias, undefined);
  assert.match(r.modulos[0].motivo, /Averías no disponibles/);
});

test('no atribuye a otro módulo averías ni canales con procedencia distinta', async () => {
  const catalogo = ['motor', 'cuadro'].map((id) => ({ id, nombre: id, acciones: actions }));
  const r = await recogerVehiculo({
    catalogo,
    ejecutar: async (x) => {
      if (x.accion === 'identificar') return { ...x, identidad: { ID_SW_NR: '1000' } };
      if (x.accion === 'leer-averias')
        return { ...x, modulo: 'motor', averias: [{ codigo: '17' }] };
      return { ...x, modulo: 'motor', lectura: [{ etiqueta: 'Régimen', valor: 750 }] };
    },
  });
  assert.equal(r.modulos[0].averias.length, 1);
  assert.equal(r.modulos[0].datosVivos.length, 1);
  assert.equal(r.modulos[1].estado, 'parcial');
  assert.equal(r.modulos[1].averias, undefined);
  assert.equal(r.modulos[1].datosVivos, undefined);
  assert.match(r.modulos[1].motivo, /no corresponde a este módulo/);
});

test('un módulo que responde sin copia no se cuenta como leído completo', async () => {
  const r = await recogerVehiculo({
    catalogo: [{ id: 'motor', acciones: actions }],
    ejecutar: async (x) =>
      x.accion === 'identificar'
        ? { ...x, identidad: { ID_SW_NR: '1000' } }
        : x.accion === 'leer-averias'
          ? { ...x, averias: [] }
          : { ...x, lectura: [] },
  });
  assert.equal(r.modulos[0].estado, 'parcial');
  assert.match(r.modulos[0].motivo, /sin copia comprobada/);
});
test('en Luces la recogida física simulada en prueba solo llama a averías y no inventa IDENT', async () => {
  const llamadas = [];
  const r = await recogerVehiculo({
    modo: 'fisico',
    confirmado: true,
    catalogo: [{ id: 'luces', acciones: [{ id: 'leer-averias', fisico: true }] }],
    ejecutar: async (x) => {
      llamadas.push(x.accion);
      return {
        ...x,
        variante: 'LSZ_2',
        averias: [],
        estadoLectura: 'verificada en el coche',
        copia: { sha256: 'f'.repeat(64) },
      };
    },
  });
  assert.deepEqual(llamadas, ['leer-averias']);
  assert.deepEqual(r.modulos[0].averias, []);
  assert.equal(r.modulos[0].identificacion.variante, 'LSZ_2');
  assert.equal(r.modulos[0].estado, 'parcial');
  assert.match(r.modulos[0].motivo, /Identificación pendiente de ficha/);
  assert.ok(r.modulos[0].copia.verificada);
});
