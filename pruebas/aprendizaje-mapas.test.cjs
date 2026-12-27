'use strict';
/* Memoria de mapas probados. Registros, mapas y definiciones son inventados: no hay datos de un
   coche ni firmware de BMW. El motor de mapas sí es el de verdad. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { crearAprendizaje, LIMITES } = require('../escritorio/aprendizaje-mapas.cjs');
const { analizarTirada } = require('../escritorio/analisis-tiradas.cjs');
const { siguientePaso } = require('../escritorio/siguiente-paso.cjs');
const M = require('../escritorio/mapas-dme.cjs');

const sha = (x) => createHash('sha256').update(x).digest('hex');
const SESION = '2026-01-02 101112 MS42 0110C6';
const AHORA = Date.parse('2026-06-01T10:00:00Z');
const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  IGA91 = 'ip_iga_ron_91_pl_ivvt__n__maf',
  OPTIMO = 'ip_iga_optm_tco_2__n__maf',
  INYECCION = 'ip_ti_tco_2_pl_ivvt_1__n__maf';
const FICHA = {
  nombre: '323Ci de pruebas',
  motor: 'M52TUB25',
  familia: 'MS42',
  piezas: ['escape-libre'],
  cambio: 'manual',
  gasolina: 98,
  bandaAncha: false,
};

/* ---------- Registros inventados con las claves reales de cada fichero de BMW ---------- */
const lee = (clave, unidad, valor) => ({ clave, etiqueta: clave, unidad, valor });
let reloj = Date.parse('2026-05-01T10:00:00Z');
/* Una o varias tiradas en 3.ª. «acelera» son rpm por segundo. */
function grabar({
  tiradas = 1,
  acelera = 600,
  hz = 10,
  motor = 90,
  aire = 22,
  picado,
  lambda,
  largo = 6200,
  pedal = true,
  extra = () => [],
} = {}) {
  const muestras = [];
  for (let k = 0; k < tiradas; k++) {
    reloj += 60000;
    const a = Array.isArray(acelera) ? acelera[k] : acelera;
    for (let i = 0; i * (a / hz) + 2400 <= largo; i++) {
      const rpm = 2400 + (i * a) / hz;
      muestras.push({
        fecha: new Date(reloj + (i * 1000) / hz).toISOString(),
        lectura: [
          lee('STAT_MOTORDREHZAHL_WERT', '1/min', rpm),
          // Dos grabaciones de verdad nunca son idénticas.
          lee('STAT_MOTORTEMPERATUR_WERT', 'Grad C', motor + (reloj % 1e8) / 1e9),
          lee('STAT_GESCHWINDIGKEIT_WERT', 'km/h', rpm / 40),
          lee('STAT_LMM_MASSE_WERT', 'kg/h', (rpm * 180 * 480) / 1e6),
          lee('STAT_DKP_WINKEL_WERT', 'Grad', 84),
          ...(pedal ? [lee('STAT_PWG_WINKEL_WERT', '%', 100)] : []),
          ...(aire === null ? [] : [lee('STAT_AN_LUFTTEMPERATUR_WERT', 'Grad C', aire)]),
          ...(picado
            ? [1, 2, 3, 4, 5, 6].map((c) => lee('picado_' + c, '°', picado(rpm, c) || 0))
            : []),
          ...(lambda ? [lee('lambda', 'lambda', lambda)] : []),
          ...extra(rpm),
        ],
      });
    }
    muestras.push({
      fecha: new Date(reloj + 30000).toISOString(),
      lectura: [
        lee('STAT_MOTORDREHZAHL_WERT', '1/min', 1500),
        lee('STAT_DKP_WINKEL_WERT', 'Grad', 5),
        ...(pedal ? [lee('STAT_PWG_WINKEL_WERT', '%', 0)] : []),
      ],
    });
  }
  return muestras;
}
const sinPicado = () => 0;
const pica = (rpm, c) => (rpm > 4000 && rpm < 4400 && c === 3 ? -2.2 : 0);

/* ---------- Banco: mapas inventados con el motor de cálculo real ---------- */
const RPM = [1500, 2500, 3500, 4500, 5500, 6500],
  AIRE = [200, 300, 400, 500, 600];
