'use strict';
/* Mejoras y repositorio de MS4X. El mapa y las definiciones son inventados: no hay firmware de BMW. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crearMs4x } = require('../escritorio/ms4x.cjs');
const { MEJORAS, proponerMejoras } = require('../escritorio/mejoras-ms4x.cjs');
const { crearMapas } = require('../escritorio/sesiones-mapas.cjs');
const Checksums = require('../paginas/checksums-ms43.js');
const { crearHerramientas } = require('../ia/src/herramientas.cjs');
const M = require('../escritorio/mapas-dme.cjs');

const EJES = {
  M52TUB25: [800, 1100, 1650, 2150, 2400, 4010, 5500, 6100],
  M52TUB28: [800, 1200, 1600, 2400, 3200, 3900, 4200, 5940],
  M54B30: [800, 1200, 1600, 2400, 3200, 4000, 4050, 5940],
  raro: [800, 1200, 1600, 2400, 3200, 4000, 4050, 6000],
};
const RPM_VANOS = [
  600, 1000, 1200, 1500, 1900, 2100, 2500, 3000, 3500, 3900, 4100, 4500, 4800, 5500, 6000, 6500,
];
const AIRE_VANOS = [50, 75, 100, 125, 175, 250, 325, 400, 450, 500, 550, 600];
const CAM = ['ip_cam_sp_tco_2_ex_pl__n__maf_iv', 'ip_cam_sp_tco_2_in_pl__n__maf_iv'];
const VANOS = {
  escape: RPM_VANOS.map(() => AIRE_VANOS.map(() => 90)),
  admision: RPM_VANOS.map(() => AIRE_VANOS.map(() => 100)),
};
const DISA_323 = [1, 1, 1, 1, 1, 0, 0, 1];
const DISA_330 = [1, 1, 1, 1, 1, 1, 0, 0];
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
/* Las sumas del mapa inventado, calculadas aquí aparte. */
function cerrar(bytes, familia) {
  if (familia === 'MS43') {
    let s = 0xa5a5a5a5;
    for (const [a, z] of [
      [0x12c6, 0x1316],
      [0xeb94, 0xee16],
    ])
      for (let i = a; i < z; i += 2) s = (s + bytes.readUInt16LE(i)) >>> 0;
    bytes.writeUInt32LE(s, 0x2ffc);
  }
  const { crc, inicio } = M.CAL[familia],
    fin = familia === 'MS43' ? 0x3000 : 0x7000;
  bytes.writeUInt16LE(1, crc + 2);
  bytes.writeUInt32LE(inicio, crc + 4);
  bytes.writeUInt32LE(inicio + fin - 1, crc + 8);
  bytes.writeUInt16LE(Checksums.crc(bytes.readUInt16LE(0xc), bytes.subarray(0, fin)), crc);
  return bytes;
}
/* Un mapa vacío con la firma, el eje de la DISA y las tablas que tocan las mejoras. */
function banco(familia, version, motor, disa, { sin = [], tocar } = {}) {
  const c = M.CAL[familia];
  const bytes = Buffer.alloc(c.largo);
  bytes.write(version + '.DAT', 0x42, 'latin1');
  const eje = tabla('ldpm_n_vim_1', 0x200, 8, { bytes: 2 });
  EJES[motor].forEach((v, i) => bytes.writeUInt16LE(v, 0x200 + 2 * i));
  disa.forEach((v, i) => bytes.writeUInt8(v, 0x220 + i));
  const rpm = tabla('eje_rpm', 0x400, 16, { bytes: 2 }),
    aire = tabla('eje_aire', 0x420, 12, { bytes: 2 });
  RPM_VANOS.forEach((v, i) => bytes.writeUInt16LE(v, 0x400 + 2 * i));
  AIRE_VANOS.forEach((v, i) => bytes.writeUInt16LE(v, 0x420 + 2 * i));
  const enlace = (id) => ({ enlace: id, etiquetas: [], unidad: '' });
  const lista = [
    eje,
    rpm,
    aire,
    tabla('id_vim_fl__n_vim', 0x220, 8, { x: { enlace: 'eje', etiquetas: [], unidad: 'rpm' } }),
    tabla('c_n_max_hys', 0x230, 1),
    tabla('c_n_max_hys_max', 0x231, 1),
    tabla('c_tco_min_aj', 0x232, 1),
    tabla('c_n_min_vs_max', 0x233, 1, { a: 32 }),
    tabla('id_tco_sp_ect__n__maf_sub', 0x234, 2),
    tabla('id_tco_sp_ect_acin__n__maf_sub', 0x236, 2),
    ...(familia === 'MS43'
      ? [
          tabla('c_pvs_cor_max_rpl', 0x240, 1),
          tabla('id_tps_req_ltc_gear_mt__gear', 0x241, 6),
          tabla('lc_dhp_ltc', 0x247, 1),
          tabla('c_conf_n_hys_puc', 0x248, 1),
          ...CAM.map((n, i) =>
            tabla(n, 0x500 + 192 * i, 12, { filas: 16, x: enlace('aire'), y: enlace('rpm') }),
          ),
        ]
      : []),
  ].filter((t) => !sin.includes(t.nombre));
  bytes.set([32, 200, 6, 25, 102, 87, 102, 87], 0x230);
  bytes.set([40, 1, 1, 1, 1, 1, 1], 0x240);
  tocar?.(bytes);
  cerrar(bytes, familia);
  const def = {
    xdf: {
      base: c.inicio,
      tablas: new Map(lista.map((t) => [t.nombre, t])),
      porId: new Map([
        ['eje', eje],
        ['rpm', rpm],
        ['aire', aire],
      ]),
    },
  };
  const m = M.abrir(bytes);
  const proponer = (mapa = m, { opciones = [], vanos = true } = {}) =>
    Object.fromEntries(
      proponerMejoras({
        m: mapa,
        crearTrabajo: () => M.crearTrabajo(mapa, def),
        opciones,
        vanos,
      }).mejoras.map((x) => [x.id, x]),
    );
  return { m, def, proponer };
}

