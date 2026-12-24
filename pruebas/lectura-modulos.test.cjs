'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { modules, trabajoGrupo, publicCatalog } = require('../escritorio/catalogo-rev6.cjs');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');
const { scriptGrupo } = require('../escritorio/ediabas-rev6.cjs');
const { dmePorHardware } = require('../escritorio/dme-motor.cjs');
const { faultDescription, faultStatus } = require('../app/averias-taller.js');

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
const respuesta = (unit, job, campos, filas = [], mas = {}) => ({
  unit,
  job,
  exit: 0,
  error: 0,
  complete: true,
  lastSet: 1 + filas.length,
  statuses: [{ set: 1, valor: 'OKAY' }],
  rows: [
    { set: 0, campos: { VARIANTE: mas.resolvedVariant ?? unit } },
    { set: 1, campos: { JOB_STATUS: 'OKAY', ...campos } },
    ...filas.map((c, i) => ({ set: i + 2, campos: c })),
  ],
  ...mas,
});
const trabajos = {
  identificar: 'IDENT',
  'leer-averias': 'FS_LESEN',
  'borrar-averias': 'FS_LOESCHEN',
};

function coche(hw) {
  const vistos = [];
  const w = makeWorkshop({
    catalog: modules,
    store: store(),
    runCatalog: async (m, a, sgbd = 'MS430DS0') => {
      vistos.push(a + ':' + sgbd);
      const base = { variantSource: 'sgbd-fijo', reportedVariant: sgbd };
      if (a === 'identificar')
        return respuesta(sgbd, 'IDENT', { ID_BMW_NR: '7500255', ID_HW_NR: hw }, [], base);
      if (a === 'leer-averias') return respuesta(sgbd, 'FS_LESEN', { F_ANZ_NR: '0' }, [], base);
      if (a === 'borrar-averias') return respuesta(sgbd, 'FS_LOESCHEN', {}, [], base);
      const c = modules.motor.acciones[a].campos[0];
      return respuesta(
        sgbd,
        modules.motor.acciones[a].trabajo,
        { [c.clave]: '1.0E+001', [c.unidadCampo]: 'u' },
        [],
        base,
      );
    },
  });
  return { w, vistos };
}