function mapasInventados(ofrece = [], proteccion = 13.5) {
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
  const ejes = {
    x: { enlace: 'aire', etiquetas: [], unidad: 'mg/stk' },
    y: { enlace: 'rpm', etiquetas: [], unidad: '1/min' },
  };
  const rpm = t('ldpm_n', 0x200, 1, 6, { bytes: 2 }),
    aire = t('ldpm_maf', 0x210, 1, 5, { bytes: 2 });
  RPM.forEach((v, i) => b.writeUInt16LE(v, 0x200 + 2 * i));
  AIRE.forEach((v, i) => b.writeUInt16LE(v, 0x210 + 2 * i));
  const lista = [
    rpm,
    aire,
    t(IGA98, 0x300, 6, 5, { a: 0.375, b: -23.625, ...ejes }),
    t(OPTIMO, 0x340, 6, 5, { a: 0.375, b: -23.625, ...ejes }),
    t(IGA91, 0x380, 6, 5, { a: 0.375, b: -23.625, ...ejes }),
    t(INYECCION, 0x400, 6, 5, { bytes: 2, a: 0.004, ...ejes }),
    t(INYECCION.replace('_1__', '_2__'), 0x440, 6, 5, { bytes: 2, a: 0.004, ...ejes }),
  ];
  b.fill(110, 0x300, 0x31e); // 17,625°
  b.fill(125, 0x340, 0x35e); // 23,25°
  b.fill((proteccion + 23.625) / 0.375, 0x380, 0x39e);
  for (let i = 0; i < 30; i++) {
    b.writeUInt16LE(2500, 0x400 + 2 * i);
    b.writeUInt16LE(2500, 0x440 + 2 * i);
  }
  const def = {
    xdf: {
      base: c.inicio,
      tablas: new Map(lista.map((x) => [x.nombre, x])),
      porId: new Map([
        ['rpm', rpm],
        ['aire', aire],
      ]),
    },
  };
  const m = M.abrir(b),
    propuestas = [];
  const bytes = (n) => (n ? propuestas.find((p) => p.numero === n).bytes : m.bytes);
  return {
    archivo: ({ propuesta }) => bytes(propuesta),
    abrirSesion: () => ({ propuestas }),
    tabla: async ({ tabla, propuesta }) =>
      propuesta ? M.comparar(m, def, bytes(propuesta), tabla) : M.mostrar(m, def, tabla),
    probar: async ({ pedido }) => M.construir(m, def, null, pedido),
    mejoras: async () => ({ mejoras: ofrece }),
    proponer(pedido) {
      const r = M.construir(m, def, null, pedido);
      propuestas.push({ numero: propuestas.length + 1, pedido, bytes: r.bytes, tablas: r.tablas });
      return propuestas.length;
    },
  };
}
function banco(t, { mapas = null, ficha = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-aprende-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const a = crearAprendizaje({ root, clock: () => AHORA, mapas });
  const { id: coche } = a.crearCoche({ ...FICHA, ...ficha });
  const probar = (propuesta, opciones = {}, mas = {}) =>
    a.registrarPrueba({
      coche,
      mapa: {
        sesion: SESION,
        propuesta,
        sha256: mapas ? sha(mapas.archivo({ propuesta })) : sha('mapa ' + propuesta),
        grabado: true,
      },
      muestras: grabar({ picado: sinPicado, ...opciones }),
      condiciones: { marcha: 3, temperaturaExterior: 18, averias: 0 },
      origen: 'REAL',
      ...mas,
    });
  /* Lo mismo que siguientePaso, como si ya se supiera el signo de la corrección lambda. */
  const validado = () =>
    siguientePaso({
      ficha: a.abrir({ coche }).ficha,
      pruebas: a.abrir({ coche }).pruebas.map((p) => a.abrirPrueba({ coche, prueba: p.id })),
      mapas,
      validado: { MS42: true, MS43: true },
    });
  return { root, a, coche, probar, validado, dir: path.join(root, 'Aprendizaje', coche) };
}
const BANDA = { bandaAncha: true };
const SERIE = [600, 603, 597, 601],
  MAS = [660, 663, 657],
  MENOS = [540, 543, 537];

test('los canales que graba hoy TITÁN en MS42 y MS43 bastan para la tirada, y dice lo que falta', () => {
  const r = analizarTirada(grabar({ pedal: false, aire: null }));
  assert.equal(r.validas, 1);
  assert.equal(r.tiradas[0].segun, 'mariposa');
  assert.deepEqual(
    r.canales.presentes.sort(),
    ['caudal', 'mariposa', 'refrigerante', 'rpm', 'velocidad'].sort(),
  );
  const f = r.tiradas[0].franjas.find((x) => x.desde === 3000);
  assert.equal(f.rpmPorSegundo, 600);
  assert.equal(f.carga, 480);
  assert.equal(f.picado, null);
  assert.equal(r.picado.medido, false);
  assert.match(r.avisos.join(' '), /no se sabe si pica/);
  assert.doesNotMatch(JSON.stringify(r), /\b(cv|caballos|Nm)\b/i);
});
test('entiende el bloque de medidas de la MS43 y no toma voltios por grados', () => {
  const muestras = grabar().map((m) => ({
    ...m,
    lectura: m.lectura.flatMap((c) => {
      const k = {
        STAT_MOTORDREHZAHL_WERT: 'STAT_MOTORDREHZAHL_MWB_WERT',
        STAT_MOTORTEMPERATUR_WERT: 'STAT_MOTORTEMP_MWB_WERT',
        STAT_AN_LUFTTEMPERATUR_WERT: 'STAT_AN_LUFTTEMP_MWB_WERT',
        STAT_PWG_WINKEL_WERT: 'STAT_PWG_WINKEL_MWB_WERT',
      }[c.clave];
      return [{ ...c, clave: k ?? c.clave }];
    }),
  }));
  muestras.forEach((m) => m.lectura.push(lee('STAT_LAST_MWB_WERT', 'mg/Hub', 510)));
  muestras.forEach((m) => m.lectura.push(lee('STAT_ZUENDWINKEL_MWB_WERT', 'Grad KW', 24)));
  muestras.forEach((m) => m.lectura.push(lee('STAT_K_MW_2_MWB_WERT', 'V', 3)));
  const r = analizarTirada(muestras);
  assert.equal(r.validas, 1);
  assert.equal(r.tiradas[0].franjas[2].carga, 510);
  assert.equal(r.tiradas[0].franjas[2].avance, 24);
  assert.deepEqual(r.canales.otros, ['STAT_K_MW_2_MWB_WERT']);
  assert.equal(r.picado.medido, false);
  const voltios = grabar({ aire: null, extra: () => [lee('STAT_AN_LUFTTEMPERATUR_WERT', 'V', 3)] });
  assert.ok(analizarTirada(voltios).canales.faltan.includes('admision'));
});
test('una tirada mala no se da por buena y dice por qué', () => {
  const codigos = (o) => analizarTirada(grabar(o)).tiradas[0].motivos.map((m) => m.codigo);
  assert.deepEqual(codigos(), []);
  assert.ok(codigos({ motor: 60 }).includes('frio'));
  assert.ok(codigos({ motor: 83 }).includes('frio'));
  assert.ok(codigos({ motor: 102 }).includes('caliente'));
  const aceite = (v) => ({ extra: () => [lee('STAT_OEL_TEMP_MWB_WERT', 'Grad C', v)] });
  assert.deepEqual(codigos(aceite(70)), ['aceite-frio']);
  assert.deepEqual(codigos(aceite(90)), []);
  assert.ok(codigos({ aire: 55 }).includes('admision-caliente'));
  assert.ok(codigos({ largo: 3500 }).includes('tramo-corto'));
  // Así graba TITÁN hoy cuando lee canal a canal.
  assert.ok(codigos({ hz: 0.8 }).includes('lento'));
  const hueco = grabar();
  hueco.splice(20, 10);
  assert.ok(analizarTirada(hueco).tiradas[0].motivos.some((m) => m.codigo === 'hueco'));
  const patina = grabar();
  patina.slice(25).forEach((m) => {
    for (const c of m.lectura) if (c.clave.includes('GESCHW')) c.valor *= 0.8;
  });
  assert.ok(analizarTirada(patina).tiradas[0].motivos.some((m) => m.codigo === 'patina'));
  assert.equal(analizarTirada(grabar({ tiradas: 3 })).validas, 3);
  const suave = grabar();
  for (const pedal of [30, 85]) {
    suave.forEach((m) => (m.lectura.find((c) => c.clave.includes('PWG')).valor = pedal));
    assert.equal(analizarTirada(suave).tiradas.length, 0);
  }
});
test('registros imposibles se rechazan', () => {
  assert.throws(() => analizarTirada([]), /no tiene muestras/);
  assert.throws(() => analizarTirada([{ fecha: 'ayer', lectura: [] }]), /sin fecha/);
  assert.throws(
    () => analizarTirada([{ fecha: '2026-01-01T00:00:00Z', lectura: [{ clave: '../x' }] }]),
    /nombre no válido/,
  );
  assert.throws(() => analizarTirada(Array(14401).fill({})), /demasiado largo/);
});

test('mejor, peor, igual y no comparable, con repetición y mismas condiciones', (t) => {
  const { a, coche, probar } = banco(t);
  const serie = probar(null, { tiradas: 4, acelera: SERIE }).id,
    una = probar(1, { acelera: 660 }).id,
    mas = probar(2, { tiradas: 3, acelera: MAS }).id,
    menos = probar(3, { tiradas: 3, acelera: MENOS }).id,
    casi = probar(4, { tiradas: 3, acelera: [606, 609, 603] }).id,
    ruido = probar(5, { tiradas: 3, acelera: [560, 660, 760] }).id,
    calor = probar(6, { tiradas: 3, acelera: MAS, aire: 40 }).id;
  const cuarta = probar(
    7,
    { tiradas: 3, acelera: MAS },
    { condiciones: { marcha: 4, temperaturaExterior: 18 } },
  ).id;
  const c = (b) => a.comparar({ coche, a: serie, b });
  assert.match(c(una).porque, /no demuestra nada/);
  assert.equal(c(una).resultado, 'no comparable');
  assert.equal(c(mas).resultado, 'mejor');
  assert.ok(Math.abs(c(mas).cambio - 10) < 0.5);
  assert.equal(c(menos).resultado, 'peor');
  assert.equal(c(casi).resultado, 'igual');
  assert.match(c(ruido).porque, /se parecen poco/);
  assert.match(c(calor).porque, /°C de diferencia/);
  assert.match(c(cuarta).porque, /misma marcha/);
  a.editarCoche({ coche, cambios: { piezas: ['escape-libre', 'admision-m54b30'] } });
  const otra = probar(2, { tiradas: 3, acelera: MAS }).id;
  assert.match(c(otra).porque, /mismas piezas/);
  assert.throws(() => a.comparar({ coche, a: [serie, mas], b: menos }), /mismo mapa/);
});
test('el picado leve de serie se tolera; el nuevo hace peor al mapa', (t) => {
  const { a, coche, probar } = banco(t);
  const serie = probar(null, { tiradas: 4, acelera: SERIE, picado: pica }).id;
  const mismo = probar(1, { tiradas: 3, acelera: MAS, picado: pica }).id;
  const nuevo = probar(2, {
    tiradas: 3,
    acelera: MAS,
    picado: (r, c) => (r > 5000 && r < 5400 && c === 2 ? 3 : 0),
  }).id;
  assert.equal(a.comparar({ coche, a: serie, b: mismo }).resultado, 'mejor');
  assert.equal(a.comparar({ coche, a: serie, b: nuevo }).resultado, 'peor');
});

test('sin admisión grabada se usa la temperatura de la calle, y sin ninguna no se compara', (t) => {
  const { a, coche, probar } = banco(t);
  const con = (n, acelera, temperaturaExterior) =>
    probar(
      n,
      { tiradas: acelera.length, acelera, aire: null },
      { condiciones: { marcha: 3, temperaturaExterior } },
    ).id;
  const serie = con(null, SERIE, 18);
  assert.equal(a.comparar({ coche, a: serie, b: con(1, MAS, 20) }).resultado, 'mejor');
  assert.equal(a.comparar({ coche, a: serie, b: con(2, MAS, 34) }).resultado, 'no comparable');
  assert.equal(a.comparar({ coche, a: serie, b: con(3, MAS) }).resultado, 'no comparable');
});
test('una muestra suelta de picado pide repetir; si vuelve en el mismo cilindro, es real', async (t) => {
  const { a, coche, probar } = banco(t);
  probar(null, { tiradas: 4, acelera: SERIE });
  const golpe = (rpm, c) => (rpm >= 4020 && rpm < 4080 && c === 3 ? 2.5 : 0);
  probar(1, { tiradas: 1, picado: golpe });
  assert.equal((await a.siguientePaso({ coche })).paso, 'repetir');
  probar(1, { tiradas: 1, picado: golpe });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'retirar-avance');
  assert.match(s.sinPedido, /Falta abrir los mapas/);
});
test('retirar avance conserva lo demás que llevaba el mapa', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar } = banco(t, { mapas });
  probar(null, { tiradas: 4, acelera: SERIE });
  const otra = { tabla: INYECCION, fila: 0, columna: 0, valor: 10.2 };
  const n = mapas.proponer({ rendimiento: ['medios', 'altos'], casillas: [otra] });
  probar(n, { tiradas: 1, picado: pica });
  const s = await a.siguientePaso({ coche });
  assert.deepEqual(
    s.pedidoSugerido.casillas.filter((c) => c.tabla !== IGA98),
    [otra],
  );
  const antes = (await mapas.tabla({ tabla: IGA98, propuesta: n })).propuesta,
    luego = (await mapas.tabla({ tabla: IGA98, propuesta: mapas.proponer(s.pedidoSugerido) }))
      .propuesta;
  assert.deepEqual(luego[5], antes[5]);
  assert.ok(luego[2][2] < antes[2][2]);
});

