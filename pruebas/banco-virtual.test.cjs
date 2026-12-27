'use strict';
/* Banco virtual. Mapas, coches y tiradas son inventados, con un motor de parámetros conocidos: así
   se comprueba que el ajuste los recupera. No hay firmware de BMW ni datos de un coche real. */
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../escritorio/banco-virtual.cjs');
const M = require('../escritorio/mapas-dme.cjs');
const { LIMITES, analizarTirada } = require('../escritorio/analisis-tiradas.cjs');
const Checksums = require('../paginas/checksums-ms43.js');

const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  IGA91 = 'ip_iga_ron_91_pl_ivvt__n__maf',
  OPTIMO = 'ip_iga_optm_tco_2__n__maf';
const RPM = [1500, 2500, 3500, 4500, 5500, 6500],
  AIRE = [200, 300, 400, 500, 600];
const FICHA = {
  motor: 'M52B25TU',
  familia: 'MS42',
  piezas: [{ tipo: 'admision-m54b30' }],
  cambio: 'manual',
  gasolina: 98,
  caudalimetro: 'serie',
  inyectores: 'serie',
};
const VEHICULO = {
  masaKg: 1500,
  cdA: 0.65,
  crr: 0.012,
  rendimiento: 0.9,
  rodaduraM: 1.95,
  presionKpa: 101.3,
};
const K = [0.5, 0.01, -0.012]; // Nm por mg: el motor inventado.

/* ---------- Mapa inventado ---------- */
const crudo = (grados) => Math.round((grados + 23.625) / 0.375);
function mapaInventado({ avance = 15, optimo = 24, sin = [], unidad = '°CRK', extra = [] } = {}) {
  const c = M.CAL.MS42,
    b = Buffer.alloc(c.largo);
  b.write('0110C6.DAT', 0x42, 'latin1');
  const t = (nombre, dir, filas, columnas, mas) => ({
    nombre,
    descripcion: '',
    dir,
    bytes: 1,
    filas,
    columnas,
    signo: false,
    a: 1,
    b: 0,
    unidad: '',
    x: null,
    y: null,
    ...mas,
  });
  const eje = (enlace, u) => ({ enlace, etiquetas: [], unidad: u });
  const rpm = t('ldpm_n', 0x200, 1, 6, { bytes: 2, unidad: '1/min' }),
    aire = t('ldpm_maf', 0x210, 1, 5, { bytes: 2, unidad: 'mg/stk' }),
    vim = t('ldpm_n_vim_1', 0x220, 1, 8, { bytes: 2, unidad: '1/min' });
  RPM.forEach((v, i) => b.writeUInt16LE(v, 0x200 + 2 * i));
  AIRE.forEach((v, i) => b.writeUInt16LE(v, 0x210 + 2 * i));
  [800, 1100, 1650, 2150, 2400, 4010, 5500, 6100].forEach((v, i) =>
    b.writeUInt16LE(v, 0x220 + 2 * i),
  );
  const dos = { x: eje('aire', 'mg/stk'), y: eje('rpm', '1/min') },
    chispa = { a: 0.375, b: -23.625, unidad, ...dos };
  const lista = [
    rpm,
    aire,
    vim,
    t('id_vim_fl__n_vim', 0x240, 1, 8, { x: eje('vim', '1/min') }),
    t(IGA98, 0x300, 6, 5, chispa),
    t(OPTIMO, 0x340, 6, 5, chispa),
    t(IGA91, 0x380, 6, 5, chispa),
    t('ip_iga_dif_tqr__tqd_fac', 0x3a0, 1, 5, { signo: true, unidad: '°CRK' }),
    t('ldp_tqd_fac__iga_dif_tqr', 0x3a8, 1, 5, { a: 0.01 }),
    t('ip_cam_sp_tco_2_in_fl__n', 0x3b0, 1, 6, { unidad: '°CRK', x: eje('rpm', '1/min') }),
    t('ip_cam_sp_tco_2_ex_fl__n', 0x3b8, 1, 6, {
      signo: true,
      unidad: '°CRK',
      x: eje('rpm', '1/min'),
    }),
    t('ip_ti_fl__n', 0x3c0, 1, 6, { x: eje('rpm', '1/min') }),
    t('id_n_max_mt__gear', 0x3d0, 1, 6, { a: 32, unidad: '1/min' }),
    t('id_n_max_max_mt__gear', 0x3d8, 1, 6, { a: 32, unidad: '1/min' }),
    t('ip_ti_tco_2_pl_ivvt_1__n__maf', 0x400, 6, 5, { bytes: 2, a: 0.004, unidad: 'ms', ...dos }),
    t('ip_ti_tco_2_pl_ivvt_2__n__maf', 0x440, 6, 5, { bytes: 2, a: 0.004, unidad: 'ms', ...dos }),
    ...extra.map((e) => t(e.nombre, e.dir, 1, 1, e)),
  ].filter((x) => !sin.includes(x.nombre));
  b.set([1, 1, 1, 1, 1, 0, 0, 1], 0x240);
  b.fill(crudo(avance), 0x300, 0x31e);
  b.fill(crudo(optimo), 0x340, 0x35e);
  b.fill(crudo(avance - 5), 0x380, 0x39e);
  [0, -5, -10, -20, -30].forEach((v, i) => b.writeInt8(v, 0x3a0 + i));
  b.set([100, 99, 96, 85, 68], 0x3a8);
  b.fill(100, 0x3b0, 0x3b6);
  for (let i = 0; i < 6; i++) b.writeInt8(-90, 0x3b8 + i);
  b.fill(200, 0x3d0, 0x3d6); // 6.400 rpm
  b.fill(203, 0x3d8, 0x3de);
  for (let i = 0; i < 30; i++) {
    b.writeUInt16LE(2500, 0x400 + 2 * i);
    b.writeUInt16LE(2500, 0x440 + 2 * i);
  }
  b.writeUInt16LE(1, c.crc + 2);
  b.writeUInt32LE(c.inicio, c.crc + 4);
  b.writeUInt32LE(c.inicio + 0x6fff, c.crc + 8);
  b.writeUInt16LE(Checksums.crc(b.readUInt16LE(0xc), b.subarray(0, 0x7000)), c.crc);
  const def = {
    xdf: {
      base: c.inicio,
      tablas: new Map(lista.map((x) => [x.nombre, x])),
      porId: new Map([
        ['rpm', rpm],
        ['aire', aire],
        ['vim', vim],
      ]),
    },
  };
  return { m: M.abrir(b), def };
}
const conAvance = ({ m, def }, grados, filtro = () => true) => {
  const casillas = [];
  RPM.forEach((rpm, fila) =>
    AIRE.forEach((_, columna) => {
      if (filtro(rpm)) casillas.push({ tabla: IGA98, fila, columna, valor: grados });
    }),
  );
  return M.abrir(M.construir(m, def, null, { casillas }).bytes);
};

