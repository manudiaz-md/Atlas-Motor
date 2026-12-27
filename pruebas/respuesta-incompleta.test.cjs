'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { modules } = require('../escritorio/catalogo-rev6.cjs');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');
const { motivoSinDatos } = require('../escritorio/lsz-lectura.cjs');

const store = () => ({
  registrar() {},
  guardarCopia: (v) => ({ archivo: 'copias/x.json', sha256: 'x', variante: v.variante }),
  verificarCopia: () => true,
  guardarAverias: () => ({ archivo: 'capturas/x.json', sha256: 'x' }),
  verificarAverias: () => true,
});
const pedir = (modulo, accion, extra = {}) => ({
  modo: 'fisico',
  destino: 'coche',
  modulo,
  accion,
  tension: null,
  confirmado: true,
  ...extra,
});
const respuesta = (unit, job, campos, mas = {}) => ({
  unit,
  job,
  exit: 0,
  error: 0,
  complete: true,
  lastSet: 1,
  statuses: [{ set: 1, valor: 'OKAY' }],
  rows: [
    { set: 0, campos: { VARIANTE: mas.resolvedVariant ?? unit } },
    { set: 1, campos: { JOB_STATUS: 'OKAY', ...campos } },
  ],
  ...mas,
});

test('motivoSinDatos clasifica exit 10 y cualquier código sin dueño como respuesta incompleta', () => {
  // (a) El caso real del cable inestable: respuesta ilegible, exit 10 y sin «unit».
  const incompleta = { exit: 10, error: null, complete: false };
  assert.match(motivoSinDatos(incompleta), /respondió de forma incompleta/);
  assert.doesNotMatch(motivoSinDatos(incompleta), /no coincide/);
  // (b) Un exit distinto de 0 no contemplado también es comunicación incompleta.
  // exit 10 (truncado) y los no clasificados (-1, 1, 99) siguen con el mensaje genérico.
  for (const exit of [-1, 1, 10, 99]) {
    assert.match(motivoSinDatos({ exit }), /respondió de forma incompleta/, 'exit ' + exit);
  }
});

test('motivoSinDatos da mensaje propio a exit 4, 8 y 9 y no los acusa del cable', () => {
  // Estos tres no son fallos de cable: deben tener causa propia y NO decir «revisa el cable».
  const cfg = motivoSinDatos({ exit: 4 });
  assert.match(cfg, /configuración de EDIABAS no es válida/);
  assert.match(cfg, /no es el cable/);
  assert.doesNotMatch(cfg, /Revisa el cable y el contacto/);

  const api = motivoSinDatos({ exit: 8 });
  assert.match(api, /librería de EDIABAS/);
  assert.match(api, /no es el cable/);
  assert.doesNotMatch(api, /Revisa el cable y el contacto/);

  const seg = motivoSinDatos({ exit: 9 });
  assert.match(seg, /por seguridad/);
  assert.match(seg, /fallo interno, no del cable/);
  assert.doesNotMatch(seg, /Revisa el cable y el contacto/);

  // Y el genérico de «incompleta» sigue reservado a exit 10 y a códigos sin clasificar.
  assert.match(motivoSinDatos({ exit: 10 }), /Revisa el cable y el contacto/);
  assert.match(motivoSinDatos({ exit: -1 }), /Revisa el cable y el contacto/);
  assert.match(motivoSinDatos({ exit: 99 }), /Revisa el cable y el contacto/);
});

test('motivoSinDatos conserva los mensajes propios y no se los come el caso genérico', () => {
  // (c) Lectura limpia: sin motivo de fallo.
  assert.equal(motivoSinDatos({ exit: 0, complete: true, unit: 'MS420DS0' }), null);
  assert.equal(motivoSinDatos({}), null);
  // (c) «No responde» (IFH-0009, err 19) sigue igual.
  assert.match(motivoSinDatos({ exit: 6, error: 19 }), /no responde/);
  assert.match(motivoSinDatos({ exit: 5 }), /no responde/);
  // Códigos con dueño propio: no deben reclasificarse como incompletos.
  assert.equal(motivoSinDatos({ exit: 6, error: 5 }), null); // fallo de JOB_STATUS (codificación)
  assert.equal(motivoSinDatos({ exit: 7 }), null); // fichero de BMW no original
  assert.equal(motivoSinDatos({ exit: 11, error: 19 }), null); // código de EDIABAS
  // Los mensajes existentes del cable siguen intactos.
  assert.match(motivoSinDatos({ exit: 2 }), /K\+DCAN/);
  assert.match(motivoSinDatos({ exit: 3 }), /Otro programa/);
});

test('#31 rechaza IDENT completo sin módulo aunque la variante coincida', async () => {
  const datos = respuesta(
    'MS430DS0',
    'IDENT',
    { ID_BMW_NR: '7500255', ID_HW_NR: '19' },
    { variantSource: 'sgbd-fijo', reportedVariant: 'MS430DS0' },
  );
  delete datos.unit;
  let copias = 0;
  const w = makeWorkshop({
    catalog: modules,
    store: {
      ...store(),
      guardarCopia(v) {
        copias++;
        return store().guardarCopia(v);
      },
    },
    runCatalog: async (_m, accion) =>
      accion === 'identificar'
        ? datos
        : respuesta(
            'MS430DS0',
            'FS_LESEN',
            { F_ANZ_NR: '0' },
            { variantSource: 'sgbd-fijo', reportedVariant: 'MS430DS0' },
          ),
  });
  await assert.rejects(
    w.action(pedir('motor', 'identificar')),
    /módulo de la respuesta no coincide/,
  );
  assert.equal(copias, 0);
});

test('el motor con respuesta exit 10 avisa de comunicación incompleta, no de catálogo', async () => {
  const w = makeWorkshop({
    catalog: modules,
    store: store(),
    runCatalog: async () => ({ exit: 10, error: null, complete: false }),
  });
  await assert.rejects(w.action(pedir('motor', 'identificar')), (e) => {
    assert.match(e.message, /respondió de forma incompleta/);
    assert.doesNotMatch(e.message, /no coincide con el catálogo/);
    return true;
  });
});

test('el motor que no responde (err 19) mantiene su mensaje y la lectura limpia sigue leyendo', async () => {
  // «No responde» sin cambios en el flujo del motor.
  const mudo = makeWorkshop({
    catalog: modules,
    store: store(),
    runCatalog: async () => ({ exit: 6, error: 19, complete: false }),
  });
  await assert.rejects(mudo.action(pedir('motor', 'identificar')), /no responde/);

  // Una lectura limpia (hardware 15 = MS42) sigue identificando con normalidad.
  const vistos = [];
  const bueno = makeWorkshop({
    catalog: modules,
    store: store(),
    runCatalog: async (m, a, sgbd = 'MS430DS0') => {
      vistos.push(a + ':' + sgbd);
      const base = { variantSource: 'sgbd-fijo', reportedVariant: sgbd };
      if (a === 'identificar')
        return respuesta(sgbd, 'IDENT', { ID_BMW_NR: '7500255', ID_HW_NR: '15' }, base);
      if (a === 'leer-averias') return respuesta(sgbd, 'FS_LESEN', { F_ANZ_NR: '0' }, base);
      return respuesta(sgbd, 'FS_LOESCHEN', {}, base);
    },
  });
  const r = await bueno.action(pedir('motor', 'identificar'));
  assert.equal(r.variante, 'MS420DS0');
  assert.ok(vistos.includes('identificar:MS420DS0'));
});