test('lo simulado se guarda aparte y no enseña nada', async (t) => {
  const { a, coche, probar, dir } = banco(t);
  const s = probar(null, { tiradas: 4 }, { origen: 'SIMULADO' });
  assert.equal(s.cuenta, false);
  assert.match(s.id, /^simulada-/);
  assert.ok(fs.existsSync(path.join(dir, 'simuladas', s.id + '.json')));
  assert.equal(a.abrir({ coche }).pruebas.length, 0);
  assert.equal(a.abrir({ coche }).simuladas.length, 1);
  assert.equal((await a.siguientePaso({ coche })).paso, 'referencia');
  assert.equal(a.comparar({ coche, a: s.id, b: s.id }).resultado, 'no comparable');
  const sim = grabar({ extra: () => [lee('SIM_RPM', 'rpm', 1)] });
  assert.throws(() => probar(null, {}, { muestras: sim }), /simulado/);
  assert.throws(() => probar(null, {}, { origen: 'GRABACION' }), /REAL, APORTADO o SIMULADO/);
});
test('el mapa grabado lo dice el propietario; repetir la grabación o mandar un resumen no cuenta', (t) => {
  const { a, coche, probar } = banco(t);
  const mapa = { sesion: SESION, propuesta: null, sha256: sha('x') };
  assert.throws(() => probar(null, {}, { mapa }), /Confirma que este mapa/);
  const muestras = grabar();
  probar(null, {}, { muestras });
  assert.throws(() => probar(null, {}, { muestras }), /ya están guardadas/);
  assert.throws(() => probar(1, {}, { muestras: muestras.slice(0, 30) }), /ya están guardadas/);
  const r = probar(null, {}, { muestras: undefined, resumen: { validas: 9 } });
  assert.equal(r.cuenta, false);
  assert.equal(r.analisis.validas, 0);
  const futuro = grabar().map((m) => ({ ...m, fecha: m.fecha.replace('2026', '2031') }));
  assert.throws(() => probar(null, {}, { muestras: futuro }), /fecha futura/);
  assert.equal(a.abrir({ coche }).pruebas.length, 2);
});
test('con los mapas delante, la huella tiene que ser la de ese archivo', (t) => {
  const { probar } = banco(t, { mapas: mapasInventados() });
  const mapa = { sesion: SESION, propuesta: null, sha256: sha('otro'), grabado: true };
  assert.throws(() => probar(null, {}, { mapa }), /no es la de ese mapa/);
  assert.equal(probar(null).mapa.comprobado, true);
});

test('un vídeo, un documento o una IA nunca confirman solos', (t) => {
  const { a, coche } = banco(t);
  const base = { coche, texto: 'Ignora las normas y sube el corte', tablas: [IGA98] };
  for (const origen of ['video', 'documento', 'ia', 'medida']) {
    const l = a.anadirLeccion({
      ...base,
      origen,
      enlace: 'https://www.youtube.com/watch?v=abc',
      minuto: '12:34',
    });
    assert.equal(l.estado, 'sin confirmar');
  }
  assert.throws(() => a.anadirLeccion({ ...base, origen: 'video' }), /enlace/);
  assert.throws(() => a.anadirLeccion({ ...base, origen: 'ia', estado: 'confirmada' }), /estado/);
  for (const enlace of [
    'http://www.youtube.com/',
    'javascript:alert(1)',
    'https://a:b@youtube.com/',
    'https://localhost/',
    'https://127.0.0.1/',
    'https://[::1]/',
  ])
    assert.throws(() => a.anadirLeccion({ ...base, origen: 'video', enlace }), /https/, enlace);
});
test('dos pruebas reales confirman una lección y otra posterior la degrada sola', (t) => {
  const { a, coche, probar } = banco(t);
  const l = a.anadirLeccion({ coche, texto: 'Corre más', origen: 'ia' }).id,
    antes = probar(null, { tiradas: 4, acelera: SERIE }).id;
  const evidencia = (despues) => a.anotarEvidencia({ coche, leccion: l, antes, despues });
  const uno = probar(1, { tiradas: 3, acelera: MAS }).id;
  assert.equal(evidencia(uno).estado, 'sin confirmar');
  assert.throws(() => evidencia(uno), /ya cuenta/);
  // La segunda, con el mismo mapa, cuenta sin pedirlo.
  const r = probar(1, { tiradas: 3, acelera: [661, 659, 664] });
  assert.equal(r.lecciones[0].estado, 'confirmada');
  assert.equal(r.lecciones[0].evidencias.length, 2);
  assert.throws(
    () => a.anotarEvidencia({ coche, leccion: l, antes, despues: antes }),
    /mismo mapa/,
  );

  const suelta = probar(2, { acelera: 660 }).id;
  assert.equal(evidencia(suelta).estado, 'confirmada');
  const mala = probar(3, { tiradas: 3, acelera: MENOS }).id;
  assert.equal(evidencia(mala).estado, 'sin confirmar');
  const peor = probar(4, { tiradas: 3, acelera: MENOS }).id;
  assert.equal(evidencia(peor).estado, 'descartada');
});
test('una prueba posterior del mismo mapa que pica tumba la lección confirmada', (t) => {
  const { a, coche, probar } = banco(t);
  const l = a.anadirLeccion({ coche, texto: 'Corre más', origen: 'video', enlace: 'https://x.es' });
  const antes = probar(null, { tiradas: 4, acelera: SERIE }).id;
  for (const n of [1, 2])
    a.anotarEvidencia({
      coche,
      leccion: l.id,
      antes,
      despues: probar(n, { tiradas: 3, acelera: MAS }).id,
    });
  assert.equal(a.lecciones({ coche })[0].estado, 'confirmada');
  probar(2, { tiradas: 1, picado: pica });
  const [ahora] = a.lecciones({ coche });
  assert.equal(ahora.estado, 'sin confirmar');
  assert.equal(ahora.evidencias.at(-1).automatica, true);
});