/* ---------- Coche inventado ---------- */
function azar(semilla) {
  let s = semilla;
  return () => (s = (s * 48271) % 2147483647) / 2147483647 - 0.5;
}
const queda = (d) => {
  const g = [0, 5, 10, 20, 30],
    q = [1, 0.99, 0.96, 0.85, 0.68],
    i = Math.max(
      1,
      g.findIndex((x) => x >= Math.abs(d)),
    );
  return q[i - 1] + ((q[i] - q[i - 1]) * (Math.abs(d) - g[i - 1])) / (g[i] - g[i - 1]);
};
const RELACION = 40; // rpm por km/h
function parReal(rpm, carga, avance, k = K, optimo = 24) {
  const x = (rpm - 4000) / 1000,
    n = rpm / 1000,
    roza = ((0.97 + 0.15 * n + 0.05 * n * n) * 1e5 * 2494e-6) / (4 * Math.PI);
  return (k[0] + k[1] * x + k[2] * x * x) * carga * queda(optimo - avance) - roza;
}
/* La ecuación del coche, escrita aquí aparte: par → rpm por segundo. */
function acelera(rpm, par) {
  const v = rpm / RELACION / 3.6,
    fuerza =
      (par * ((rpm * 2 * Math.PI) / 60) * 0.9) / v -
      0.5 * (101300 / (287.05 * 293.15)) * 0.65 * v * v -
      0.012 * 1500 * 9.80665,
    masa = 1500 * (1.04 + 0.0025 * (RELACION * 1.95 * 0.06) ** 2);
  return (fuerza / masa) * 3.6 * RELACION;
}
let reloj = Date.parse('2026-05-01T10:00:00Z'),
  serie = 0;
const lee = (clave, unidad, valor) => ({ clave, etiqueta: clave, unidad, valor });
const cargaReal = (rpm) => 500 - 15 * ((rpm - 4000) / 1000) ** 2;
function prueba(
  mapa,
  avance,
  {
    tiradas = 4,
    ruido = 0.004,
    k = K,
    pica,
    lambda = 0.86,
    banda = true,
    aire = 20,
    mas = {},
  } = {},
) {
  const r = azar(1000 + ++serie),
    muestras = [];
  for (let n = 0; n < tiradas; n++) {
    reloj += 120000;
    const f = 1 + ruido * 2 * r();
    let rpm = 2400;
    for (let t = 0; rpm < 6200; t += 100) {
      const avanceReal = typeof avance === 'function' ? avance(rpm) : avance;
      const lectura = [
        lee('STAT_MOTORDREHZAHL_WERT', '1/min', rpm),
        lee('STAT_MOTORTEMPERATUR_WERT', 'Grad C', 90),
        lee('STAT_GESCHWINDIGKEIT_WERT', 'km/h', rpm / RELACION),
        lee('STAT_LAST_WERT', 'mg/Hub', cargaReal(rpm)),
        lee('STAT_PWG_WINKEL_WERT', '%', 100),
        lee('STAT_AN_LUFTTEMPERATUR_WERT', 'Grad C', aire),
        lee('lambda', 'lambda', lambda),
        ...[1, 2, 3, 4, 5, 6].map((c) => lee('picado_' + c, '°', pica?.(rpm, c) ?? 0)),
      ];
      muestras.push({ fecha: new Date(reloj + t).toISOString(), lectura });
      for (let i = 0; i < 10; i++)
        rpm += acelera(rpm, parReal(rpm, cargaReal(rpm), avanceReal, k) * f) * 0.01;
    }
    muestras.push({
      fecha: new Date(reloj + 60000).toISOString(),
      lectura: [lee('STAT_MOTORDREHZAHL_WERT', '1/min', 1500), lee('STAT_PWG_WINKEL_WERT', '%', 0)],
    });
  }
  return {
    id: 'real-' + String(serie).padStart(4, '0'),
    origen: 'REAL',
    cuenta: true,
    mapa: { sha256: mapa.sha256, propuesta: null, cambiaMezcla: false },
    condiciones: { marcha: 3, temperaturaExterior: 20, averias: 0, avisoPicado: 'apagado' },
    configuracion: { ...FICHA, huella: 'h' },
    analisis: analizarTirada(muestras, { bandaAncha: banda }),
    ...mas,
  };
}
const ahora = () => new Date(reloj + 60000).toISOString();
const calibrar = (z, pruebas, mas = {}) =>
  V.calibrarModelo({
    ficha: FICHA,
    vehiculo: VEHICULO,
    pruebas,
    mapa: z.m,
    def: z.def,
    ...mas,
  });

