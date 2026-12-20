'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');
const { modules, physicalAction } = require('../escritorio/catalogo-rev6.cjs');
const {
  crearResolutorSimulado,
  leerGrupoSimulado,
  metaAveriasGrupo,
} = require('../escritorio/grupos-simulados.cjs');
const { demoActions } = require('../escritorio/simulacion-rev6.cjs');
const iniciar = require('../app/iniciar.cjs');

const req = (modulo, accion, modo = 'demo') => ({
  modulo,
  accion,
  modo,
  destino: 'coche',
  tension: 13,
  confirmado: true,
});
const store = () => ({
  registrar() {},
  guardarCopia(v) {
    return { archivo: 'copias/demo.json', sha256: 'simulada', modulo: v.modulo };
  },
  verificarCopia({ ref }) {
    return ref?.sha256 === 'simulada';
  },
});
const noBridge = () => assert.fail('Los grupos no pueden tocar el puente físico.');
function taller(opts = {}) {
  return makeWorkshop({ catalog: modules, store: store(), runCatalog: noBridge, ...opts });
}
test('los cuatro SGBD se resuelven desde su nombre de grupo en simulación, nunca por un nombre recibido del navegador', async () => {
  for (const [modulo, grupo, variantes] of [
    ['confort', 'd_zke_gm', ['ZKE5', 'ZKE5_S12']],
    ['luces', 'd_00d0', ['LSZ', 'LSZ_2']],
  ]) {
    for (const variante of variantes) {
      const seen = [];
      const resolve = crearResolutorSimulado({ [grupo]: variante });
      const w = taller({
        resolverGrupoSimulado: (g) => {
          seen.push(g);
          return resolve(g);
        },
      });
      const r = await w.action(req(modulo, 'identificar'));
      assert.equal(r.grupo, grupo);
      assert.equal(r.variante, variante);
      assert.equal(r.origenVariante, 'resolución por grupo simulada');
      assert.ok(seen.length >= 1);
      assert.ok(seen.every((x) => x === grupo));
      assert.equal(
        r.identidad.find((x) => x.clave === 'ID_VARIANTE')?.valor,
        { ZKE5: 'ZKE5_LOW_LIN', ZKE5_S12: 'ZKE5_HIGH' }[variante],
      );
      assert.ok(r.identidad.find((x) => x.clave === 'ID_COD_INDEX')?.valor);
      if (modulo === 'confort') {
        const f = await w.action(req(modulo, 'leer-averias'));
        assert.equal(f.variante, variante);
        assert.equal(f.averias.length, 1);
        assert.deepEqual(f.metaAverias, { semana: 5, ano: 2024 });
      } else {
        assert.ok(r.copia);
        assert.equal(r.averias.length, variante === 'LSZ' ? 0 : 1);
        const f = await w.action(req(modulo, 'leer-averias'));
        assert.equal(f.estadoLectura, 'sin confirmar en el coche');
        assert.equal(f.averias.length, variante === 'LSZ' ? 0 : 1);
        assert.ok(f.copia);
      }
    }
  }
});
test('rechaza variante ajena, huella alterada, ruta arbitraria, modo físico y escritura', async () => {
  const wiring = { confort: ['d_zke_gm', 'LSZ'], luces: ['d_00d0', 'ZKE5'] };
  for (const [k, [grupo, variante]] of Object.entries(wiring)) {
    const wrong = crearResolutorSimulado({ [grupo]: variante });
    await assert.rejects(
      taller({ resolverGrupoSimulado: wrong }).action(req(k, 'identificar')),
      /grupo simulado/,
    );
    const good = crearResolutorSimulado(),
      tampered = async (g) => ({ ...(await good(g)), huella: 'A'.repeat(64) });
    await assert.rejects(
      taller({ resolverGrupoSimulado: tampered }).action(req(k, 'identificar')),
      /grupo simulado/,
    );
    assert.equal(await good('C:\\EDIABAS\\ECU\\' + grupo + '.grp'), null);
    const fakePhysical = {
      ...modules,
      [k]: {
        ...modules[k],
        acciones: { identificar: { id: 'identificar', tipo: 'lectura', trabajo: 'IDENT' } },
      },
    };
    await assert.rejects(
      taller({ catalog: fakePhysical }).action(req(k, 'identificar', 'fisico')),
      /solo está habilitado/,
    );
    await assert.rejects(taller().action(req(k, 'borrar-averias')), /pendiente de ficha/);
    assert.throws(() => physicalAction(k, 'identificar'), /pendiente de ficha/);
  }
  assert.deepEqual(Object.keys(demoActions('confort')), ['identificar', 'leer-averias']);
  assert.deepEqual(Object.keys(demoActions('luces')), ['identificar', 'leer-averias']);
  assert.equal(
    await leerGrupoSimulado({
      modulo: modules.confort,
      accion: 'identificar',
      modo: 'fisico',
      resolver: noBridge,
    }),
    null,
  );
});
test('GM5: las fechas por semana/año se mantienen ausentes si son incompletas o incompatibles', () => {
  const datos = (...campos) => ({ rows: campos.map((c) => ({ campos: c })) });
  assert.equal(
    metaAveriasGrupo(datos({ F_LOESCHDATUM_KW: '0', F_LOESCHDATUM_JAHR: '2024' })),
    null,
  );
  assert.equal(metaAveriasGrupo(datos({ F_LOESCHDATUM_KW: '5' })), null);
  assert.equal(
    metaAveriasGrupo(
      datos({ F_LOESCHDATUM_KW: '5', F_LOESCHDATUM_JAHR: '2024' }, { F_LOESCHDATUM_JAHR: '2023' }),
    ),
    null,
  );
  assert.deepEqual(
    metaAveriasGrupo(
      datos({ F_LOESCHDATUM_KW: '05' }, { F_LOESCHDATUM_JAHR: '2024' }, { F_LOESCHDATUM_KW: '5' }),
    ),
    { semana: 5, ano: 2024 },
  );
});
test('panel HTTP: IDENT luces y lectura GM5 por su ruta habitual son simulados, el navegador no envía SGBD', async (t) => {
  const server = iniciar({ store: store(), runCatalog: noBridge, readState: noBridge });
  if (!server.listening) await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(url)).text();
  const visible = JSON.parse(/id="rev6-catalog">([^<]+)</.exec(html)[1]);
  for (const [id, permitidas] of [
    ['luces', ['identificar', 'leer-averias']],
    ['confort', ['identificar', 'leer-averias']],
  ]) {
    const acciones = visible.find((m) => m.id === id).acciones.filter((a) => a.demo);
    assert.deepEqual(
      acciones.map((a) => a.id),
      permitidas,
    );
    assert.ok(
      acciones.every(
        (a) =>
          a.demo &&
          (id === 'luces' && a.id === 'leer-averias'
            ? a.fisico && !a.soloSimulacion
            : a.soloSimulacion && a.fisico === false),
      ),
    );
  }
  const key = html.match(/data-session="([a-f0-9]{64})"/)?.[1] ?? html.match(/[a-f0-9]{64}/)?.[0];
  const post = async (data) => {
    const r = await fetch(url + '/taller/accion', {
      method: 'POST',
      headers: { Origin: url, 'X-Session': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return { status: r.status, ...(await r.json()) };
  };
  const luz = await post(req('luces', 'identificar'));
  assert.equal(luz.status, 200);
  assert.equal(luz.variante, 'LSZ');
  const gm5 = await post(req('confort', 'leer-averias'));
  assert.equal(gm5.status, 200);
  assert.deepEqual(gm5.metaAverias, { semana: 5, ano: 2024 });
  assert.equal((await post({ ...req('luces', 'identificar'), sgbd: 'LSZ_2' })).status, 400);
  for (const modulo of ['luces', 'confort']) {
    const bloqueada = await post(req(modulo, 'identificar', 'fisico'));
    assert.equal(bloqueada.status, 403);
    assert.match(bloqueada.error, /solo admiten simulación/);
  }
});