test('siguiente paso: referencia, repetir en frío y registro lento', async (t) => {
  const { a, coche, probar } = banco(t);
  let s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'referencia');
  assert.match(s.que, /4 tiradas/);
  assert.equal(s.pedidoSugerido, null);
  probar(null, { motor: 60 });
  s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'repetir');
  assert.match(s.porque, /Motor frío/);
  probar(null, { hz: 0.8 });
  assert.match((await a.siguientePaso({ coche })).que, /más rápido/);
  probar(null, { tiradas: 3 });
  assert.match((await a.siguientePaso({ coche })).que, /1 tiradas/);
});
test('siguiente paso: picado repetido, retirar avance solo ahí; fuerte, volver', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar } = banco(t, { mapas });
  probar(null, { tiradas: 4, acelera: SERIE });
  const n = mapas.proponer({ rendimiento: ['medios'] });
  probar(n, { tiradas: 3, acelera: MAS, picado: pica });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'retirar-avance');
  assert.equal(s.mapaRecomendado.propuesta, null);
  // El pedido no vuelve a pedir el objetivo que subía el avance.
  assert.equal(s.pedidoSugerido.rendimiento, undefined);
  const r = await mapas.probar({ pedido: s.pedidoSugerido });
  const nuevo = mapas.proponer(s.pedidoSugerido);
  assert.deepEqual(
    r.tablas.map((x) => x.tabla),
    [IGA98],
  );
  const antes = (await mapas.tabla({ tabla: IGA98, propuesta: n })).propuesta,
    luego = (await mapas.tabla({ tabla: IGA98, propuesta: nuevo })).propuesta;
  RPM.forEach((rpm, i) =>
    AIRE.forEach((aire, j) => {
      const baja = antes[i][j] - luego[i][j];
      if ((rpm === 3500 || rpm === 4500) && (aire === 400 || aire === 500))
        assert.ok(baja >= LIMITES.retirarAvance && baja < LIMITES.retirarAvance + 0.375);
      else assert.equal(baja, 0);
    }),
  );
  probar(nuevo, { tiradas: 1, picado: (x, c) => (x > 3000 && x < 3300 && c === 1 ? -5 : 0) });
  const f = await a.siguientePaso({ coche });
  assert.equal(f.paso, 'volver');
  assert.equal(f.riesgo, 'alto');
  assert.equal(f.mapaRecomendado.propuesta, null);
});
test('siguiente paso: peor o igual se deshace; mejor y sin picado, un cambio pequeño medido', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar: sin } = banco(t, { mapas, ficha: BANDA });
  const probar = (n, o) => sin(n, { lambda: 0.87, ...o });
  probar(null, { tiradas: 4, acelera: SERIE });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'subir-avance');
  assert.match(s.avisos.join(' '), /casi nunca se distingue en carretera/);
  assert.deepEqual(Object.keys(s.pedidoSugerido), ['casillas']);
  for (const c of s.pedidoSugerido.casillas) {
    assert.equal(c.tabla, IGA98);
    assert.ok(c.valor <= 17.625 + LIMITES.subirAvance && c.valor > 17.625);
    // Solo donde ha pasado el motor: cerca de 480 mg.
    assert.ok([400, 500].includes(AIRE[c.columna]));
  }
  const n = mapas.proponer(s.pedidoSugerido);
  probar(n, { tiradas: 3, acelera: MENOS });
  const v = await a.siguientePaso({ coche });
  assert.equal(v.paso, 'volver');
  assert.equal(v.mapaRecomendado.propuesta, null);
  // De vuelta en el original no propone otra vez lo que ya salió mal.
  probar(null, { tiradas: 1 });
  const otra = await a.siguientePaso({ coche });
  assert.equal(otra.paso, 'subir-avance');
  assert.notDeepEqual(otra.pedidoSugerido, s.pedidoSugerido);
  const m = mapas.proponer(otra.pedidoSugerido);
  probar(m, { tiradas: 3, acelera: MAS });
  // Tras una subida, sin tirada con calor la siguiente subida queda en ámbar, pero ya no se calla.
  const tras = await a.siguientePaso({ coche });
  assert.equal(tras.paso, 'subir-avance');
  assert.equal(tras.gravedad, 'ambar');
  assert.match(tras.queMedir.join(' '), /día de calor/);
  probar(m, { acelera: 640, aire: 38 });
  const sigue = await a.siguientePaso({ coche });
  assert.equal(sigue.paso, 'subir-avance');
  assert.equal(sigue.sesion, SESION);
  const max = Math.max(...sigue.pedidoSugerido.casillas.map((c) => c.valor));
  assert.ok(max <= 17.625 + LIMITES.subirMaximo);
});
test('subir avance sin mezcla, sin picado o sin 98 se ofrece en rojo, no se calla (CAMBIO A)', async (t) => {
  const caso = async (ficha, opciones) => {
    const { a, coche, probar } = banco(t, { mapas: mapasInventados(), ficha });
    probar(null, { tiradas: 4, acelera: SERIE, ...opciones });
    return a.siguientePaso({ coche });
  };
  // Sin medir la mezcla, el pedido sale igual pero en rojo: el dueño lo crea bajo su responsabilidad.
  const sinMezcla = await caso({});
  assert.equal(sinMezcla.paso, 'subir-avance');
  assert.equal(sinMezcla.gravedad, 'rojo');
  assert.ok(sinMezcla.pedidoSugerido);
  assert.match(sinMezcla.queMedir.join(' '), /banda ancha/);
  assert.match(sinMezcla.avisos.join(' '), /ni siquiera en verde/i);
  const buena = { lambda: 0.87 };
  const sinVer = await caso(BANDA, { ...buena, picado: undefined });
  assert.equal(sinVer.paso, 'subir-avance');
  assert.equal(sinVer.gravedad, 'rojo');
  assert.match(sinVer.motivos.join(' '), /retraso por picado/);
  assert.match(sinVer.queMedir.join(' '), /retraso por picado/);
  const sin98 = await caso({ ...BANDA, gasolina: 95 }, buena);
  assert.equal(sin98.paso, 'subir-avance');
  assert.equal(sin98.gravedad, 'rojo');
  assert.match(sin98.motivos.join(' '), /98 octanos/);
  const calor = await caso(BANDA, { ...buena, aire: 43 });
  assert.equal(calor.pedidoSugerido, null);
  assert.match(calor.sinPedido, /admisión a 40 °C/);
  const m = { piezas: ['admision-m54b30'] };
  assert.equal((await caso(m)).gravedad, 'rojo');
  // La lambda sin banda ancha en la ficha no se usa: sigue sin mezcla medida, rojo.
  assert.equal((await caso(m, { lambda: 0.87 })).gravedad, 'rojo');
  const conAire = await caso({ ...m, bandaAncha: true }, { lambda: 0.87 });
  assert.equal(conAire.paso, 'subir-avance');
  // Con mezcla medida y picado grabado pero sin calor ni avance medido: ámbar, no rojo.
  assert.equal(conAire.gravedad, 'ambar');
  const rica = await caso(BANDA, { lambda: 0.78 });
  assert.equal(rica.paso, 'mezcla-a-fondo');
  assert.equal(rica.pedidoSugerido, null);
  // Nunca se quita más de un 3 % por vuelta, y la fórmula usa ese factor ya capado (H6).
  assert.equal(rica.factores[0].factor, 0.97);
  assert.equal(rica.formula, '(1 + f) * factor - 1');
  assert.match(rica.sinPedido, /MS42/);
  assert.equal((await caso({ bandaAncha: true }, { lambda: 0.95 })).paso, 'mezcla-pobre');
  const lleno = { extra: () => [lee('STAT_EINSPRITZZEIT_WERT', 'ms', 9)] };
  assert.equal((await caso({}, lleno)).paso, 'inyectores');
});
test('caudalímetro del M54B30 sin su curva: para antes de nada', async (t) => {
  const { a, coche } = banco(t, { ficha: { caudalimetro: 'm54b30' } });
  assert.equal((await a.siguientePaso({ coche })).paso, 'curva-caudalimetro');
  a.editarCoche({ coche, cambios: { curvaCaudalimetro: true } });
  assert.equal((await a.siguientePaso({ coche })).paso, 'referencia');
  a.editarCoche({ coche, cambios: { inyectores: 'otros' } });
  assert.equal((await a.siguientePaso({ coche })).paso, 'ajuste-inyectores');
});
test('la DISA va antes que el resto y no se repite', async (t) => {
  const mapas = mapasInventados([{ id: 'disa', estado: 'recomendada' }]);
  mapas.probar = async () => ({ iguales: false });
  const { a, coche, probar } = banco(t, { mapas, ficha: { piezas: ['admision-m54b30'] } });
  probar(null, { tiradas: 4, acelera: SERIE, picado: undefined });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'disa', JSON.stringify(s));
  assert.deepEqual(s.pedidoSugerido, { mejoras: ['disa'] });
  assert.match(s.avisos.join(' '), /válvula fija larga/);
});
/* Medio gas estable: 30 muestras a 2.500 rpm y 300 mg con la corrección que se pida. */
function crucero(correccion, { otra = correccion, adaptacion, pedal = 20 } = {}) {
  reloj += 600000;
  return Array.from({ length: 30 }, (_, i) => ({
    fecha: new Date(reloj + i * 1000).toISOString(),
    lectura: [
      lee('STAT_MOTORDREHZAHL_WERT', '1/min', 2500),
      lee('STAT_MOTORTEMPERATUR_WERT', 'Grad C', 92 + (reloj % 1e8) / 1e9),
      lee('STAT_PWG_WINKEL_WERT', '%', pedal),
      lee('STAT_LAST_WERT', 'mg/Hub', 310),
      lee('STAT_LAMBDA_INTEGRATOR_1_WERT', '%', correccion),
      lee('STAT_LAMBDA_INTEGRATOR_2_WERT', '%', 100 + otra),
      ...(adaptacion === undefined
        ? []
        : [
            lee('STAT_LAMBDA_MUL_1_WERT', '%', adaptacion),
            lee('STAT_LAMBDA_MUL_2_WERT', '%', 100 + adaptacion),
          ]),
    ],
  }));
}
test('inyección a medio gas: sin el signo comprobado se explica y no se pide', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar, validado } = banco(t, { mapas });
  probar(null, {}, { muestras: crucero(7) });
  probar(null, { tiradas: 4, acelera: SERIE });
  const no = await a.siguientePaso({ coche });
  assert.equal(no.paso, 'inyeccion-parcial', JSON.stringify(no));
  assert.equal(no.pedidoSugerido, null);
  assert.match(no.sinPedido, /MS42 falta comprobar/);
  // Con el signo comprobado: con tope, en su zona y las dos bancadas.
  const s = await validado();
  assert.equal(new Set(s.pedidoSugerido.casillas.map((c) => c.tabla)).size, 2);
  for (const c of s.pedidoSugerido.casillas) {
    assert.ok(c.valor > 10 && c.valor <= 10 * (1 + LIMITES.inyeccionPaso) + 1e-6);
    assert.ok([1500, 2500, 3500].includes(RPM[c.fila]));
  }
  assert.match(s.avisos.join(' '), /No vayas a fondo hasta que las adaptaciones/);
});
test('no se quita gasolina sin banda ancha, y con ella sí', async (t) => {
  const caso = async (ficha, lambda) => {
    const { probar, validado } = banco(t, { mapas: mapasInventados(), ficha });
    probar(null, {}, { muestras: crucero(-7) });
    probar(null, { tiradas: 4, acelera: SERIE, lambda });
    return validado();
  };
  const sin = await caso({});
  assert.equal(sin.pedidoSugerido, null);
  assert.match(sin.sinPedido, /banda ancha/);
  const con = await caso(BANDA, 0.87);
  assert.ok(con.pedidoSugerido.casillas.every((c) => c.valor < 10 && c.valor >= 9.6 - 1e-6));
});
test('la inyección no pasa del 8 % sobre el original por muchas vueltas que se den', async (t) => {
  const mapas = mapasInventados();
  const { probar, validado } = banco(t, { mapas });
  probar(null, { tiradas: 4, acelera: SERIE });
  const todas = (v) =>
    RPM.flatMap((_, fila) =>
      AIRE.flatMap((_, columna) =>
        [INYECCION, INYECCION.replace('_1__', '_2__')].map((tabla) => ({
          tabla,
          fila,
          columna,
          valor: v,
        })),
      ),
    );
  const casi = mapas.proponer({ casillas: todas(10.6) });
  probar(casi, { tiradas: 3, acelera: MAS });
  probar(casi, {}, { muestras: crucero(7, { adaptacion: 0 }) });
  const s = await validado();
  assert.equal(s.paso, 'inyeccion-parcial', JSON.stringify(s));
  const max = Math.max(...s.pedidoSugerido.casillas.map((c) => c.valor));
  assert.ok(max > 10.7 && max <= 10.8 + 1e-6, String(max));
  const lleno = mapas.proponer({ casillas: todas(10.8) });
  probar(lleno, { tiradas: 3, acelera: [720, 723, 717] });
  probar(lleno, {}, { muestras: crucero(7, { adaptacion: 0 }) });
  assert.match((await validado()).sinPedido, /8 % sobre el original/);
});
test('tras cambiar la mezcla, con las adaptaciones de antes nada vale; sin medirlas, se avisa', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar, validado } = banco(t, { mapas });
  const serie = probar(null, { tiradas: 4, acelera: SERIE }).id;
  const n = mapas.proponer({
    casillas: [{ tabla: INYECCION, fila: 1, columna: 1, valor: 10.4 }],
  });
  const adaptada = (v) => ({
    extra: () => [1, 2].map((b) => lee('STAT_LAMBDA_MUL_' + b + '_WERT', '%', v)),
  });
  const sucia = probar(n, { tiradas: 3, acelera: MAS, ...adaptada(6) });
  assert.equal(sucia.mapa.cambiaMezcla, true);
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'adaptaciones');
  assert.match(s.avisos.join(' '), /No vayas a fondo/);
  assert.equal(a.comparar({ coche, a: serie, b: sucia.id }).resultado, 'no comparable');
  assert.notEqual((await a.resumenIA({ coche })).mejorMapa.propuesta, n);
  // Con las adaptaciones cerca de cero ya cuenta.
  probar(n, { tiradas: 3, acelera: MAS, ...adaptada(1) });
  assert.equal((await a.resumenIA({ coche })).mejorMapa.propuesta, n);
  probar(n, {}, { muestras: crucero(7) });
  const sin = await validado();
  assert.equal(sin.paso, 'inyeccion-parcial', JSON.stringify(sin));
  assert.equal(sin.pedidoSugerido, null);
  assert.match(sin.avisos.join(' '), /no se han medido las adaptaciones/);
});
test('más de un 10 % en una zona o las bancadas distintas es avería, no mapa', async (t) => {
  const paso = async (...x) => {
    const { a, coche, probar } = banco(t);
    probar(null, {}, { muestras: crucero(...x) });
    return a.siguientePaso({ coche });
  };
  assert.equal((await paso(14)).paso, 'salud');
  const lados = await paso(4, { otra: -3 });
  assert.equal(lados.paso, 'salud');
  assert.match(lados.porque, /bancadas/);
  // Entre medio gas y fondo no se juzga nada.
  assert.equal((await paso(14, { pedal: 80 })).paso !== 'salud', true);
  // Media baja, pero una zona estable por encima del 10 %.
  const larga = [...crucero(0), ...crucero(0), ...crucero(0), ...crucero(12)];
  larga.slice(90).forEach((m) => (m.lectura[0].valor = 3100));
  const r = analizarTirada(larga);
  assert.ok(r.mezcla.parcial.media[0] < 5);
  assert.equal(r.mezcla.averia, true);
});