test('el hardware 15 es una MS42 y todo lo demás se lee ya con su fichero', async () => {
  const { w, vistos } = coche('15');
  const r = await w.action(pedir('motor', 'identificar'));
  assert.equal(r.variante, 'MS420DS0');
  assert.equal(r.dme, 'MS42');
  assert.deepEqual(vistos, [
    'identificar:MS430DS0',
    'identificar:MS420DS0',
    'leer-averias:MS420DS0',
  ]);
  vistos.length = 0;
  await w.action(pedir('motor', 'datos-vivo'));
  assert.ok(vistos.length >= 5 && vistos.every((v) => v.endsWith(':MS420DS0')));
  assert.equal(w.dmeLeida('coche'), 'MS420DS0');
});
test('leer averías o datos sin identificar antes también averigua la DME', async () => {
  const { w, vistos } = coche('15');
  const r = await w.action(pedir('motor', 'leer-averias'));
  assert.equal(r.variante, 'MS420DS0');
  assert.equal(vistos.at(-1), 'leer-averias:MS420DS0');
});
test('el hardware 19 es una MS43, sin repetir la identificación; una DME ajena no se lee', async () => {
  const { w, vistos } = coche('19');
  assert.equal((await w.action(pedir('motor', 'identificar'))).dme, 'MS43');
  assert.deepEqual(vistos, ['identificar:MS430DS0', 'leer-averias:MS430DS0']);
  await assert.rejects(coche('18').w.action(pedir('motor', 'identificar')), /no es una MS42/);
  assert.equal(dmePorHardware({ ID_HW_NR: '99' }), null);
});
test('la MS42 se borra con su propio fichero, nunca con el de la MS43', async () => {
  const { w, vistos } = coche('15');
  await w.action(pedir('motor', 'identificar'));
  vistos.length = 0;
  await w.action(pedir('motor', 'borrar-averias'));
  assert.ok(vistos.includes('borrar-averias:MS420DS0'));
  assert.ok(vistos.every((v) => v.endsWith(':MS420DS0')));
});
test('cada módulo del coche se identifica y da sus averías por el grupo de BMW', async () => {
  const otros = Object.values(modules).filter((m) => m.id !== 'motor');
  assert.equal(otros.length, 7);
  for (const m of otros) {
    let borrado = false;
    const variante = m.variantes.at(-1).sgbd;
    const w = makeWorkshop({
      catalog: modules,
      store: store(),
      runCatalog: () => assert.fail('El fichero fijo es solo del motor'),
      runLsz: () => assert.fail('No se piden averías LSZ al identificar'),
      runGrupo: async (id, a) => {
        assert.equal(id, m.id);
        if (a === 'borrar-averias') borrado = true;
        const mas = { resolvedVariant: variante, variantSource: 'grupo-ediabas', grupo: 'g' };
        return a === 'identificar'
          ? respuesta('g', trabajos[a], { ID_BMW_NR: '6900000' }, [], mas)
          : respuesta(
              'g',
              trabajos[a],
              {},
              borrado ? [] : [{ F_ORT_NR: '5', F_ORT_TEXT: 'Lenkwinkel' }],
              mas,
            );
      },
    });
    const r = await w.action(pedir(m.id, 'identificar'));
    assert.equal(r.variante, variante);
    assert.equal(r.origenVariante, 'resolución por grupo EDIABAS');
    if (m.id === 'luces') continue;
    assert.equal(r.averias.length, 1);
    assert.equal((await w.action(pedir(m.id, 'leer-averias'))).averias[0].codigo, '5');
    if (m.id === 'ews')
      await assert.rejects(w.action(pedir(m.id, 'borrar-averias')), /catálogo|admite/);
    else {
      borrado = false;
      assert.deepEqual((await w.action(pedir(m.id, 'borrar-averias'))).despues, []);
    }
  }
});
test('por grupo solo se identifica, se leen averías y se borran, con huella en cada fichero', () => {
  assert.throws(() => trabajoGrupo('motor', 'identificar'));
  assert.throws(() => trabajoGrupo('ews', 'borrar-averias'));
  assert.throws(() => trabajoGrupo('dsc', 'codificar'));
  assert.equal(trabajoGrupo('dsc', 'identificar').grupos.length, 2);
  for (const m of Object.values(modules)) {
    if (m.id === 'motor') continue;
    const t = trabajoGrupo(m.id, 'leer-averias');
    assert.ok([...t.grupos, ...t.variantes].every((x) => /^[A-F0-9]{64}$/.test(x.sha256)));
  }
  assert.match(scriptGrupo, /-cnotin @\('IDENT','FS_LESEN','FS_LOESCHEN'\)/);
  assert.match(scriptGrupo, /TITAN_GRUPO_HUELLAS/);
  for (const m of publicCatalog())
    assert.ok(
      ['identificar', 'leer-averias'].every((id) =>
        m.acciones.some((a) => a.id === id && a.fisico !== false && !a.soloSimulacion),
      ),
      m.id,
    );
});
test('las averías reales leídas en el 323Ci se entienden en castellano', () => {
  const f = (texto, tipo) => ({ texto, tipo });
  const maf = f(
    'Luftmassenmesser',
    'KS--> Masse o. Unterbrechung · Fehler momentan vorhanden · sporadischer Fehler',
  );
  assert.equal(faultDescription(maf), 'Caudalímetro: cortocircuito a masa o cable cortado.');
  assert.equal(faultStatus(maf).label, 'Presente ahora');
  assert.match(faultDescription(f('E-Luefter', 'KS-->VB/Masse o. Leitungsbruch')), /Ventilador/);
  const leva = f('NW_A - Fehler', 'kein Signal · Fehler momentan nicht vorhanden');
  assert.equal(faultDescription(leva), 'Sensor del árbol de levas de escape: sin señal.');
  assert.equal(faultStatus(leva).label, 'No presente ahora');
  assert.match(faultDescription(f('Etwas Neues', '')), /Texto de BMW: «Etwas Neues»/);
});