/* ---------- 1. Evaluar ---------- */
test('dice lo que piden las tablas y no usa la de plena carga', () => {
  const { m, def } = mapaInventado(),
    r = V.evaluarMapa({ mapa: m, def, punto: { rpm: 3000, carga: 450 } }),
    [p] = r.puntos;
  assert.equal(p.avance98, 15);
  assert.equal(p.optimo, 24);
  assert.equal(p.hastaOptimo, 9);
  assert.equal(p.vanosAdmision, 100);
  assert.equal(p.vanosEscape, -90);
  assert.equal(p.cortado, false);
  assert.deepEqual(r.cortes, { suave: 6400, duro: 6496 });
  assert.match(r.tablas.noUsadas.find((t) => t.tabla === 'ip_ti_fl__n').motivo, /no consta/);
  const t = prueba(m, 15, { tiradas: 1 }).analisis.tiradas[0];
  assert.ok(V.evaluarMapa({ mapa: m, def, tirada: t }).puntos.length >= 6);
  assert.throws(() => V.evaluarMapa({ mapa: m, def, punto: { rpm: 3000 } }), /rpm y carga/);
});
test('una tabla ausente o sin unidades se dice y no da cifras', () => {
  for (const o of [{ sin: [OPTIMO] }, { unidad: '' }]) {
    const { m, def } = mapaInventado(o),
      punto = { rpm: 3000, carga: 450 },
      r = V.evaluarMapa({ mapa: m, def, punto });
    assert.equal(r.puntos[0].optimo, null);
    assert.ok(r.tablas.noUsadas.some((t) => t.tabla === OPTIMO));
    const b = conAvance({ m, def }, 18),
      s = V.simular({ modelo: null, mapaA: m, mapaB: b, def, puntos: punto });
    assert.equal(s.estimable, false);
    assert.match(s.franjas[0].motivo, /No se puede estimar/);
  }
});

/* ---------- 2. Calibrar ---------- */
test('el ajuste recupera el motor inventado, también con ruido', () => {
  const z = mapaInventado();
  for (const ruido of [0, 0.01]) {
    const r = calibrar(z, [prueba(z.m, 15, { ruido, tiradas: 5 })]);
    assert.equal(r.estado, 'calibrado', r.motivos.join(' '));
    assert.equal(r.calidad, 'buena');
    assert.ok(r.validacion.error < 3);
    for (const f of r.franjas) {
      const x = (f.rpm - 4000) / 1000,
        de = (k) => k[0] + k[1] * x + k[2] * x * x;
      assert.ok(Math.abs(de(r.parametros.nmPorMg) / de(K) - 1) < 0.03, 'franja ' + f.rpm);
      assert.ok(f.error !== null);
    }
  }
});
test('sin tiradas, sin masa, simuladas o de otras piezas: sin calibrar y sin par', () => {
  const z = mapaInventado(),
    buena = () => prueba(z.m, 15),
    b = conAvance(z, 18);
  const casos = [
    calibrar(z, []),
    calibrar(z, [prueba(z.m, 15, { tiradas: 2 })]),
    calibrar(z, [buena()], { vehiculo: { ...VEHICULO, masaKg: undefined } }),
    calibrar(z, [{ ...buena(), origen: 'SIMULADO' }]),
    calibrar(z, [{ ...buena(), configuracion: { ...FICHA, piezas: [] } }]),
    // Con el doble de masa declarada el rendimiento no es creíble.
    calibrar(z, [buena()], { vehiculo: { ...VEHICULO, masaKg: 2900 } }),
  ];
  for (const r of casos) {
    assert.equal(r.estado, 'sin calibrar');
    assert.ok(r.motivos.length);
    assert.equal(r.parametros, null);
    const s = V.simular({
      modelo: r,
      mapaA: z.m,
      mapaB: b,
      def: z.def,
      puntos: { rpm: 3250, carga: 490 },
    });
    assert.ok(s.franjas[0].relativo.ganancia > 0);
    assert.doesNotMatch(JSON.stringify(s), /"(cv|parNm|diferenciaNm)"/);
  }
});
test('la misma tirada dos veces no cuenta doble', () => {
  const z = mapaInventado(),
    p = prueba(z.m, 15, { tiradas: 2 });
  assert.equal(calibrar(z, [p, { ...p, id: 'copia' }]).usadas.length, 2);
});