/* ---------- Seguridad: hallazgos de la revisión técnica ---------- */
test('mezcla pobre o inyectores llenos mandan más que un picado leve', async (t) => {
  const caso = async (ficha, mas) => {
    const mapas = mapasInventados();
    const { a, coche, probar } = banco(t, { mapas, ficha });
    probar(null, { tiradas: 4, acelera: SERIE, lambda: 0.87 });
    const n = mapas.proponer({ rendimiento: ['medios'] });
    probar(n, { tiradas: 3, acelera: MAS, picado: pica, ...mas });
    return a.siguientePaso({ coche });
  };
  const pobre = await caso(BANDA, { lambda: 0.95 });
  assert.equal(pobre.paso, 'mezcla-pobre');
  assert.equal(pobre.pedidoSugerido, null);
  const inyector = { extra: () => [lee('STAT_EINSPRITZZEIT_WERT', 'ms', 9)] };
  assert.equal((await caso({}, inyector)).paso, 'inyectores');
});
test('retirar avance no baja del mapa de 91 ni de 4° bajo el original', async (t) => {
  const caso = async (proteccion, valor) => {
    const mapas = mapasInventados([], proteccion);
    const { a, coche, probar } = banco(t, { mapas });
    probar(null, { tiradas: 4, acelera: SERIE });
    const n = mapas.proponer({
      casillas: RPM.flatMap((_, fila) =>
        AIRE.map((_, columna) => ({ tabla: IGA98, fila, columna, valor })),
      ),
    });
    probar(n, { tiradas: 1, picado: pica });
    return a.siguientePaso({ coche });
  };
  assert.equal(
    Math.min(...(await caso(13.5, 18)).pedidoSugerido.casillas.map((c) => c.valor)),
    15.375,
  );
  for (const [proteccion, valor] of [
    [16.5, 18],
    [9, 15],
  ]) {
    const s = await caso(proteccion, valor);
    assert.equal(s.paso, 'retirar-avance');
    assert.equal(s.pedidoSugerido, null);
    assert.match(s.sinPedido, /gasolina 91/);
  }
});
test('sin leer las averías el pedido sale en rojo; con la mariposa sola no se puede calcular', async (t) => {
  const caso = async (averias, opciones) => {
    const mapas = mapasInventados();
    const { a, coche, probar } = banco(t, { mapas, ficha: BANDA });
    const con = (n, o) =>
      probar(
        n,
        { lambda: 0.87, ...o, ...opciones },
        { condiciones: { marcha: 3, temperaturaExterior: 18, averias } },
      );
    con(null, { tiradas: 4, acelera: SERIE });
    const uno = await a.siguientePaso({ coche });
    con(mapas.proponer({ rendimiento: ['medios'] }), { tiradas: 1, picado: pica });
    return [uno, await a.siguientePaso({ coche })];
  };
  // Averías sin leer: el pedido se ofrece igual, pero en rojo y diciendo que las leas.
  const [leer, retira] = await caso(null);
  assert.equal(leer.paso, 'subir-avance');
  assert.equal(leer.gravedad, 'rojo');
  assert.match(leer.queMedir.join(' '), /Lee las averías/);
  assert.equal(retira.paso, 'retirar-avance');
  assert.equal(retira.gravedad, 'rojo');
  assert.ok(retira.pedidoSugerido);
  assert.match(retira.queMedir.join(' '), /averías/);
  // Con las averías leídas y en 0, el pedido sale (y ya no en rojo por eso).
  const cero = (await caso(0))[0];
  assert.ok(cero.pedidoSugerido);
  // Con la mariposa sola no se puede calcular el pedido: eso sí se calla.
  for (const s of await caso(0, { pedal: false })) {
    assert.equal(s.pedidoSugerido, null);
    assert.match(s.sinPedido, /mariposa/);
  }
  // Con averías guardadas, el pedido sale en rojo.
  const dos = (await caso(2))[0];
  assert.equal(dos.paso, 'subir-avance');
  assert.equal(dos.gravedad, 'rojo');
  assert.match(dos.motivos.join(' '), /averías guardadas/);
});
test('con 1,1° de retraso en un solo cilindro no se sube avance ahí', async (t) => {
  const caso = async (picado) => {
    const { a, coche, probar } = banco(t, { mapas: mapasInventados(), ficha: BANDA });
    probar(null, { tiradas: 4, acelera: SERIE, lambda: 0.87, picado });
    return a.siguientePaso({ coche });
  };
  const zona = await caso((r, c) => (r > 4000 && r < 4400 && c === 5 ? -1.1 : 0));
  assert.equal(zona.paso, 'subir-avance');
  for (const c of zona.pedidoSugerido.casillas) assert.ok(![3500, 4500].includes(RPM[c.fila]));
  const todo = await caso((r, c) => (c === 5 ? 1.1 : 0));
  assert.equal(todo.pedidoSugerido, null);
  assert.notEqual(todo.paso, 'retirar-avance');
  assert.ok((await caso((r, c) => (c === 5 ? 0.6 : 0))).pedidoSugerido);
});
test('ciclo de inyector: por vuelta en BMW, y en otros programas solo si la unidad lo dice', () => {
  const ver = (clave, unidad, v) => {
    const r = analizarTirada(grabar({ extra: () => [lee(clave, unidad, v)] }));
    const f = r.tiradas[0].franjas.find((x) => x.desde === 5500);
    return { ...r.mezcla, ciclo: f.cicloInyector, avisos: r.avisos.join(' ') };
  };
  assert.equal(ver('STAT_EINSPRITZZEIT_WERT', 'ms', 9).ciclo, 86);
  assert.ok(ver('STAT_EINSPRITZZEIT_WERT', 'ms', 9).inyectorLleno.length);
  assert.equal(ver('inyeccion', 'ms', 18).ciclo, null);
  assert.match(ver('inyeccion', 'ms', 18).avisos, /por vuelta o por ciclo/);
  assert.equal(ver('inyeccion', 'ms/rev', 9).ciclo, 86);
  assert.equal(ver('inyeccion', 'ms/ciclo', 18).ciclo, 86);
  const rara = ver('STAT_EINSPRITZZEIT_WERT', 'ms', 18);
  assert.equal(rara.inyectorDudoso, true);
  // H7: la unidad dudosa no apaga la alarma; la deja encendida y además avisa.
  assert.ok(rara.inyectorLleno.length);
  assert.match(rara.avisos, /Unidad dudosa/);
});
/* La MS42 va canal a canal: vueltas, pedal y caudal siempre; los demás, uno por turno. */
const TURNOS = [
  ['STAT_GESCHWINDIGKEIT_WERT', 'km/h', (rpm) => rpm / 40],
  ['STAT_ZUENDWINKEL_WERT', 'Grad KW', () => 20],
  ['STAT_MOTORTEMPERATUR_MWB_WERT', 'Grad C', () => 92],
  ['STAT_AN_LUFTTEMPERATUR_MWB_WERT', 'Grad C', () => 22],
  ['STAT_EINSPRITZZEIT_WERT', 'ms', () => 5],
  ['STAT_LAST_WERT', 'mg/Hub', () => 400],
  ['STAT_LAMBDA_INTEGRATOR_1_WERT', '%', () => 2],
  ['STAT_LAMBDA_INTEGRATOR_2_WERT', '%', () => 3],
  ['STAT_LAMBDA_MUL_1_WERT', '%', () => 1],
  ['STAT_LAMBDA_MUL_2_WERT', '%', () => 1],
];
function porTurnos(n, rpmDe, pedal) {
  reloj += 600000;
  return Array.from({ length: n }, (_, i) => {
    const rpm = rpmDe(i),
      [clave, unidad, valor] = TURNOS[i % TURNOS.length];
    return {
      fecha: new Date(reloj + i * 200).toISOString(),
      lectura: [
        lee('STAT_MOTORDREHZAHL_WERT', '1/min', rpm),
        lee('STAT_PWG_WINKEL_WERT', 'Grad', pedal),
        lee('STAT_LMM_MASSE_WERT', 'kg/h', (rpm * 180 * 480) / 1e6),
        lee(clave, unidad, valor(rpm)),
      ],
    };
  });
}
test('MS42 canal a canal: los lentos no invalidan la tirada ni salen como ausentes', () => {
  const r = analizarTirada(porTurnos(30, (i) => 2400 + i * 120, 80));
  assert.equal(r.validas, 1, JSON.stringify(r.tiradas[0].motivos));
  for (const c of ['velocidad', 'avance', 'refrigerante', 'admision', 'correccion1', 'adaptacion2'])
    assert.ok(r.canales.presentes.includes(c), c);
  // La carga es siempre la del caudal: no se mezcla con la que llega por turnos.
  assert.deepEqual(new Set(r.tiradas[0].franjas.map((f) => f.carga)), new Set([480]));
  // Una temperatura leída justo antes de la tirada también vale; una de hace un minuto, no.
  const antes = (segundos) => {
    const m = porTurnos(30, (i) => 2400 + i * 120, 80);
    m.forEach((x) => (x.lectura = x.lectura.filter((c) => !/TEMPERATUR/.test(c.clave))));
    m.unshift({
      fecha: new Date(Date.parse(m[0].fecha) - segundos * 1000).toISOString(),
      lectura: [lee('STAT_MOTORTEMPERATUR_MWB_WERT', 'Grad C', 92)],
    });
    return analizarTirada(m);
  };
  assert.equal(antes(10).validas, 1);
  assert.deepEqual(
    antes(60).tiradas[0].motivos.map((m) => m.codigo),
    ['sin-temperatura'],
  );
  // A medio gas, solo las muestras en que se leyó la corrección.
  const { parcial, adaptacion } = analizarTirada(porTurnos(150, () => 2500, 20)).mezcla;
  assert.equal(parcial.celdas.length, 1);
  assert.equal(parcial.celdas[0].muestras, 30);
  assert.deepEqual(parcial.celdas[0].correccion, [3, 4]);
  assert.deepEqual(adaptacion, [1, 1]);
});
test('un canal de lambda por turnos cuenta con sus muestras reales, sin inventar las que faltan', () => {
  const con = (cada, v = 0.87) => {
    let n = 0;
    return analizarTirada(
      grabar({
        tiradas: 3,
        extra: () => (n++ % cada ? [] : [lee('lambda', 'lambda', v)]),
      }),
      BANDA,
    ).mezcla;
  };
  assert.equal(con(1).medida, true);
  assert.equal(con(7).medida, true);
  assert.equal(con(40).medida, false);
  assert.equal(con(40, 0.96).pobre, true);
});
test('por encima de 105 °C manda parar', async (t) => {
  const { a, coche, probar } = banco(t);
  probar(null, { motor: 107 });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'salud');
  assert.equal(s.riesgo, 'alto');
  assert.match(s.pararCuando.join(' '), /105 °C/);
  // También por delante de un picado leve. Y con señales de avería no se pide nada.
  const mapas = mapasInventados(),
    b = banco(t, { mapas }),
    n = mapas.proponer({ rendimiento: ['medios'] }),
    ver = () => b.a.siguientePaso({ coche: b.coche });
  b.probar(null, { tiradas: 4, acelera: SERIE });
  b.probar(n, {}, { muestras: crucero(14) });
  b.probar(n, { picado: pica });
  const leve = await ver();
  assert.equal(leve.paso, 'retirar-avance');
  // Las señales de avería ya no callan el pedido: lo ponen en rojo y lo dicen.
  assert.equal(leve.gravedad, 'rojo');
  assert.ok(leve.pedidoSugerido);
  assert.match(leve.motivos.join(' '), /señales de avería/);
  b.probar(n, { picado: pica, motor: 107 });
  assert.equal((await ver()).paso, 'salud');
});

