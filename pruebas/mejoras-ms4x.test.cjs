'use strict';
/* Mejoras y repositorio de MS4X. El mapa y las definiciones son inventados: no hay firmware de BMW. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crearMs4x } = require('../escritorio/ms4x.cjs');
const { MEJORAS, proponerMejoras } = require('../escritorio/mejoras-ms4x.cjs');
const M = require('../escritorio/mapas-dme.cjs');

const EJES = {
  M52TUB25: [800, 1100, 1650, 2150, 2400, 4010, 5500, 6100],
  M54B30: [800, 1200, 1600, 2400, 3200, 4000, 4050, 5940],
};
const tabla = (nombre, dir, columnas, mas = {}) => ({
  nombre,
  descripcion: '',
  dir,
  bytes: 1,
  filas: 1,
  columnas,
  signo: false,
  a: 1,
  b: 0,
  unidad: '',
  x: null,
  y: null,
  ...mas,
});
/* Un mapa vacío con la firma, el eje de la DISA y las tablas que tocan las mejoras. */
function banco(familia, version, motor, disa) {
  const c = M.CAL[familia];
  const bytes = Buffer.alloc(c.largo);
  bytes.write(version + '.DAT', 0x42, 'latin1');
  const eje = tabla('ldpm_n_vim_1', 0x200, 8, { bytes: 2 });
  EJES[motor].forEach((v, i) => bytes.writeUInt16LE(v, 0x200 + 2 * i));
  disa.forEach((v, i) => bytes.writeUInt8(v, 0x220 + i));
  const lista = [
    eje,
    tabla('id_vim_fl__n_vim', 0x220, 8, { x: { enlace: 'eje', etiquetas: [], unidad: 'rpm' } }),
    tabla('c_n_max_hys', 0x230, 1),
    tabla('c_n_max_hys_max', 0x231, 1),
    tabla('c_tco_min_aj', 0x232, 1),
    tabla('c_n_min_vs_max', 0x233, 1, { a: 32 }),
    tabla('id_tco_sp_ect__n__maf_sub', 0x234, 2),
    ...(familia === 'MS43' ? [tabla('c_pvs_cor_max_rpl', 0x240, 1)] : []),
  ];
  bytes.set([32, 200, 6, 25, 102, 87], 0x230);
  bytes.set([40], 0x240);
  const def = {
    xdf: {
      base: c.inicio,
      tablas: new Map(lista.map((t) => [t.nombre, t])),
      porId: new Map([['eje', eje]]),
    },
  };
  const m = M.abrir(bytes);
  const proponer = (mapa = m) =>
    Object.fromEntries(
      proponerMejoras({
        m: mapa,
        crearTrabajo: () => M.crearTrabajo(mapa, def),
        opciones: [],
        vanos: true,
      }).mejoras.map((x) => [x.id, x]),
    );
  return { m, def, proponer };
}

test('el 2.5 M52TU recibe la DISA y no lo que es de otros motores', () => {
  const { m, proponer } = banco('MS42', '0110C6', 'M52TUB25', [1, 1, 1, 1, 1, 0, 0, 1]);
  const p = proponer();
  assert.equal(p.disa.estado, 'recomendada');
  assert.equal(p.vanos.estado, 'no');
  assert.equal(p['pedal-directo'].estado, 'no');
  assert.ok(m.bytes.equals(Buffer.from(m.bytes)));
});
test('el 3.0 M54 recibe VANOS y pedal, y la DISA no', () => {
  const { m, def, proponer } = banco('MS43', '430069', 'M54B30', [1, 1, 1, 1, 1, 1, 0, 0]);
  const p = proponer();
  assert.equal(p.vanos.estado, 'recomendada');
  assert.deepEqual(p.vanos.pedir, { rendimiento: ['vanos'] });
  assert.equal(p['pedal-directo'].estado, 'recomendada');
  assert.equal(p.disa.estado, 'no');
  // Pedirla a mano tampoco cuela.
  assert.throws(() => M.construir(m, def, null, { mejoras: ['disa'] }), /es solo para/);
});
test('aplicar cambia solo lo suyo, deja el original intacto y después dice que ya la lleva', () => {
  const { m, def, proponer } = banco('MS42', '0110C6', 'M52TUB25', [1, 1, 1, 1, 1, 0, 0, 1]);
  const antes = Buffer.from(m.bytes);
  const t = M.crearTrabajo(m, def);
  assert.equal(MEJORAS.disa.aplicar(t), 1);
  assert.deepEqual([...t.cambios.keys()], ['id_vim_fl__n_vim']);
  assert.deepEqual([...t.b.subarray(0x220, 0x228)], [1, 1, 1, 1, 1, 0, 0, 0]);
  assert.ok(m.bytes.equals(antes));
  assert.equal(proponer(M.abrir(t.b)).disa.estado, 'puesta');

  // El termostato solo baja: lo que ya iba más frío se queda.
  const f = M.crearTrabajo(m, def);
  MEJORAS['motor-fresco'].aplicar(f);
  assert.deepEqual([...f.b.subarray(0x234, 0x236)], [95, 87]);
});
test('una mejora desconocida o repetida se rechaza', () => {
  const { m, def } = banco('MS42', '0110C6', 'M52TUB25', [1, 1, 1, 1, 1, 0, 0, 1]);
  assert.throws(() => M.construir(m, def, null, { mejoras: ['constructor'] }), /Mejoras de MS4X/);
  assert.throws(() => M.construir(m, def, null, { mejoras: ['disa', 'disa'] }), /no válida/);
});
test('el VANOS del 3.0 no se deja poner en un mapa de otro motor', () => {
  const { m, def } = banco('MS43', '430069', 'M52TUB25', [1, 1, 1, 1, 1, 0, 0, 1]);
  assert.throws(
    () => M.construir(m, def, null, { rendimiento: ['vanos'] }, { vanos: {} }),
    /solo para el 3.0/,
  );
});

test('el repositorio se pregunta una vez al día y sin internet enseña lo último', async (t) => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-ms4x-'));
  t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
  let veces = 0,
    red = true,
    ahora = Date.parse('2026-12-25T10:00:00Z');
  const descargar = async (url) => {
    assert.match(url, /^https:\/\/api\.github\.com\/users\/ms4x-net\/repos/);
    veces++;
    if (!red) throw Error('sin internet');
    return Buffer.from(
      JSON.stringify([
        { name: 'nuevo', description: 'x', pushed_at: '2026-12-24T00:00:00Z' },
        { name: 'ms43', pushed_at: '2026-10-19T20:28:11Z' },
        { name: '../malo', pushed_at: 'x' },
      ]),
    );
  };
  const ms4x = crearMs4x({ carpeta, descargar, clock: () => ahora });
  const r = await ms4x.repositorio();
  assert.deepEqual(
    r.repositorios.map((x) => [x.nombre, x.uso]),
    [
      ['ms43', 'dentro'],
      ['nuevo', 'nuevo'],
    ],
  );
  assert.ok(r.repositorios.every((x) => x.enlace.startsWith('https://github.com/ms4x-net/')));
  await ms4x.repositorio();
  assert.equal(veces, 1);
  red = false;
  ahora += 2 * 86400000;
  const sin = await ms4x.repositorio();
  assert.equal(sin.conexion, false);
  assert.equal(sin.repositorios.length, 2);
});