/* ---------- 3. Simular ---------- */
test('el avance da lo que dice la curva del BIN, con intervalo, y repite igual', () => {
  const z = mapaInventado(),
    modelo = calibrar(z, [prueba(z.m, 15)]),
    b = conAvance(z, 18),
    pedir = () => V.simular({ modelo, mapaA: z.m, mapaB: b, def: z.def });
  const s = pedir(),
    f = s.franjas.find((x) => x.desde === 3500),
    real = queda(6) / queda(9) - 1;
  assert.deepEqual(pedir(), s);
  assert.equal(s.tipo, 'avance');
  assert.equal(s.curvaEncendido.origen, 'BIN');
  assert.ok(Math.abs(f.relativo.ganancia - 100 * real) < 0.02);
  assert.ok(f.relativo.incertidumbre > 0);
  assert.ok(f.relativo.minimo < f.relativo.ganancia && f.relativo.ganancia < f.relativo.maximo);
  const par = parReal(3750, cargaReal(3750), 15);
  assert.ok(Math.abs(f.parNm.a / par - 1) < 0.03);
  assert.ok(f.cv.diferencia > 0 && f.cv.duda > 0);
  // Pasarse del óptimo no da par.
  const pasado = V.simular({
    modelo,
    mapaA: conAvance(z, 24),
    mapaB: conAvance(z, 30),
    def: z.def,
  });
  assert.ok(pasado.franjas.every((x) => x.relativo.ganancia < 0));
  assert.match(pasado.franjas[0].motivo, /Pasa del óptimo/);
});
test('sin la curva en el BIN usa la de reserva y lo dice', () => {
  const z = mapaInventado({ sin: ['ip_iga_dif_tqr__tqd_fac'] }),
    s = V.simular({
      modelo: null,
      mapaA: z.m,
      mapaB: conAvance(z, 18),
      def: z.def,
      puntos: { rpm: 3000, carga: 480 },
    });
  assert.equal(s.curvaEncendido.origen, 'criterio propio');
  assert.ok(s.franjas[0].relativo.incertidumbre > 0);
});
test('VANOS, DISA y gasolina salen como «no se puede estimar»', () => {
  const z = mapaInventado(),
    modelo = calibrar(z, [prueba(z.m, 15)]);
  for (const [pedido, tipo] of [
    [{ mejoras: ['disa'] }, 'disa'],
    [
      { casillas: [{ tabla: 'ip_cam_sp_tco_2_in_fl__n', fila: 0, columna: 2, valor: 104 }] },
      'vanos',
    ],
    [
      { casillas: [{ tabla: 'ip_ti_tco_2_pl_ivvt_1__n__maf', fila: 2, columna: 3, valor: 9 }] },
      'mezcla',
    ],
  ]) {
    const b = M.abrir(M.construir(z.m, z.def, null, pedido).bytes),
      s = V.simular({ modelo, mapaA: z.m, mapaB: b, def: z.def });
    assert.equal(s.tipo, tipo);
    assert.equal(s.estimable, false);
    assert.equal(s.resumen, null);
    assert.ok(s.franjas.every((f) => f.relativo === null && !f.cv && /No se puede/.test(f.motivo)));
  }
});