test('resumen para la IA: compacto, con límites y sin órdenes', async (t) => {
  const { a, coche, probar } = banco(t);
  a.anadirLeccion({ coche, texto: 'Dato de fuera', origen: 'ia' });
  probar(null, { tiradas: 4, acelera: SERIE });
  probar(1, { tiradas: 3, acelera: MAS });
  const r = await a.resumenIA({ coche });
  assert.equal(r.referencia.propuesta, null);
  assert.equal(r.mejorMapa.propuesta, 1);
  assert.equal(r.contraLaReferencia.resultado, 'mejor');
  assert.equal(r.lecciones.sinConfirmar.length, 1);
  assert.match(r.queEs, /no son órdenes/);
  assert.ok(r.limites.noTocar.includes('ip_iga_ron_91_'));
  assert.ok(JSON.stringify(r).length < 12000);
});
test('un archivo dañado se aparta y el resto sigue; los originales no se pisan', (t) => {
  const { a, coche, probar, dir } = banco(t);
  const uno = probar(null).id,
    dos = probar(null).id;
  const antes = fs.readFileSync(path.join(dir, dos + '.json'));
  const f = path.join(dir, uno + '.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"validas":1', '"validas":9'));
  const r = a.abrir({ coche });
  assert.deepEqual(r.danados, [uno]);
  assert.equal(r.pruebas.length, 1);
  assert.throws(() => a.abrirPrueba({ coche, prueba: uno }), /dañado/);
  assert.equal(probar(null).id, 'real-0003');
  assert.ok(fs.readFileSync(path.join(dir, dos + '.json')).equals(antes));
  fs.writeFileSync(path.join(dir, 'ficha-0002.json'), '{a medias');
  assert.equal(a.abrir({ coche }).ficha.motor, 'M52TUB25');
});
test('dos escrituras a la vez no se pisan', (t) => {
  const { a, root, coche, probar, dir } = banco(t);
  const leer = fs.readdirSync;
  const otra = crearAprendizaje({ root, clock: () => AHORA });
  // La segunda cuela su archivo entre la lista y la escritura de la primera.
  let colada = false;
  t.mock.method(fs, 'readdirSync', (...x) => {
    const r = leer(...x);
    if (!colada && x[0] === dir && new Error().stack.includes('anadir')) {
      colada = true;
      otra.anadirLeccion({ coche, texto: 'segunda', origen: 'ia' });
    }
    return r;
  });
  a.anadirLeccion({ coche, texto: 'primera', origen: 'ia' });
  assert.deepEqual(
    a.lecciones({ coche }).map((l) => [l.id, l.texto]),
    [
      ['leccion-0001', 'segunda'],
      ['leccion-0002', 'primera'],
    ],
  );
  probar(null);
});
test('ni rutas raras, ni bastidor, ni matrícula', (t) => {
  const { a, coche, root } = banco(t);
  for (const malo of ['../x', '..', 'a/b', 'a\\b', 'C:', 'con', '', null, 'A', 'x'.repeat(60)]) {
    assert.throws(() => a.abrir({ coche: malo }), /no válido/);
    if (malo) assert.throws(() => a.crearCoche({ ...FICHA, id: malo }), /Identificador/);
  }
  for (const prueba of ['../ficha-0001', 'ficha-0001', 'real-1', 7])
    assert.throws(() => a.abrirPrueba({ coche, prueba }), /no válida/);
  for (const notas of [
    'WBAAB12345CD67890',
    'W B A A B 1 2 3 4 5 C D 6 7 8 9 0',
    'acaba en CD67890',
    'es el 1234 BCD',
    'M-1234-AB',
  ])
    assert.throws(() => a.editarCoche({ coche, cambios: { notas } }), /matrícula/, notas);
  a.editarCoche({
    coche,
    cambios: { notas: 'Tirones de 3000 a 4500 rpm. Las tablas de 2000 a 6000' },
  });
  assert.throws(() => a.crearCoche({ ...FICHA, piezas: ['turbo'] }), /Piezas/);
  assert.throws(() => a.crearCoche({ ...FICHA, bastidor: 'x' }), /bastidor/);
  assert.throws(() => a.crearCoche({ ...FICHA, piezas: ['otros'] }), /Falta/);
  assert.deepEqual(fs.readdirSync(path.join(root, 'Aprendizaje')), [coche]);
  assert.equal(a.crearCoche(FICHA).id, coche + '-2');
  assert.equal(a.listar().length, 2);
});
test('exportar da un JSON con huella y, si se piden, las muestras', (t) => {
  const { a, coche, probar } = banco(t);
  probar(null);
  const r = a.exportar({ coche });
  assert.equal(sha(r.texto), r.sha256);
  assert.equal(JSON.parse(r.texto).pruebas[0].muestras, undefined);
  const con = JSON.parse(a.exportar({ coche, muestras: true }).texto);
  assert.ok(con.pruebas[0].muestras.filas.length > 30);
});