test('el 2.5 M52TU recibe la DISA y no lo que es de otros motores', () => {
  const { m, proponer } = banco('MS42', '0110C6', 'M52TUB25', DISA_323);
  const antes = Buffer.from(m.bytes);
  const p = proponer();
  assert.equal(p.disa.estado, 'recomendada');
  assert.equal(p.vanos.estado, 'no');
  assert.equal(p['pedal-directo'].estado, 'no');
  assert.ok(m.bytes.equals(antes));
  assert.ok(p.disa.avisos.every((a) => !/2\.8/.test(a)));
  // En el 2.8 el cambio lo deduce TITÁN: se ofrece, pero no se recomienda.
  const b28 = banco('MS42', '0110C6', 'M52TUB28', DISA_323).proponer().disa;
  assert.equal(b28.estado, 'opcional');
  assert.ok(b28.avisos.some((a) => /lo deduce TITÁN/.test(a)));
});
test('cada mejora enlaza la página de su familia y avisa de lo que MS4X no publica', () => {
  const en = (familia, version, motor, disa) => banco(familia, version, motor, disa).proponer();
  const a = en('MS42', '0110C6', 'M52TUB25', DISA_323),
    b = en('MS43', '430069', 'M54B30', DISA_330);
  for (const id of ['corte-seco', 'sin-limite-velocidad', 'sin-suavizado', 'motor-fresco']) {
    assert.match(a[id].fuente, /title=Siemens_MS42#/);
    assert.match(b[id].fuente, /title=Siemens_MS43#/);
  }
  assert.ok(a['corte-seco'].avisos.some((x) => /deduce TITÁN/.test(x)));
  assert.ok(b['corte-seco'].avisos.every((x) => !/deduce TITÁN/.test(x)));
  assert.equal(a['sin-limite-velocidad'].estado, 'opcional');
  assert.equal(b['sin-limite-velocidad'].estado, 'opcional');
});
test('el 3.0 M54 recibe VANOS y pedal, y la DISA no', () => {
  const { m, def, proponer } = banco('MS43', '430069', 'M54B30', [1, 1, 1, 1, 1, 1, 0, 0]);
  const p = proponer();
  assert.equal(p.vanos.estado, 'recomendada');
  assert.deepEqual(p.vanos.pedir, { rendimiento: ['vanos'] });
  assert.equal(p['pedal-directo'].estado, 'recomendada');
  assert.equal(p.disa.estado, 'no');
  // Pedirla a mano tampoco cuela.
  assert.throws(() => M.construir(m, def, null, { mejoras: ['disa'] }), /Es solo para/);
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

test('VANOS: sin motor reconocido, con otros ejes o con ejes tocados a mano no se pone', () => {
  const pedir = ({ m, def }, casillas) =>
    M.construir(m, def, null, { rendimiento: ['vanos'], ...casillas }, { vanos: VANOS });
  const raro = banco('MS43', '430069', 'raro', DISA_330);
  assert.throws(() => pedir(raro), /no reconoce el motor/);
  assert.match(raro.proponer().vanos.motivo, /no reconoce el motor/);

  for (const at of [0x400 + 8, 0x420 + 22])
    assert.throws(
      () =>
        pedir(
          banco('MS43', '430069', 'M54B30', DISA_330, { tocar: (b) => b.writeUInt16LE(1700, at) }),
        ),
      /no encaja/,
    );

  const b = banco('MS43', '430069', 'M54B30', DISA_330);
  assert.equal(pedir(b).partes[0].casillas, 384);
  assert.throws(
    () => pedir(b, { casillas: [{ tabla: 'eje_rpm', fila: 0, columna: 4, valor: 1700 }] }),
    /a mano las vueltas/,
  );
  // El eje de otro motor puesto a mano no convierte este mapa en un 3.0, ni un 3.0 en un 2.5.
  const casillas = (motor) => ({
    casillas: EJES[motor].map((valor, columna) => ({
      tabla: 'ldpm_n_vim_1',
      fila: 0,
      columna,
      valor,
    })),
  });
  assert.throws(
    () => pedir(banco('MS43', '430069', 'M52TUB25', DISA_323), casillas('M54B30')),
    /solo para el 3.0/,
  );
  assert.throws(
    () => M.construir(b.m, b.def, null, { mejoras: ['disa'], ...casillas('M52TUB25') }),
    /Es solo para/,
  );
});
test('el motivo por el que no hay VANOS es el de verdad', () => {
  const { m, proponer } = banco('MS43', '430069', 'M54B30', DISA_330);
  assert.equal(
    proponer(m, { vanos: 'No hay conexión con MS4X.' }).vanos.motivo,
    'No hay conexión con MS4X.',
  );
  assert.equal(proponer(m, { vanos: false }).vanos.estado, 'puesta');
  const v = banco('MS42', '0110C6', 'M52TUB25', DISA_323).proponer(undefined, { vanos: 'x' }).vanos;
  assert.match(v.motivo, /solo para el 3.0/);
});
test('una mejora a la que le falta una tabla no se pone a medias ni sale como puesta', () => {
  const b = banco('MS42', '0110C6', 'M52TUB25', DISA_323, { sin: ['c_n_max_hys_max'] });
  const p = b.proponer()['corte-seco'];
  assert.equal(p.estado, 'no');
  assert.match(p.motivo, /c_n_max_hys_max/);
  assert.throws(
    () => M.construir(b.m, b.def, null, { mejoras: ['corte-seco'] }),
    /le falta .*c_n_max_hys_max/,
  );
  // La tabla del cambio automático y la del embrague pueden faltar: se pone el resto y se avisa.
  const c = banco('MS43', '430069', 'M54B30', DISA_330, { sin: ['lc_dhp_ltc'] });
  const r = M.construir(c.m, c.def, null, { mejoras: ['pedal-directo'] });
  assert.equal(r.partes[0].casillas, 7);
  assert.ok(r.avisos.some((a) => /no trae el ajuste del embrague/.test(a)));
});
test('lo puesto a mano manda sobre mejoras y VANOS, y se avisa', () => {
  const { m, def } = banco('MS43', '430069', 'M54B30', DISA_330);
  const r = M.construir(
    m,
    def,
    null,
    {
      mejoras: ['pedal-directo'],
      rendimiento: ['vanos'],
      casillas: [
        { tabla: 'c_pvs_cor_max_rpl', fila: 0, columna: 0, valor: 20 },
        { tabla: CAM[0], fila: 2, columna: 3, valor: 77 },
        // También la que se deja a propósito con el valor de serie.
        { tabla: CAM[1], fila: 0, columna: 0, valor: 0 },
      ],
    },
    { vanos: VANOS },
  );
  assert.equal(r.bytes[0x240], 20);
  assert.equal(r.bytes[0x500 + 2 * 12 + 3], 77);
  assert.equal(r.bytes[0x500 + 192], 0);
  assert.equal(r.bytes[0x500], 90);
  assert.ok(r.avisos.some((a) => /«Pedal sin retardo» respeta .* 1 casilla\./.test(a)));
  assert.ok(r.avisos.some((a) => /«Medios con VANOS» respeta .* 2 casillas\./.test(a)));

  // Si todo lo que toca está puesto a mano, no tiene sentido pedirla.
  const b = banco('MS42', '0110C6', 'M52TUB25', DISA_323);
  assert.throws(
    () =>
      M.construir(b.m, b.def, null, {
        mejoras: ['disa'],
        casillas: [{ tabla: 'id_vim_fl__n_vim', fila: 0, columna: 7, valor: 1 }],
      }),
    /todo lo que toca lo has puesto tú a mano/,
  );
});
test('el petardeo y los valores de una opción de MS4X tampoco pisan lo puesto a mano', () => {
  const c = M.CAL.MS43,
    base = banco('MS43', '430069', 'M54B30', DISA_330);
  const eje = (id) => ({ enlace: id, etiquetas: [], unidad: '' });
  const añadir = (t) => base.def.xdf.tablas.set(t.nombre, t);
  for (const [i, n] of ['ip_iga_pu__n__tco', 'ip_iga_puc__n__tco'].entries())
    añadir(
      tabla(n, 0x800 + 192 * i, 12, { filas: 16, signo: true, x: eje('aire'), y: eje('rpm') }),
    );
  const p = M.construir(base.m, base.def, null, {
    petardeo: { nivel: 1 },
    casillas: [{ tabla: 'ip_iga_pu__n__tco', fila: 15, columna: 11, valor: 5 }],
  });
  assert.equal(p.bytes.readInt8(0x800 + 191), 5);
  assert.equal(p.bytes.readInt8(0x800 + 190), -6);
  assert.ok(p.avisos.some((a) => /respeta .* 1 casilla\./.test(a)));

  const entero = Buffer.alloc(c.completo);
  base.m.bytes.copy(entero, c.inicio);
  añadir(tabla('dato', 0x900 + 512, 2));
  const at = c.inicio + 0xb00;
  const ops = {
    xdf: {
      parches: [
        {
          nombre: '[PATCH] MAF Based Full Load Enrichment',
          descripcion: '',
          trozos: [
            { dir: 0x30000, largo: 2, antes: Buffer.alloc(2), despues: Buffer.from([1, 2]) },
          ],
        },
        {
          nombre: '[DATA] MAF Based FL Default Values',
          descripcion: '',
          trozos: [{ dir: at, largo: 2, antes: Buffer.alloc(2), despues: Buffer.from([7, 7]) }],
        },
      ],
    },
  };
  const r = M.construir(M.abrir(entero), base.def, ops, {
    opciones: ['plena-carga-aire'],
    casillas: [{ tabla: 'dato', fila: 0, columna: 1, valor: 9 }],
  });
  assert.deepEqual([...r.bytes.subarray(at, at + 2)], [7, 9]);
  assert.deepEqual([...r.bytes.subarray(0x30000, 0x30002)], [1, 2]);
  assert.ok(r.avisos.some((a) => /«Plena carga según el aire» respeta .* 1 casilla\./.test(a)));
  // Es la 430069, pero su programa no es el conocido: no se pueden cerrar las sumas ni guardar.
  assert.equal(M.sePuedeGuardar(r.sumas), false);
});
test('con petardeo, el consumo no promete cortar antes la gasolina', () => {
  const { m, def } = banco('MS43', '430069', 'M54B30', DISA_330);
  const con = (n, dir, mas) =>
    def.xdf.tablas.set(
      n,
      tabla(n, dir, 12, {
        filas: 16,
        x: { enlace: 'aire', etiquetas: [] },
        y: { enlace: 'rpm', etiquetas: [] },
        ...mas,
      }),
    );
  con('ip_iga_ron_98_pl_ivvt__n__maf', 0x800);
  con('ip_iga_optm_tco_2__n__maf', 0x900);
  con('ip_iga_pu__n__tco', 0xa00, { signo: true });
  con('ip_iga_puc__n__tco', 0xb00, { signo: true });
  con('ip_t_puc_deacc__n__maf_mmv', 0xc00, { a: 0.1 });
  m.bytes.fill(10, 0xc00, 0xcc0);
  const solo = M.construir(m, def, null, { rendimiento: ['consumo'] });
  assert.match(solo.partes[0].texto, /40 % antes/);
  const junto = M.construir(m, def, null, { rendimiento: ['consumo'], petardeo: { nivel: 2 } });
  assert.doesNotMatch(junto.partes[0].texto, /40 % antes/);
  assert.match(junto.partes[0].texto, /manda el petardeo/);
});
test('construir con mejoras deja el archivo nuevo con las sumas bien', () => {
  for (const [b, mejoras] of [
    [banco('MS42', '0110C6', 'M52TUB25', DISA_323), ['disa', 'motor-fresco', 'corte-seco']],
    [banco('MS43', '430069', 'M54B30', DISA_330), ['pedal-directo', 'corte-agil', 'sin-suavizado']],
  ]) {
    const r = M.construir(b.m, b.def, null, { mejoras });
    assert.deepEqual([r.sumas.correctas, r.iguales, r.partes.length], [true, false, 3]);
    assert.ok(M.sePuedeGuardar(r.sumas));
    // La suma se comprueba aparte: rehacerla sobre el resultado no cambia ni un byte.
    assert.ok(r.bytes.equals(cerrar(Buffer.from(r.bytes), b.m.familia)));
    const p = b.proponer(M.abrir(r.bytes));
    for (const id of mejoras) assert.equal(p[id].estado, 'puesta', id);
  }
});
test('en una MS43 de solo mapas también se mira la suma de monitorización', () => {
  const b = banco('MS43', '430069', 'M54B30', DISA_330);
  assert.equal(M.verificar(b.m).correcta, true);
  const malo = Buffer.from(b.m.bytes);
  malo[0x2ffc] ^= 1;
  malo.writeUInt16LE(Checksums.crc(0, malo.subarray(0, 0x3000)), M.CAL.MS43.crc);
  const m = M.abrir(malo);
  assert.deepEqual(M.verificar(m), { correcta: false, alcance: 'mapas', monitorizacion: false });
  const r = M.construir(m, b.def, null, { mejoras: ['pedal-directo'] });
  assert.equal(M.sePuedeGuardar(r.sumas), false);
  // De otra versión no se sabe la semilla: se dice.
  const otra = banco('MS43', '430066', 'M54B30', DISA_330);
  assert.match(
    M.construir(otra.m, otra.def, null, { mejoras: ['pedal-directo'] }).sumas.texto,
    /no la puede comprobar/,
  );
});
test('el tope de casillas es el mismo al construir y en el servidor MCP', () => {
  const { m, def } = banco('MS42', '0110C6', 'M52TUB25', DISA_323);
  const casillas = Array(M.MAX_CASILLAS).fill({
    tabla: 'c_n_max_hys',
    fila: 0,
    columna: 0,
    valor: 1,
  });
  assert.ok(M.construir(m, def, null, { casillas }));
  assert.throws(
    () => M.construir(m, def, null, { casillas: [...casillas, casillas[0]] }),
    new RegExp('de 1 a ' + M.MAX_CASILLAS),
  );
  for (const nombre of ['preview_map_changes', 'propose_map'])
    assert.equal(esquema(nombre).pedido.properties.casillas.maxItems, M.MAX_CASILLAS, nombre);
});
/* El esquema que de verdad enseña el servidor MCP. Los demás servicios no intervienen: cualquier
   cosa que se les pregunte al registrar las herramientas contesta una lista vacía. */
const mudo = () => new Proxy(() => [], { get: () => mudo() });
function esquema(nombre) {
  const lista = crearHerramientas({
    motor: mudo(),
    sesiones: mudo(),
    biblioteca: mudo(),
    operaciones: mudo(),
    seguridad: mudo(),
  });
  return lista.find((h) => h.name === nombre).inputSchema.properties;
}
test('el servidor MCP ofrece las luces del cuadro y las piezas con los mismos valores', () => {
  const luces = esquema('propose_map').pedido.properties.cuadroM;
  assert.deepEqual(Object.keys(luces.properties), ['rpmCambio', 'aceiteCaliente']);
  assert.equal(luces.additionalProperties, false);
  assert.deepEqual(
    [luces.properties.aceiteCaliente.minimum, luces.properties.aceiteCaliente.maximum],
    [40, 100],
  );
  for (const nombre of ['suggest_ms4x_improvements', 'preview_map_changes', 'propose_map']) {
    const p = esquema(nombre).piezas.properties;
    assert.deepEqual(Object.keys(p), Object.keys(M.PIEZAS));
    for (const k of Object.keys(p)) assert.deepEqual(p[k].enum, M.PIEZAS[k]);
  }
});

/* ---------- Lecturas enteras inventadas ---------- */
const cero = (n) => Buffer.alloc(n);
/* Una MS43 entera vacía, con los descriptores que TITÁN reconoce y sus cuatro sumas cerradas. */
const integridad = (b) =>
  Checksums.verificar(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)).comprobaciones;
const SITIOS = [
  ['Suma de monitorización de calibración', 0x72ffc, 4],
  ['Suma de monitorización de programa', 0x6fdae, 4],
  ['CRC16 de calibración', 0x73fe0, 2],
  ['CRC16 de programa', 0x6fde0, 2],
];
function cerrarEntera(b, sitios = SITIOS) {
  for (const [nombre, at, n] of sitios)
    b.writeUIntLE(Number(integridad(b).find((x) => x.nombre === nombre).calculado), at, n);
  return b;
}
function entera({ m }, conocida = true) {
  const c = M.CAL[m.familia],
    b = Buffer.alloc(c.completo);
  m.bytes.copy(b, c.inicio);
  if (m.familia !== 'MS43' || !conocida) return b;
  for (const [at, x] of Checksums.descriptores) b.write(x, at, 'hex');
  b.writeUInt32LE(0xa5a5a5a5, 0x6fdb8);
  return cerrarEntera(b);
}
const LED = [150, 160, 170, 180, 190, 205],
  ACEITE = [110, 120, 135, 150, 160, 167, 211],
  FIJOS = [9, 8, 7];
/* Mapa entero con su corte a 6.496 rpm y las opciones inventadas del cuadro M y del aviso de picado. */
function bancoCuadro(familia, version, motor, disa, conocida) {
  const b = banco(familia, version, motor, disa, { tocar: (x) => x.fill(203, 0x260, 0x266) });
  b.def.xdf.tablas.set('id_n_max_mt__gear', tabla('id_n_max_mt__gear', 0x260, 6, { a: 32 }));
  b.def.xdf.tablas.set('vigilada', tabla('vigilada', 0x12d0, 4));
  const at = M.CAL[familia].inicio + 0x1000,
    datos = Buffer.from([...LED, ...ACEITE, ...FIJOS]);
  const parche = (nombre, dir, despues) => ({
    nombre,
    descripcion: '',
    trozos: [{ dir, largo: despues.length, antes: cero(despues.length), despues }],
  });
  const ops = {
    xdf: {
      tablas: new Map([
        ['ldp_n_led', tabla('ldp_n_led', at, 6, { a: 32 })],
        ['ldp_toil_led', tabla('ldp_toil_led', at + 6, 7, { a: 0.796, b: -48 })],
      ]),
      parches: [
        parche('[PATCH] M Cluster LED Support', 0x30000, Buffer.from([1, 2])),
        parche('[DATA] M3 Cluster Default Values', at, datos),
        parche('[PATCH] DS2 Logging Feature', 0x31000, Buffer.from([3, 4])),
      ],
    },
  };
  return { ...b, ops, at, m: M.abrir(entera(b, conocida)) };
}
const CUADROS = [
  ['MS42', '0110C6', 'M52TUB25', DISA_323],
  ['MS43', '430069', 'M54B30', DISA_330],
];
test('luces del cuadro M3: se mueven juntas, en orden y sin tocar el aviso de aceite', () => {
  for (const datos of CUADROS) {
    const { m, def, ops, at } = bancoCuadro(...datos);
    const poner = (cuadroM, mas) => M.construir(m, def, ops, { cuadroM, ...mas });
    const leer = (r, a, n) => [...r.bytes.subarray(at + a, at + a + n)];
    const r = poner({ rpmCambio: 6000, aceiteCaliente: 90 });
    // 6.000 rpm no es múltiplo de 32: se queda justo por debajo.
    assert.deepEqual(
      leer(r, 0, 6),
      LED.map((x) => x + 187 - 205),
    );
    assert.deepEqual(leer(r, 6, 7), [116, 126, 141, 156, 166, 173, 211]);
    assert.deepEqual(leer(r, 13, 3), FIJOS);
    assert.deepEqual([...r.bytes.subarray(0x30000, 0x30002)], [1, 2]);
    assert.ok(r.avisos.some((a) => /solo existen en el cuadro del M3/.test(a)));
    assert.ok(M.sePuedeGuardar(r.sumas));
    if (m.familia === 'MS42') {
      assert.deepEqual([r.sumas.correctas, r.sumas.pendiente], [false, 'programa']);
      assert.match(r.sumas.texto, /MS4X Flasher/);
    } else {
      assert.equal(r.sumas.correctas, true);
      assert.ok(integridad(r.bytes).every((x) => x.coincide));
    }
    // Sin decir vueltas, lo de MS4X (6.560) se baja al corte de este mapa.
    assert.deepEqual(
      leer(poner({}), 0, 6),
      LED.map((x) => x - 2),
    );
    assert.deepEqual(leer(poner({}), 6, 7), ACEITE);
    // Pedir además la opción suelta no deshace el ajuste ni la cuenta dos veces.
    const dos = poner({ rpmCambio: 6000, aceiteCaliente: 90 }, { opciones: ['cuadro-m'] });
    assert.ok(dos.bytes.equals(r.bytes));
    assert.equal(dos.partes.length, 1);

    assert.ok(poner({ rpmCambio: 6496 }) && poner({ rpmCambio: 3000 }));
    for (const v of [6497, 2999, NaN, '6000'])
      assert.throws(() => poner({ rpmCambio: v }), /entre 3\.000 y 6\.496 rpm/);
    for (const v of [39, 101, '80'])
      assert.throws(() => poner({ aceiteCaliente: v }), /entre 40 y 100/);
    assert.throws(() => poner({ otra: 1 }), /no entiendo «otra»/);

    const menu = M.cuadroM(m, def, ops);
    assert.deepEqual(menu.rpmCambio, {
      minimo: 3008,
      maximo: 6496,
      paso: 32,
      valor: 6496,
      serie: 6560,
    });
    assert.equal(menu.aceiteCaliente.valor, 85);
    // Reabierto ya con ellas puestas, se parte de lo que lleva.
    const otra = M.cuadroM(M.abrir(r.bytes), def, ops);
    assert.deepEqual(
      [otra.puesta, otra.rpmCambio.valor, otra.aceiteCaliente.valor],
      [true, 5984, 90],
    );
  }
});
test('una MS42 entera que ya venía con el programa cambiado sigue pendiente de su suma', () => {
  const { m, def, ops } = bancoCuadro(...CUADROS[0]);
  const disa = (mapa) => M.construir(mapa, def, ops, { mejoras: ['disa'] }).sumas;
  // Sin parches no hay nada pendiente, pero tampoco se da por comprobada.
  assert.equal(disa(m).correctas, true);
  assert.equal(disa(m).programa, 'sin comprobar');
  assert.match(disa(m).texto, /TITÁN no la comprueba/);
  assert.equal(M.verificar(m).alcance, 'mapas');
  const con = M.abrir(M.construir(m, def, ops, { opciones: ['registro'] }).bytes);
  assert.deepEqual([disa(con).correctas, disa(con).pendiente], [false, 'programa']);
  assert.ok(M.sePuedeGuardar(disa(con)));
});
test('MS43: cambiar una casilla vigilada corrige también la suma de monitorización', () => {
  const { m, def, ops } = bancoCuadro(...CUADROS[1]);
  const casillas = [{ tabla: 'vigilada', fila: 0, columna: 1, valor: 77 }];
  const solo = M.abrir(m.bytes.subarray(M.CAL.MS43.inicio, M.CAL.MS43.inicio + M.CAL.MS43.largo));
  const r = M.construir(solo, def, null, { casillas });
  assert.equal(r.sumas.correctas, true);
  assert.notEqual(r.bytes.readUInt32LE(0x2ffc), solo.bytes.readUInt32LE(0x2ffc));
  assert.deepEqual(M.verificar(M.abrir(r.bytes)), { correcta: true, alcance: 'mapas' });
  // Entera: mapas y programa a la vez.
  const e = M.construir(m, def, ops, { casillas, opciones: ['registro'] });
  assert.equal(e.tocaPrograma, true);
  assert.equal(e.sumas.correctas, true);
  assert.ok(integridad(e.bytes).every((x) => x.coincide));
});
test('MS43 entera: si solo falla la monitorización se guarda la copia, pero no se proponen cambios', async (t) => {
  const { m, def, ops } = bancoCuadro(...CUADROS[1]);
  const malo = Buffer.from(m.bytes);
  malo[0x72ffc] ^= 1;
  cerrarEntera(malo, SITIOS.slice(2));
  const suma = { correcta: false, alcance: 'mapas y programa', monitorizacion: false };
  assert.deepEqual(M.verificar(M.abrir(malo)), suma);
  const r = M.construir(M.abrir(malo), def, ops, { opciones: ['registro'] });
  assert.equal(M.sePuedeGuardar(r.sumas), false);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-leer-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const leer = (bytes) =>
    crearMapas({
      root,
      buscarDrive: () => null,
      simularTramo: async (_, { desde, trozo, veces }) => ({
        exit: 0,
        bytes: bytes.subarray(desde, desde + trozo * veces),
      }),
    }).leerCoche({ familia: 'MS43', completo: true });
  assert.deepEqual((await leer(malo)).suma, suma);
  // Con un CRC mal, la lectura sí llegó con errores.
  const roto = Buffer.from(m.bytes);
  roto[0x40000] ^= 1;
  await assert.rejects(leer(roto), /llegó con errores/);
});
test('MS43 entera con un programa desconocido: lo de medir sale como «no», con el motivo', () => {
  const estado = (conocida) => {
    const { m, def, ops } = bancoCuadro(...CUADROS[1], conocida);
    const { mejoras } = proponerMejoras({
      m,
      crearTrabajo: () => M.crearTrabajo(m, def),
      opciones: M.opciones(m, ops),
      vanos: false,
    });
    return [mejoras.find((x) => x.id === 'registro'), M.cuadroM(m, def, ops)];
  };
  const [bien, luces] = estado(true);
  assert.deepEqual([bien.estado, luces.disponible], ['recomendada', true]);
  const [mal, sinLuces] = estado(false);
  assert.equal(mal.estado, 'no');
  assert.match(mal.motivo, /no conoce el programa/);
  assert.equal(sinLuces.disponible, false);
});
test('admisión del M54B30: guía con pasos y paradas, solo en el 2.5 M52TU', () => {
  const guia = ({ m, def }, piezas) =>
    proponerMejoras({
      m,
      crearTrabajo: () => M.crearTrabajo(m, def),
      opciones: [],
      vanos: false,
      piezas,
    });
  const b = banco('MS42', '0110C6', 'M52TUB25', DISA_323);
  assert.deepEqual([guia(b).admitePiezas, guia(b).guia], [true, null]);

  const { guia: g } = guia(b, { admision: 'm54b30', caudalimetro: 'serie', inyectores: 'serie' });
  assert.deepEqual(
    g.pasos.map((p) => p.paso),
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
  assert.ok(g.pasos.every((p) => p.titulo && p.texto && p.haceFalta.length && !p.bloqueado));
  assert.deepEqual(g.parar, []);
  assert.match(g.ganancia, /6-8 CV por encima de 4\.000 rpm, sin más par/);
  assert.ok(g.fuentes.some((x) => /M52TUB25_Tuning/.test(x)));

  for (const [p, re] of [
    [{ caudalimetro: 'm54b30' }, /id_maf_tab/],
    [{ inyectores: 'otros' }, /tiempo muerto/],
  ]) {
    const { guia: x } = guia(b, { admision: 'm54b30', ...p });
    assert.match(x.parar.join(), re);
    assert.deepEqual(
      [x.pasos[0].bloqueado, x.pasos.slice(1).every((q) => q.bloqueado)],
      [false, true],
    );
  }
  const m54 = guia(banco('MS43', '430069', 'M54B30', DISA_330), { admision: 'm54b30' });
  assert.deepEqual([m54.admitePiezas, m54.guia], [false, null]);
  for (const mala of [{ admision: 'turbo' }, { otra: 'serie' }, 'x', []])
    assert.throws(() => guia(b, mala), M.MapaError);
});

/* Definiciones y opciones inventadas, servidas como lo hace MS4X. */
const hex = (b) => b.toString('hex').toUpperCase();
function sitioMs4x({ m, def }) {
  const una = (t) =>
    '<XDFTABLE uniqueid="0x' +
    t.dir.toString(16) +
    '"><title>' +
    t.nombre +
    '</title>' +
    (t.x?.enlace ? '<XDFAXIS id="x"><embedinfo type="3" linkobjid="0x200" /></XDFAXIS>' : '') +
    '<XDFAXIS id="z"><EMBEDDEDDATA mmedaddress="0x' +
    t.dir.toString(16) +
    '" mmedelementsizebits="' +
    8 * t.bytes +
    '" mmedrowcount="' +
    t.filas +
    '" mmedcolcount="' +
    t.columnas +
    '" /><MATH equation="' +
    t.a +
    '*X" /></XDFAXIS></XDFTABLE>';
  const relleno = Array.from({ length: 220 }, (_, i) => tabla('t' + i, 0x2000, 1));
  const xdf = (cab, cuerpo) =>
    Buffer.from('<XDFFORMAT><XDFHEADER>' + cab + '</XDFHEADER>' + cuerpo + '</XDFFORMAT>');
  const mapas = xdf(
    '<BASEOFFSET offset="' + M.CAL[m.familia].inicio + '" subtract="0" />',
    [...def.xdf.tablas.values(), ...relleno].map(una).join(''),
  );
  const parche = (nombre, trozos) =>
    '<XDFPATCH><title>' +
    nombre +
    '</title>' +
    trozos
      .map(
        ([dir, antes, despues]) =>
          '<XDFPATCHENTRY name="" address="' +
          dir +
          '" datasize="' +
          antes.length +
          '" patchdata="' +
          hex(despues) +
          '" basedata="' +
          hex(antes) +
          '" />',
      )
      .join('') +
    '</XDFPATCH>';
  const cero = Buffer.alloc(2);
  const opciones = xdf(
    '',
    parche('[PATCH] MIL Knock Indicator', [[0x30000, cero, Buffer.from([1, 2])]]) +
      parche('[DATA] MIL Knock Indicator', [
        [M.CAL[m.familia].inicio + 0x1000, cero, Buffer.from([3, 4])],
      ]),
  );
  const nombre = 'Siemens_MS42_0110C6_Community_Patchlist_v9.9.xdf';
  return async (url) => {
    if (url.endsWith('/contents/definitions'))
      return Buffer.from(
        JSON.stringify([{ name: 'Siemens_MS42_0110C6_ENG_512K_v9.9.xdf', download_url: 'mapas' }]),
      );
    if (url === 'mapas') return mapas;
    if (url.includes('/wiki/TunerPro_')) return Buffer.from('File:' + nombre);
    if (url.includes('/wiki/File:')) return Buffer.from('/images/a/ab/' + nombre);
    if (url.includes('/images/')) return opciones;
    throw Error('sin internet');
  };
}
test('guardar: con la suma mal no se guarda; la del programa de la MS42 queda señalada', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-guardar-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const b = banco('MS42', '0110C6', 'M52TUB25', DISA_323);
  const mapas = crearMapas({ root, descargar: sitioMs4x(b), buscarDrive: () => null });
  const abrir = (bytes) => mapas.guardar(bytes, { procedencia: 'archivo' }).sesion;
  const propuestas = (sesion) => mapas.abrirSesion(sesion).propuestas;

  const malo = Buffer.from(b.m.bytes);
  malo[M.CAL.MS42.crc] ^= 1;
  const mala = abrir(malo);
  const pedido = { mejoras: ['disa'] };
  assert.equal((await mapas.probar({ sesion: mala, pedido })).sumas.correctas, false);
  await assert.rejects(mapas.proponer({ sesion: mala, pedido }), /No se ha guardado.*no cuadra/);
  assert.deepEqual(propuestas(mala), []);
  assert.deepEqual(
    fs.readdirSync(path.join(root, 'Sesiones', mala)).filter((n) => /propuesta/.test(n)),
    [],
  );

  const buena = abrir(b.m.bytes);
  const s = (await mapas.proponer({ sesion: buena, pedido })).sumas;
  assert.deepEqual([s.correctas, s.pendiente], [true, undefined]);
  assert.equal(propuestas(buena).length, 1);

  const entero = Buffer.alloc(M.CAL.MS42.completo);
  b.m.bytes.copy(entero, M.CAL.MS42.inicio);
  const completa = abrir(entero);
  const programa = { opciones: ['aviso-picado'] };
  const p = await mapas.proponer({ sesion: completa, pedido: programa });
  assert.deepEqual([p.sumas.correctas, p.sumas.pendiente], [false, 'programa']);
  assert.match(p.sumas.texto, /MS4X Flasher/);
  // Que falte cerrar el programa no tapa que el original venga mal.
  entero[M.CAL.MS42.inicio + M.CAL.MS42.crc] ^= 1;
  const rota = abrir(entero);
  await assert.rejects(mapas.proponer({ sesion: rota, pedido: programa }), /no cuadra/);

  // En la MS42 medir es opcional y avisa; sin su parte de datos, el aviso de picado no está puesto.
  const de = async (sesion) =>
    (await mapas.mejoras({ sesion })).mejoras.find((x) => x.id === 'aviso-picado');
  const m = await de(completa);
  assert.equal(m.estado, 'opcional');
  assert.ok(m.avisos.some((a) => /Cambia el programa/.test(a)));
  assert.ok(m.avisos.some((a) => /MS4X Flasher/.test(a)));
  const hecho = mapas.archivo({ sesion: completa, propuesta: p.numero });
  // Reabierta y pidiendo solo mapas, la suma del programa sigue pendiente.
  const otra = await mapas.probar({ sesion: abrir(hecho), pedido, tabla: 'ya_no_esta' });
  assert.deepEqual([otra.sumas.correctas, otra.sumas.pendiente], [false, 'programa']);
  // Una tabla que MS4X ha retirado deja sin gráfica, pero no tumba el cálculo.
  assert.equal(otra.vista, null);
  // «Más altos» con la admisión del M54B30 avisa de lo que hay que mirar antes.
  const avisa = (piezas) =>
    mapas.probar({ sesion: completa, pedido, piezas }).then((r) => r.avisos.join());
  assert.match(await avisa({ admision: 'm54b30', inyectores: 'otros' }), /Con otros inyectores/);
  assert.doesNotMatch(await avisa({ admision: 'serie' }), /inyectores/);
  assert.equal((await de(abrir(hecho))).estado, 'puesta');
  const sinDatos = Buffer.from(hecho);
  sinDatos.fill(0, M.CAL.MS42.inicio + 0x1000, M.CAL.MS42.inicio + 0x1002);
  assert.equal((await de(abrir(sinDatos))).estado, 'opcional');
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

  // Si el reloj se atrasa, lo guardado parece del futuro: se vuelve a preguntar.
  const antes = veces;
  ahora -= 30 * 86400000;
  await ms4x.repositorio();
  assert.equal(veces, antes + 1);
});
test('una lista vacía de MS4X no borra lo que ya se sabía ni se guarda', async (t) => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-ms4x-'));
  t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
  let lista = [],
    veces = 0;
  const descargar = async () => (veces++, Buffer.from(JSON.stringify(lista)));
  const ms4x = crearMs4x({ carpeta, descargar });
  const vacio = await ms4x.repositorio();
  assert.equal(vacio.conexion, false);
  assert.ok(vacio.repositorios.length > 1);
  lista = [{ name: 'ms43' }];
  assert.deepEqual(
    (await ms4x.repositorio()).repositorios.map((x) => x.nombre),
    ['ms43'],
  );
  lista = [];
  assert.equal((await ms4x.repositorio(true)).repositorios.length, 1);
  assert.equal(veces, 3);
});
