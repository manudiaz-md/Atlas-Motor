'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');
const { modules, publicCatalog } = require('../escritorio/catalogo-rev6.cjs');
const { scriptLsz, runLsz } = require('../escritorio/ediabas-rev6.cjs');
const lsz = require('../escritorio/lsz-lectura.cjs');
const start = require('../app/iniciar.cjs');
const base = {
  modo: 'fisico',
  destino: 'coche',
  modulo: 'luces',
  accion: 'leer-averias',
  tension: 12.2,
  confirmado: true,
};
function reply({ variante = 'LSZ', status = 'OKAY', cero = false } = {}) {
  const filas = [
    { set: 0, campos: { OBJECT: variante + '.PRG', VARIANTE: variante } },
    {
      set: 1,
      campos: {
        JOB_STATUS: status,
        F_ZAHL: '0',
        ...Object.fromEntries(
          Array.from({ length: 8 }, (_, i) => [
            'F_ZAHL_BLOCK_' + (i + 1),
            !cero && i === 4 ? '1' : '0',
          ]),
        ),
      },
    },
  ];
  if (!cero)
    filas.push({
      set: 2,
      campos: { F_ORT_NR: '10', F_ORT_TEXT: 'Lampe', F_ART1_TEXT: 'sporadisch', F_HFK: '3' },
    });
  return {
    unit: 'd_00d0',
    job: 'FS_LESEN',
    exit: 0,
    error: 0,
    complete: true,
    rows: filas,
    statuses: [{ set: 1, valor: status }],
  };
}
function wk(runLsz) {
  return makeWorkshop({
    catalog: modules,
    runLsz,
    runCatalog: () => assert.fail('Fuera del grupo LSZ'),
    store: {
      registrar() {},
      guardarCopia: () => ({
        archivo: 'copias/Luces/copia de prueba.json',
        sha256: 'a'.repeat(64),
      }),
      verificarCopia: ({ ref }) => Boolean(ref),
    },
  });
}
test('LSZ: reintenta solo si el ECU devuelve JOB_STATUS no aceptado y para en la primera lectura válida', async () => {
  const llamados = [];
  const res = await wk(async (valor) => {
    llamados.push(valor);
    return valor === '' ? reply({ status: 'RECHAZADO' }) : reply({ variante: 'LSZ_2' });
  }).action(base);
  assert.deepEqual(llamados, ['', 'XYZ']);
  assert.equal(res.variante, 'LSZ_2');
  assert.equal(res.grupo, 'd_00d0');
  assert.equal(res.estadoLectura, 'verificada en el coche');
  assert.deepEqual(
    res.intentosAllBlocks.map((x) => [x.valor, x.estado]),
    [
      ['', 'error'],
      ['XYZ', 'correcto'],
    ],
  );
  assert.equal(res.averias[0].codigo, '10');
  assert.match(res.copia.sha256, /^[a-f0-9]{64}$/);
});
test('LSZ: enlace, seguridad, variante ajena, contadores ambiguos y trabajos extra no se reintentan', async () => {
  for (const r of [
    { exit: 6, error: 19 },
    { exit: 11, error: 19 },
    { exit: 7 },
    { ...reply(), origin: 'sintetico' },
    reply({ variante: 'GM5' }),
    reply({ variante: 'LSZ' }),
  ]) {
    if (r.unit === 'd_00d0' && r.rows?.[0]?.campos?.VARIANTE === 'LSZ')
      delete r.rows[1].campos.F_ZAHL_BLOCK_8;
    if (r.origin === 'sintetico') assert.equal(lsz.estadoFallo(r).retry, false);
    const vistos = [];
    await assert.rejects(
      wk(async (valor) => {
        vistos.push(valor);
        return r;
      }).action(base),
      (e) => e.estadoLectura === 'sin confirmar en el coche' && e.intentosAllBlocks.length === 1,
    );
    assert.deepEqual(vistos, ['']);
  }
  const w = wk(() => assert.fail('No se puede llamar al puente.'));
  for (const extra of [
    { confirmado: false },
    { destino: 'banco' },
    { modulo: 'confort' },
    { accion: 'borrar-averias' },
    { accion: 'identificar' },
    { args: 'XYZ' },
  ])
    await assert.rejects(w.action({ ...base, ...extra }));
});
test('LSZ: valida cero solo con ocho contadores coherentes; los seis candidatos tienen orden fijo', async () => {
  const r = reply({ cero: true });
  assert.deepEqual((await wk(async () => r).action(base)).averias, []);
  delete r.rows[1].campos.F_ZAHL_BLOCK_7;
  await assert.rejects(wk(async () => r).action(base));
  const list = [];
  await assert.rejects(
    wk(async (x) => {
      list.push(x);
      return reply({ status: 'NO VÁLIDO' });
    }).action(base),
    (e) => e.intentosAllBlocks.length === 6,
  );
  assert.deepEqual(list, ['', 'XYZ', 'ja', 'nein', '1', '0']);
  assert.throws(() => runLsz('../FS_LESEN'), /fuera de lista/);
  assert.match(scriptLsz, /apiGetConfig\('EcuPath'/);
  assert.match(scriptLsz, /TITAN_LSZ2_HASH/);
  assert.match(scriptLsz, /TITAN_LSZ_HASH/);
  assert.match(scriptLsz, /TITAN_LSZ_ECU/);
  assert.match(scriptLsz, /d_00d0/);
  assert.doesNotMatch(scriptLsz, /FS_LOESCHEN|CODIER|SCHREIB/);
  const fichas = ['LSZ', 'LSZ_2'].map((v) => require('../docs/fichas/' + v + '.json'));
  for (const f of fichas) {
    const job = f.trabajos.find((j) => j.nombre === 'FS_LESEN');
    assert.deepEqual(
      job.argumentos.map((j) => j.nombre),
      ['ALL_BLOCKS'],
    );
    if (job.pruebaAllBlocks) assert.deepEqual(job.pruebaAllBlocks.ordenParaEnsayoEnCoche, list);
  }
  assert.equal(
    publicCatalog()
      .find((m) => m.id === 'luces')
      .acciones.find((a) => a.id === 'leer-averias').fisico,
    true,
  );
});
test('HTTP: muestra el rango de intentos en error y nunca acepta argumentos de navegador', async (t) => {
  let count = 0;
  const server = start({
    runLsz: async (v) => {
      count++;
      return { exit: 11, error: 19 };
    },
    runCatalog: () => null,
    readState: async () => [{ k: 0, idK: 'USB-prueba' }, true],
    store: { registrar() {} },
  });
  if (!server.listening) await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const page = await (await fetch(url)).text();
  const key = page.match(/data-session="([a-f0-9]{64})"/)?.[1] ?? page.match(/[a-f0-9]{64}/)?.[0];
  const post = async (path, args) => {
    const res = await fetch(url + path, {
      method: 'POST',
      headers: { Origin: url, 'X-Session': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    return { status: res.status, ...(await res.json()) };
  };
  assert.equal((await post('/taller/accion', { ...base, ALL_BLOCKS: '1' })).status, 403);
  assert.equal(count, 0);
  const falla = await post('/taller/accion', base);
  assert.equal(falla.status, 502);
  assert.equal(count, 1);
  assert.equal(falla.estadoLectura, 'sin confirmar en el coche');
  assert.deepEqual(falla.intentosAllBlocks, [{ valor: '', estado: 'error', error: 'EDIABAS 19' }]);
});

test('LSZ: sin cable, cable ocupado o centralita muda se explican con palabras', () => {
  assert.match(lsz.estadoFallo({ exit: 2 }).error, /No se detecta el cable/);
  assert.match(lsz.estadoFallo({ exit: 3 }).error, /Otro programa/);
  assert.match(lsz.estadoFallo({ exit: 5 }).error, /no responde/);
});