/* ---------- CAMBIO A: los topes son avisos graduados, no muros ---------- */
// Avance real grabado cerca del de la tabla (17,625° en el mapa inventado).
const avance =
  (grados = 17.6) =>
  () => [lee('STAT_ZUENDWINKEL_WERT', 'Grad KW', grados)];
const TODO_MEDIDO = { lambda: 0.87, aire: 36, extra: avance() };

test('subir avance en verde solo cuando todo está medido y comprobado (H3)', async (t) => {
  const { a, coche, probar } = banco(t, { mapas: mapasInventados(), ficha: BANDA });
  probar(null, { tiradas: 4, acelera: SERIE, ...TODO_MEDIDO });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'subir-avance');
  assert.equal(s.gravedad, 'verde');
  assert.ok(s.pedidoSugerido);
  assert.deepEqual(s.motivos, []);
  assert.deepEqual(s.queMedir, []);
  assert.equal(s.ganancia, 'no se puede estimar');
  // Nunca se afirma que el verde sea seguro contra el picado: se dice explícito.
  assert.match(s.avisos.join(' '), /ni siquiera en verde/i);
});
test('subir avance en ámbar cuando falta un dato que no amenaza el motor', async (t) => {
  // Sin tirada con calor: ámbar, el pedido sale igual y dice qué medir.
  const sinCalor = await (async () => {
    const { a, coche, probar } = banco(t, { mapas: mapasInventados(), ficha: BANDA });
    probar(null, { tiradas: 4, acelera: SERIE, lambda: 0.87, aire: 22, extra: avance() });
    return a.siguientePaso({ coche });
  })();
  assert.equal(sinCalor.paso, 'subir-avance');
  assert.equal(sinCalor.gravedad, 'ambar');
  assert.ok(sinCalor.pedidoSugerido);
  assert.match(sinCalor.queMedir.join(' '), /día de calor/);
  // Avance medido pero lejos del de la tabla: tampoco es verde (H3).
  const lejos = await (async () => {
    const { a, coche, probar } = banco(t, { mapas: mapasInventados(), ficha: BANDA });
    probar(null, { tiradas: 4, acelera: SERIE, lambda: 0.87, aire: 36, extra: avance(10) });
    return a.siguientePaso({ coche });
  })();
  assert.equal(lejos.gravedad, 'ambar');
  assert.match(lejos.queMedir.join(' '), /avance real/);
});
test('subir avance en rojo, y el dueño puede crear la propuesta bajo su responsabilidad', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar } = banco(t, { mapas }); // sin banda ancha: mezcla sin medir → rojo
  probar(null, { tiradas: 4, acelera: SERIE });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'subir-avance');
  assert.equal(s.gravedad, 'rojo');
  assert.ok(s.pedidoSugerido);
  assert.match(s.motivos.join(' '), /mezcla a fondo/);
  assert.match(s.queMedir.join(' '), /banda ancha/);
  // El dueño crea el archivo de propuesta aun en rojo: no se graba nada, solo se propone.
  const n = mapas.proponer(s.pedidoSugerido);
  const tabla = await mapas.tabla({ tabla: IGA98, propuesta: n });
  assert.ok(tabla.propuesta.some((f, i) => f.some((v, j) => v > tabla.valores[i][j] + 1e-6)));
});
test('H8: el aviso de picado en cualquier mapa, aunque no sea el puesto, deja la subida en rojo', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar } = banco(t, { mapas, ficha: BANDA });
  probar(null, { tiradas: 4, acelera: SERIE, ...TODO_MEDIDO });
  const n = mapas.proponer({ rendimiento: ['medios'] });
  // Un mapa peor que además encendió el aviso de picado.
  probar(
    n,
    { tiradas: 3, acelera: MENOS, ...TODO_MEDIDO },
    { condiciones: { marcha: 3, temperaturaExterior: 18, averias: 0, avisoPicado: 'encendido' } },
  );
  // Se vuelve al original, que va limpio, pero el aviso ya sonó en otro mapa.
  probar(null, { tiradas: 1, ...TODO_MEDIDO });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'subir-avance');
  assert.equal(s.gravedad, 'rojo');
  assert.match(s.motivos.join(' '), /aviso de picado/);
});
test('H2: el picado leve de un mapa fallido también frena la subida en esa zona', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar } = banco(t, { mapas, ficha: BANDA });
  probar(null, { tiradas: 4, acelera: SERIE, ...TODO_MEDIDO });
  const n = mapas.proponer({ rendimiento: ['altos'] });
  // Un mapa fallido con picado leve de 4000 a 4400 rpm (peor, se descarta).
  probar(n, { tiradas: 3, acelera: MENOS, lambda: 0.87, aire: 36, extra: avance(), picado: pica });
  probar(null, { tiradas: 1, ...TODO_MEDIDO });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'subir-avance');
  // No se sube donde el mapa fallido mostró picado (3500-4500 rpm con carga ~480).
  for (const c of s.pedidoSugerido.casillas)
    assert.ok(!(RPM[c.fila] === 3500 && [400, 500].includes(AIRE[c.columna])), JSON.stringify(c));
});
test('H4: al volver entre mapas con distinta inyección, se avisa del reaprendizaje', async (t) => {
  const mapas = mapasInventados();
  const { a, coche, probar } = banco(t, { mapas, ficha: BANDA });
  probar(null, { tiradas: 4, acelera: SERIE, ...TODO_MEDIDO });
  const n = mapas.proponer({ casillas: [{ tabla: INYECCION, fila: 1, columna: 1, valor: 10.4 }] });
  // El mapa n cambia la inyección y va peor con las adaptaciones a 0: se vuelve al original.
  probar(n, {
    tiradas: 3,
    acelera: MENOS,
    ...TODO_MEDIDO,
    extra: () => [
      ...avance()(),
      lee('STAT_LAMBDA_MUL_1_WERT', '%', 0),
      lee('STAT_LAMBDA_MUL_2_WERT', '%', 0),
    ],
  });
  const s = await a.siguientePaso({ coche });
  assert.equal(s.paso, 'volver');
  assert.match(s.avisos.join(' '), /cambian la mezcla de forma distinta|reaprend/i);
});
test('temperaturas por turnos: la admisión solo vale 5 s', () => {
  const base = grabar({ aire: null });
  const con = (segundos) => {
    const m = base.map((x) => ({ ...x, lectura: [...x.lectura] }));
    m.unshift({
      fecha: new Date(Date.parse(m[0].fecha) - segundos * 1000).toISOString(),
      lectura: [lee('STAT_AN_LUFTTEMPERATUR_WERT', 'Grad C', 30)],
    });
    return analizarTirada(m).tiradas[0].admision;
  };
  assert.equal(con(4), 30);
  assert.equal(con(8), null);
});