/* ---------- 4. Congelar, contrastar y aprender ---------- */
function ciclo(z, { sube = 6, real = sube, ruido = 0.002, pica } = {}) {
  const antes = prueba(z.m, 15, { ruido }),
    modelo = calibrar(z, [antes]),
    b = conAvance(z, 15 + sube),
    simulacion = V.simular({ modelo, mapaA: z.m, mapaB: b, def: z.def }),
    prediccion = V.congelarPrediccion({ simulacion, modelo, fecha: ahora() }),
    despues = prueba(b, 15 + real, { ruido, pica });
  return { antes, modelo, b, prediccion, despues };
}
test('una predicción buena acierta y una mala falla', () => {
  const z = mapaInventado({ avance: 6 + 9, optimo: 24 }),
    c = ciclo(z);
  const r = V.contrastar({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes });
  assert.equal(r.resultado, 'acierto', JSON.stringify(r));
  assert.ok(r.zonas.every((x) => Math.abs(x.error) < 1.5));
  // El coche real pierde par: por ejemplo, porque retira avance por su cuenta.
  const m = ciclo(z, { real: -6 }),
    f = V.contrastar({ prediccion: m.prediccion, prueba: m.despues, referencia: m.antes });
  assert.equal(f.resultado, 'fallo');
  assert.equal(f.recalibrar, true);
  assert.ok(f.zonas.some((x) => x.error < 0));
});
test('la predicción congelada no se retoca, ni vale para una prueba anterior o de otro mapa', () => {
  const z = mapaInventado(),
    c = ciclo(z),
    con = (mas) => ({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes, ...mas });
  assert.equal(c.prediccion.modelo, c.modelo.version);
  assert.equal(c.prediccion.mapaB, c.b.sha256);
  // Guardada y leída sigue siendo la misma.
  assert.doesNotThrow(() =>
    V.contrastar(con({ prediccion: JSON.parse(JSON.stringify(c.prediccion)) })),
  );
  const tocada = structuredClone(c.prediccion);
  tocada.franjas[0].ganancia += 1;
  assert.throws(() => V.contrastar(con({ prediccion: tocada })), /cambiado/);
  assert.throws(() => V.contrastar(con({ prueba: c.antes })), /no lleva el mapa/);
  const tarde = V.congelarPrediccion({
    simulacion: V.simular({ modelo: c.modelo, mapaA: z.m, mapaB: c.b, def: z.def }),
    modelo: c.modelo,
    fecha: ahora(),
  });
  assert.throws(() => V.contrastar(con({ prediccion: tarde })), /anteriores a la predicción/);
});
test('si el ruido tapa el cambio no lo da por acertado, y sin referencia no decide', () => {
  const z = mapaInventado(),
    c = ciclo(z, { sube: 0.75, ruido: 0.02 });
  const r = V.contrastar({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes });
  assert.ok(['compatible', 'sin decidir'].includes(r.resultado), r.resultado);
  const sin = V.contrastar({ prediccion: c.prediccion, prueba: c.despues });
  assert.equal(sin.resultado, 'sin decidir');
});
test('si pica más que antes es un fallo aunque corra lo previsto', () => {
  const z = mapaInventado(),
    c = ciclo(z, { pica: (rpm, n) => (rpm > 4000 && rpm < 4400 && n === 3 ? -2.5 : 0) });
  const r = V.contrastar({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes });
  assert.equal(r.resultado, 'fallo');
  assert.ok(r.picado.length);
  assert.match(r.porque, /pica más/);
});
test('la incertidumbre se estrecha solo con aciertos seguidos y se ensancha con fallos', () => {
  const z = mapaInventado(),
    contraste = (o) => {
      const c = ciclo(z, o);
      return V.contrastar({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes });
    };
  const buenos = [1, 2, 3].map(() => contraste()),
    malo = contraste({ real: -6 }),
    base = [prueba(z.m, 15)];
  const ancho = (historial) => {
    const l = calibrar(z, base, { historial }).correcciones.map((x) => x.ancho);
    return l.length ? Math.max(...l) : 1;
  };
  assert.equal(ancho(buenos.slice(0, 2)), 1);
  assert.ok(ancho(buenos) < 1);
  assert.ok(ancho([malo]) > 1);
  assert.ok(ancho([...buenos, malo]) > 1);
  // Repetir el mismo contraste no suma, y uno retocado no cuenta.
  assert.equal(ancho([buenos[0], buenos[0], buenos[0]]), 1);
  assert.equal(ancho([{ ...malo, resultado: 'acierto' }]), 1);
  const resumen = V.resumenHistorial([...buenos, malo]);
  assert.ok(resumen.some((x) => x.aciertos === 3 && x.fallos === 1 && x.tipo === 'avance'));
  assert.ok(resumen.every((x) => 'sesgo' in x && 'error' in x && /\d/.test(x.zona)));
});
test('un modelo nuevo que predice peor NO sustituye al anterior, y se explica', () => {
  const z = mapaInventado(),
    primera = prueba(z.m, 15),
    anterior = calibrar(z, [primera]);
  // Un día con las tiradas torcidas (un 6 % menos de rendimiento) y después tres normales sin usar.
  const torcida = prueba(z.m, 15, { k: K.map((x) => x * 0.94), tiradas: 4 }),
    normales = prueba(z.m, 15, { tiradas: 3 });
  const r = V.actualizarModelo({
    anterior,
    ficha: FICHA,
    vehiculo: VEHICULO,
    pruebas: [primera, torcida, normales],
    mapa: z.m,
    def: z.def,
  });
  assert.equal(r.sustituido, false);
  assert.equal(r.modelo.version, anterior.version);
  assert.deepEqual(r.modelo.parametros, anterior.parametros);
  assert.match(r.porque, /Se queda el anterior/);
  assert.ok(r.comparacion.nuevo > r.comparacion.anterior);
  // Aunque se quede, un fallo contrastado le quita confianza.
  const c = ciclo(z, { real: -6 }),
    fallo = V.contrastar({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes });
  const con = V.actualizarModelo({
    anterior,
    ficha: FICHA,
    pruebas: [primera],
    mapa: z.m,
    def: z.def,
    historial: [fallo],
  });
  assert.equal(con.sustituido, false);
  assert.ok(con.modelo.correcciones.some((x) => x.ancho > 1));
});
test('un modelo nuevo que predice mejor sí lo sustituye, con tiradas que no usó', () => {
  const z = mapaInventado(),
    torcida = prueba(z.m, 15, { k: K.map((x) => x * 0.94) }),
    anterior = calibrar(z, [torcida]),
    nuevas = prueba(z.m, 15, { tiradas: 12 });
  const r = V.actualizarModelo({
    anterior,
    ficha: FICHA,
    vehiculo: VEHICULO,
    pruebas: [torcida, nuevas],
    mapa: z.m,
    def: z.def,
  });
  assert.equal(r.sustituido, true, r.porque);
  assert.ok(r.comparacion.nuevo < r.comparacion.anterior);
  assert.equal(r.modelo.reservadas.length, LIMITES.tiradasMinimas);
  assert.ok(r.modelo.reservadas.every((t) => !r.modelo.usadas.includes(t)));
});

