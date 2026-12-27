'use strict';
/* Sesiones de mapas, copia en Drive, trabajos de los PRG y plan de reparación.
   El mapa es inventado: solo lleva la firma. No contiene firmware de BMW. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crearMapas } = require('../escritorio/sesiones-mapas.cjs');
const { runMemoria } = require('../escritorio/ediabas-rev6.cjs');
const { claseDe } = require('../escritorio/trabajos-prg.cjs');
const { planReparacion } = require('../app/plan-reparacion.js');

function mapaInventado() {
  const b = Buffer.alloc(65536);
  b.write('430069.DAT', 0x42, 'latin1');
  return b;
}
function banco(t, opciones = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-mapas-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const drive = path.join(root, 'drive');
  fs.mkdirSync(drive);
  const datos = path.join(root, 'datos');
  return {
    drive,
    datos,
    mapas: crearMapas({
      root: datos,
      buscarDrive: () => drive,
      descargar: async () => assert.fail('sin internet'),
      runMemoria: async () => assert.fail('sin cable'),
      ...opciones,
    }),
  };
}

test('cada sesión guarda su original aparte, se copia al Drive y un archivo alterado se detecta', async (t) => {
  const { mapas, drive, datos } = banco(t);
  const a = mapas.guardar(mapaInventado(), { procedencia: 'archivo', nombre: 'a.bin', coche: 'x' });
  const b = mapas.guardar(mapaInventado(), { procedencia: 'archivo', nombre: 'a.bin', coche: 'x' });
  assert.equal(a.familia, 'MS43');
  assert.notEqual(a.sesion, b.sesion);
  assert.equal(mapas.sesiones().length, 2);
  await mapas.nube.sincronizar();
  const copiado = path.join(drive, 'TITÁN', 'Sesiones', a.sesion, 'mapa actual.bin');
  assert.ok(fs.readFileSync(copiado).equals(mapaInventado()));
  assert.equal(mapas.nube.estado().estado, 'lista');

  fs.writeFileSync(path.join(datos, 'Sesiones', a.sesion, 'mapa actual.bin'), Buffer.alloc(65536));
  assert.throws(() => mapas.archivo({ sesion: a.sesion }), /dañado/);
  assert.throws(() => mapas.abrirSesion('../../x'), /no válida/);
});
test('lo que no es un mapa no se guarda, ni de archivo ni del coche', async (t) => {
  const { mapas } = banco(t, {
    runMemoria: async (_, { trozo, veces }) => ({ exit: 0, bytes: Buffer.alloc(trozo * veces) }),
  });
  assert.throws(
    () => mapas.guardar(Buffer.alloc(1000), { procedencia: 'archivo' }),
    /No reconozco/,
  );
  await assert.rejects(mapas.leerCoche({ familia: 'MS43' }), /no son sus mapas/);
  await assert.rejects(mapas.leerCoche({ familia: 'MS45' }), /MS42 o MS43/);
  assert.deepEqual(mapas.sesiones(), []);
});
test('una lectura del coche con la suma mal no se guarda; sin cable lo dice', async (t) => {
  const mapa = mapaInventado();
  const { mapas } = banco(t, {
    runMemoria: async (_, { desde, trozo, veces }) => {
      const en = desde % 0x10000;
      return { exit: 0, bytes: mapa.subarray(en, en + trozo * veces) };
    },
  });
  await assert.rejects(mapas.leerCoche({ familia: 'MS43' }), /suma|no son sus mapas/);
  assert.deepEqual(mapas.sesiones(), []);
  const sin = banco(t, { runMemoria: async () => ({ exit: 2 }) });
  await assert.rejects(sin.mapas.leerCoche({ familia: 'MS43' }), /cable/);
});
test('el puente de memoria solo lee, con un fichero y dentro de la memoria', async () => {
  await assert.rejects(runMemoria('EWS3', { desde: 0 }), /fuera de límites/);
  await assert.rejects(runMemoria('MS430DS0', { desde: 0x80000 }), /fuera de límites/);
  await assert.rejects(runMemoria('MS430DS0', { desde: 0, trozo: 0 }), /fuera de límites/);
});

test('cada trabajo de BMW queda en su sitio: lee, mueve, ajusta, graba o no se toca', () => {
  for (const [clase, nombres] of Object.entries({
    lectura: ['IDENT', 'FS_LESEN', 'STATUS_MOTORDREHZAHL', 'STATUS_LL_ADAPTION', 'SIA_LESEN'],
    actuador: ['STEUERN_E_LUEFTER', 'START_SYSTEMCHECK_DMTL', 'TEST_DROSSELKLAPPE'],
    ajuste: ['SIA_RESET', 'LENKWINKEL_DSC_ABGLEICHEN'],
    graba: ['FS_LOESCHEN', 'ADAPT_LAMBDA_LOESCHEN', 'C_S_AUFTRAG', 'SOFTWARE_RESET'],
    protegido: [
      'ISN_LESEN',
      'ISN_SCHREIBEN',
      'C_FG_LESEN',
      'C_S_LESEN',
      'GWSZ_RESET',
      'GWSZ_OFFSET_SCHREIBEN',
      'SPEICHER_SCHREIBEN',
      'STEUERN_EWS4_SK',
      'SCHL_DATEN_LESEN',
      'PASSWORT_LESEN',
      'SEED_KEY',
    ],
  }))
    for (const n of nombres) assert.equal(claseDe(n), clase, n);
  assert.equal(claseDe('ALGO_NUEVO'), 'sin clasificar');
});
test('el plan de reparación sale de las averías leídas y sin averías no inventa pasos', () => {
  const leido = (averias) => [{ modulo: 'motor', estado: 'leído', variante: 'MS430DS0', averias }];
  const plan = planReparacion(
    leido([{ codigo: '8', texto: 'Luftmassenmesser', tipo: 'KS--> Masse o. Unterbrechung' }]),
  );
  assert.match(JSON.stringify(plan), /[Cc]audal/);
  assert.doesNotMatch(JSON.stringify(planReparacion(leido([]))), /[Cc]audal/);
});

test('MS42 no se envía al perfil de MS43 y un rechazo no diagnostica protección', async (t) => {
  let calls = 0;
  const { mapas } = banco(t, {
    runMemoria: async () => {
      calls++;
      return { exit: 0, bytes: Buffer.alloc(0), estado: 'ERROR_ECU_PARAMETER' };
    },
  });
  await assert.rejects(mapas.leerCoche({ familia: 'MS42' }), /perfil.*MS42/i);
  assert.equal(calls, 0);
  await assert.rejects(mapas.leerCoche({ familia: 'MS43' }), /parámetros.*ERROR_ECU_PARAMETER/);
  assert.equal(calls, 1);
  assert.deepEqual(mapas.sesiones(), []);
});