/* ---------- 5. Variantes ---------- */
const buscar = (z, mas = {}) => V.buscarVariantes({ mapa: z.m, def: z.def, ficha: FICHA, ...mas });
test('pasar un tope avisa con su gravedad pero no quita la variante', () => {
  const z = mapaInventado(),
    // Una tirada con calor, para que no falte ninguna medida.
    pruebas = [prueba(z.m, 15), prueba(z.m, 15, { aire: 37 })],
    r = buscar(z, { modelo: calibrar(z, pruebas), pruebas, limite: 50 });
  const de = (id) => r.variantes.find((v) => v.id === id);
  assert.equal(de('avance-medios-0.75').gravedad, 'verde', de('avance-medios-0.75').motivo);
  assert.equal(de('avance-medios-1.5').gravedad, 'ambar');
  assert.equal(de('avance-medios-3').gravedad, 'rojo');
  assert.match(de('avance-medios-3').motivo, /sobre el mapa original/);
  assert.equal(de('regimen').gravedad, 'rojo');
  for (const id of ['mezcla', 'vanos-admision-mas', 'vanos-escape-menos', 'disa', 'regimen']) {
    assert.equal(de(id).ganancia, null, id);
    assert.match(de(id).motivo, /No se puede estimar/);
  }
  assert.deepEqual(r.descartadas, []);
  for (const v of r.variantes) {
    assert.ok(['verde', 'ambar', 'rojo'].includes(v.gravedad));
    assert.ok(v.queMedir.length && v.motivo && v.pedido);
    assert.notEqual(v.tipo, 'varios');
    assert.equal(v.autorizaEscritura, false);
    // Cada pedido lo entiende el constructor de verdad y da ese mismo archivo.
    assert.equal(M.abrir(M.construir(z.m, z.def, null, v.pedido).bytes).sha256, v.mapaB);
    // Ninguna frase da nada por seguro.
    assert.doesNotMatch(v.motivo + v.titulo, /\bsegur[oa]\b|sin riesgo/i);
  }
  const puntos = r.variantes.map((v) => v.puntuacion).filter((x) => x !== null);
  assert.deepEqual(
    puntos,
    [...puntos].sort((a, b) => b - a),
  );
  assert.ok(r.variantes.at(-1).puntuacion === null);
  assert.equal(buscar(z, { limite: 2 }).variantes.length, 2);
});
test('sin ninguna prueba da tendencias, sin CV y nunca en verde', () => {
  const r = buscar(mapaInventado());
  assert.equal(r.estado, 'sin calibrar');
  assert.ok(r.variantes.some((v) => v.tipo === 'avance' && v.ganancia > 0));
  assert.ok(r.variantes.every((v) => v.cv === null && v.gravedad !== 'verde'));
});
test('picado medido, gasolina 95 o pasar del óptimo son rojo', () => {
  const z = mapaInventado(),
    pica = [prueba(z.m, 15, { pica: (rpm, n) => (rpm > 3000 && rpm < 4000 && n === 2 ? -2 : 0) })],
    r = buscar(z, { modelo: calibrar(z, pica), pruebas: pica });
  const medios = r.variantes.filter((v) => v.id.startsWith('avance-medios'));
  assert.ok(medios.length && medios.every((v) => v.gravedad === 'rojo'));
  assert.match(medios[0].motivo, /ya se midió picado/);
  const f95 = { ...FICHA, gasolina: 95 },
    r95 = V.buscarVariantes({ mapa: z.m, def: z.def, ficha: f95 });
  assert.ok(r95.variantes.filter((v) => v.tipo === 'avance').every((v) => v.gravedad === 'rojo'));
  const casillas = [{ tabla: IGA98, fila: 2, columna: 3, valor: 27 }],
    propio = buscar(z, { pedidos: [{ titulo: 'El mío', pedido: { casillas } }], limite: 50 });
  const v = propio.variantes.find((x) => x.titulo === 'El mío');
  assert.equal(v.gravedad, 'rojo');
  assert.match(v.motivo, /óptimo de BMW/);
});
test('lo que no tiene vuelta atrás se descarta de raíz', () => {
  const z = mapaInventado({
    extra: [
      { nombre: 'c_mileage_total', dir: 0x600 },
      { nombre: 'c_raro', dir: 0x601, descripcion: 'Flash counter' },
      { nombre: 'c_vin_7', dir: 0x602 },
    ],
  });
  const pedidos = ['c_mileage_total', 'c_vin_7'].map((tabla) => ({
    titulo: tabla,
    pedido: { casillas: [{ tabla, fila: 0, columna: 0, valor: 9 }] },
  }));
  const r = buscar(z, { pedidos, limite: 50 });
  assert.deepEqual(
    r.descartadas.map((d) => d.titulo),
    ['c_mileage_total', 'c_vin_7'],
  );
  assert.ok(r.variantes.every((v) => !v.id.startsWith('pedido')));
});
test('el historial cambia el orden, pero no rebaja la gravedad', () => {
  const z = mapaInventado(),
    pruebas = [prueba(z.m, 15)],
    modelo = calibrar(z, pruebas),
    antes = buscar(z, { modelo, pruebas, limite: 50 });
  const c = ciclo(z, { real: -6 }),
    fallo = V.contrastar({ prediccion: c.prediccion, prueba: c.despues, referencia: c.antes }),
    peor = buscar(z, { modelo, pruebas, historial: [fallo], limite: 50 });
  const de = (r, id) => r.variantes.find((v) => v.id === id);
  assert.ok(de(peor, 'avance-medios-1.5').puntuacion < de(antes, 'avance-medios-1.5').puntuacion);
  // Un modelo que se cree perfecto sigue sin poder rebajar un aviso.
  const crecido = {
    ...modelo,
    correcciones: ['bajos', 'medios', 'altos'].flatMap((x) =>
      [200, 400].map((carga) => ({
        clave: 'avance ' + x + ' ' + carga,
        sesgoPorGrado: 1,
        ancho: 0.6,
      })),
    ),
  };
  const r = buscar(z, { modelo: crecido, pruebas, limite: 50 });
  for (const v of r.variantes) assert.equal(v.gravedad, de(antes, v.id).gravedad, v.id);
  assert.ok(r.variantes[0].ganancia > de(antes, r.variantes[0].id).ganancia);
});
test('calcular no cambia el mapa abierto', () => {
  const z = mapaInventado(),
    copia = Buffer.from(z.m.bytes);
  buscar(z);
  assert.ok(z.m.bytes.equals(copia));
});

/* ---------- 6. Validación: incertidumbre absoluta, lanzadas y banco de potencia ---------- */
test('el par absoluto separa el margen del cambio del error del nivel, con procedencia', () => {
  const z = mapaInventado(),
    modelo = calibrar(z, [prueba(z.m, 15, { tiradas: 5 })]),
    s = V.simular({ modelo, mapaA: z.m, mapaB: conAvance(z, 18), def: z.def });
  const f = s.franjas.find((x) => x.parNm);
  assert.ok(f, 'debe haber al menos una franja con par absoluto');
  // El error del NIVEL absoluto es mayor que el ±5% de masa/pendiente/viento: suma el rozamiento.
  assert.ok(f.parNm.duda > Math.abs(f.parNm.a) * 0.05, 'el nivel incluye el rozamiento');
  // El margen del CAMBIO (ganancia) y el del NIVEL son cosas distintas.
  assert.ok('dudaNivel' in f.cv && f.cv.duda !== f.cv.dudaNivel);
  // La incertidumbre absoluta crece con las rpm (el rozamiento pesa más arriba).
  const porRpm = s.franjas
    .filter((x) => x.parNm)
    .map((x) => ({ rpm: x.rpm, rel: x.parNm.duda / Math.abs(x.parNm.a) }));
  if (porRpm.length >= 2) assert.ok(porRpm.at(-1).rel >= porRpm[0].rel - 1e-9);
  // Procedencia de la curva y del rozamiento.
  assert.equal(s.curvaEncendido.confianza, 'alta');
  assert.equal(s.curvaEncendido.contrastada, true);
  assert.ok(s.curvaEncendido.version && s.curvaEncendido.efecto);
  assert.equal(s.rozamiento.calibrado, false);
  assert.ok(s.rozamiento.faltaMedir.length && /sobreestimar/.test(s.rozamiento.sesgo));
  assert.ok(s.avisos.some((a) => /sin calibrar|falta/i.test(a)));
});
test('la curva de reserva marca la estimación como no contrastada', () => {
  const z = mapaInventado({ sin: ['ip_iga_dif_tqr__tqd_fac'] }),
    s = V.simular({
      modelo: null,
      mapaA: z.m,
      mapaB: conAvance(z, 18),
      def: z.def,
      puntos: { rpm: 3000, carga: 480 },
    });
  assert.equal(s.curvaEncendido.origen, 'criterio propio');
  assert.equal(s.curvaEncendido.confianza, 'baja');
  assert.equal(s.curvaEncendido.contrastada, false);
  assert.ok(s.avisos.some((a) => /reserva|no contrastada/i.test(a)));
});
test('congelar sella la revisión, el enlace a la anterior y las condiciones', () => {
  const z = mapaInventado(),
    modelo = calibrar(z, [prueba(z.m, 15)]),
    s = V.simular({ modelo, mapaA: z.m, mapaB: conAvance(z, 18), def: z.def });
  const uno = V.congelarPrediccion({ simulacion: s, modelo, fecha: ahora() });
  assert.equal(uno.revision, 1);
  assert.equal(uno.anterior, null);
  assert.equal(uno.fecha.slice(-1), 'Z'); // UTC
  assert.deepEqual(uno.parametros, modelo.parametros);
  const dos = V.congelarPrediccion({
    simulacion: s,
    modelo,
    fecha: ahora(),
    revision: 2,
    anterior: uno.huella,
    condiciones: { marcha: 3, pendiente: 0 },
    aceptacion: { criterio: 'dentro de banda', cobertura: 0.8 },
  });
  assert.equal(dos.revision, 2);
  assert.equal(dos.anterior, uno.huella);
  assert.equal(dos.aceptacion.cobertura, 0.8);
  assert.throws(
    () => V.congelarPrediccion({ simulacion: s, modelo, fecha: ahora(), anterior: 'xx' }),
    /anterior/,
  );
});
test('lanzadas: par a la rueda y al motor, pérdida de transmisión y pendiente', () => {
  const z = mapaInventado(),
    llano = V.estimarLanzadas({ ficha: FICHA, vehiculo: VEHICULO, pruebas: [prueba(z.m, 15)] });
  assert.equal(llano.estado, 'estimado');
  assert.equal(llano.origen, 'estimado por lanzadas');
  const f = llano.porMapa[0].franjas[0];
  assert.ok(f.rueda.nm > 0 && f.motor.nm > f.rueda.nm, 'el motor da más par que la rueda');
  assert.ok(f.perdidaTransmision.nm > 0 && f.perdidaTransmision.duda > 0);
  assert.ok(f.rueda.cv > 0 && f.motor.cv > 0 && f.rueda.duda > 0);
  assert.ok(llano.avisos.some((a) => /relativa|pérdida de transmisión/i.test(a)));
  // Una lanzada en subida infiere más par que en llano (misma aceleración).
  const subida = V.estimarLanzadas({
    ficha: FICHA,
    vehiculo: VEHICULO,
    pruebas: [
      prueba(z.m, 15, {
        mas: {
          condiciones: {
            marcha: 3,
            temperaturaExterior: 20,
            averias: 0,
            avisoPicado: 'apagado',
            pendiente: 12,
          },
        },
      }),
    ],
  });
  assert.ok(subida.porMapa[0].franjas[0].rueda.nm > f.rueda.nm, 'la subida resta par a ruedas');
});
test('lanzadas: ganancia reproducible antes → después sin dinamómetro', () => {
  const z = mapaInventado(),
    a = prueba(z.m, 15, { tiradas: 3 }),
    b = prueba(conAvance(z, 20), 20, { tiradas: 3 }),
    r = V.estimarLanzadas({
      ficha: FICHA,
      vehiculo: VEHICULO,
      pruebas: [a, b],
      antes: a.mapa.sha256,
      despues: b.mapa.sha256,
    });
  assert.ok(r.comparacion && r.comparacion.franjas.length);
  assert.ok(r.comparacion.franjas.some((x) => x.gananciaRueda !== null));
});
test('banco de potencia: importar, contrastar dentro y fuera de banda, y calibrar', () => {
  const z = mapaInventado(),
    modelo = calibrar(z, [prueba(z.m, 15, { tiradas: 5 })]),
    s = V.simular({ modelo, mapaA: z.m, mapaB: conAvance(z, 18), def: z.def }),
    franjas = s.franjas.filter((f) => f.parNm);
  assert.ok(franjas.length >= 4, 'hacen falta franjas con par para el banco');
  const puntos = franjas.map((f) => ({ rpm: f.rpm, parNm: f.parNm.a }));
  const medicion = V.validarMedicionBanco({
    lugar: 'motor',
    banco: 'Banco X',
    dudaRelativa: 0.05,
    puntos,
  });
  assert.equal(medicion.formato, 'titan-banco-virtual-dyno/1');
  assert.equal(medicion.origen, 'APORTADO');
  assert.throws(() => V.validarMedicionBanco({ lugar: 'motor', dudaRelativa: 2, puntos }), /0 y 1/);
  // Medición que coincide con la estimación: dentro de banda.
  const dentro = V.contrastarBanco({ simulacion: s, medicion, lado: 'a' });
  assert.equal(dentro.origen, 'APORTADO');
  assert.equal(dentro.aceptado, true, JSON.stringify(dentro.zonas));
  assert.equal(dentro.revisar, false);
  assert.match(dentro.huella, /^[0-9a-f]{64}$/);
  // Medición muy distinta: fuera de banda y marca revisar.
  const lejos = V.validarMedicionBanco({
    lugar: 'motor',
    dudaRelativa: 0.05,
    puntos: puntos.map((p) => ({ rpm: p.rpm, parNm: p.parNm * 1.5 })),
  });
  const fuera = V.contrastarBanco({ simulacion: s, medicion: lejos, lado: 'a' });
  assert.equal(fuera.aceptado, false);
  assert.equal(fuera.revisar, true);
  assert.ok(fuera.fueraDeBanda.length);
  // Calibración desde banco de motor: factor cerca de 1 si coincide.
  const cal = V.calibrarFriccionDesdeBanco({ simulacion: s, medicion, fisica: modelo.fisica });
  assert.ok(
    Math.abs(cal.calibracionFriccion.factor - 1) < 0.2,
    'factor ' + cal.calibracionFriccion.factor,
  );
  assert.ok(cal.calibracionFriccion.dudaRelativa >= 0.1);
  assert.throws(
    () => V.calibrarFriccionDesdeBanco({ simulacion: s, medicion: lejos, fisica: null }),
    /física|MOTOR/,
  );
});
test('banco: contrastar con la misma medición que calibró no es independiente ni se acepta', () => {
  const z = mapaInventado(),
    modelo = calibrar(z, [prueba(z.m, 15, { tiradas: 5 })]),
    s = V.simular({ modelo, mapaA: z.m, mapaB: conAvance(z, 18), def: z.def }),
    franjas = s.franjas.filter((f) => f.parNm);
  assert.ok(franjas.length >= 4);
  const puntos = franjas.map((f) => ({ rpm: f.rpm, parNm: f.parNm.a }));
  const medicion = V.validarMedicionBanco({
    lugar: 'motor',
    banco: 'Banco X',
    dudaRelativa: 0.05,
    puntos,
  });
  // Se calibra el rozamiento con esta medición y se enchufa en la física (como hace el servicio).
  const cal = V.calibrarFriccionDesdeBanco({ simulacion: s, medicion, fisica: modelo.fisica });
  assert.match(cal.calibracionFriccion.medicion, /^[0-9a-f]{64}$/);
  const fisicaCal = { ...modelo.fisica, calibracionFriccion: cal.calibracionFriccion };
  // Contraste con la MISMA medición: no vale para validar aunque caiga dentro de banda.
  const mismo = V.contrastarBanco({ simulacion: s, medicion, lado: 'a', fisica: fisicaCal });
  assert.equal(mismo.independiente, false);
  assert.equal(mismo.aceptado, false);
  assert.ok(mismo.avisos.some((a) => /misma medición|independiente/i.test(a)));
  // Contraste con una medición INDEPENDIENTE (otros puntos): sí es independiente.
  const otra = V.validarMedicionBanco({
    lugar: 'motor',
    dudaRelativa: 0.05,
    puntos: puntos.map((p) => ({ rpm: p.rpm, parNm: p.parNm })),
  });
  otra.banco = 'Banco Y';
  otra.puntos = otra.puntos.map((p) => ({ ...p, parNm: p.parNm + 0.01 }));
  const indep = V.contrastarBanco({ simulacion: s, medicion: otra, lado: 'a', fisica: fisicaCal });
  assert.equal(indep.independiente, true);
});
