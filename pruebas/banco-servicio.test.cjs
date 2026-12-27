'use strict';
/* Servicio del banco virtual y sus rutas. Mapas, coche y tiradas son inventados, con un motor de
   parámetros conocidos (el mismo que banco-virtual.test.cjs): no hay firmware de BMW ni datos de un
   coche real. Aquí se comprueba la orquestación (unir mapas + memoria de aprendizaje), la
   persistencia de solo añadir con integridad por huella, y que las rutas /banco exigen sesión. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const { crearAprendizaje } = require('../escritorio/aprendizaje-mapas.cjs');
const { crearServicioBanco } = require('../escritorio/banco-servicio.cjs');
const { MapaError } = require('../escritorio/ms4x.cjs');
const M = require('../escritorio/mapas-dme.cjs');
const Checksums = require('../paginas/checksums-ms43.js');
const start = require('../app/iniciar.cjs');

const sha = (x) => createHash('sha256').update(x).digest('hex');
const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  IGA91 = 'ip_iga_ron_91_pl_ivvt__n__maf',
  OPTIMO = 'ip_iga_optm_tco_2__n__maf';
const RPM = [1500, 2500, 3500, 4500, 5500, 6500],
  AIRE = [200, 300, 400, 500, 600];
const RELACION = 40,
  K = [0.5, 0.01, -0.012];
const FICHA = {
  nombre: '323 de banco',
  motor: 'M52B25TU',
  familia: 'MS42',
  piezas: ['admision-m54b30'],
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
  cilindradaCc: 2494,
};

/* ---------- Mapa inventado (motor de mapas real) ---------- */
const crudo = (g) => Math.round((g + 23.625) / 0.375);
function mapaInventado({ avance = 15, optimo = 24 } = {}) {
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
    aire = t('ldpm_maf', 0x210, 1, 5, { bytes: 2, unidad: 'mg/stk' });
  RPM.forEach((v, i) => b.writeUInt16LE(v, 0x200 + 2 * i));
  AIRE.forEach((v, i) => b.writeUInt16LE(v, 0x210 + 2 * i));
  const dos = { x: eje('aire', 'mg/stk'), y: eje('rpm', '1/min') },
    chispa = { a: 0.375, b: -23.625, unidad: '°CRK', ...dos };
  const lista = [
    rpm,
    aire,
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
    t('id_n_max_mt__gear', 0x3d0, 1, 6, { a: 32, unidad: '1/min' }),
    t('id_n_max_max_mt__gear', 0x3d8, 1, 6, { a: 32, unidad: '1/min' }),
  ];
  b.fill(crudo(avance), 0x300, 0x31e);
  b.fill(crudo(optimo), 0x340, 0x35e);
  b.fill(crudo(avance - 5), 0x380, 0x39e);
  [0, -5, -10, -20, -30].forEach((v, i) => b.writeInt8(v, 0x3a0 + i));
  b.set([100, 99, 96, 85, 68], 0x3a8);
  b.fill(100, 0x3b0, 0x3b6);
  for (let i = 0; i < 6; i++) b.writeInt8(-90, 0x3b8 + i);
  b.fill(200, 0x3d0, 0x3d6);
  b.fill(203, 0x3d8, 0x3de);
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
      ]),
    },
  };
  return { m: M.abrir(b), def };
}
function conAvance({ m, def }, grados) {
  const casillas = [];
  RPM.forEach((_, fila) =>
    AIRE.forEach((_, columna) => casillas.push({ tabla: IGA98, fila, columna, valor: grados })),
  );
  return M.abrir(M.construir(m, def, null, { casillas }).bytes);
}

/* ---------- Coche inventado: par → rpm por segundo ---------- */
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
function parReal(rpm, carga, avance) {
  const x = (rpm - 4000) / 1000,
    n = rpm / 1000,
    roza = ((0.97 + 0.15 * n + 0.05 * n * n) * 1e5 * 2494e-6) / (4 * Math.PI);
  return (K[0] + K[1] * x + K[2] * x * x) * carga * queda(24 - avance) - roza;
}
function acelera(rpm, par) {
  const v = rpm / RELACION / 3.6,
    fuerza =
      (par * ((rpm * 2 * Math.PI) / 60) * 0.9) / v -
      0.5 * (101300 / (287.05 * 293.15)) * 0.65 * v * v -
      0.012 * 1500 * 9.80665,
    masa = 1500 * (1.04 + 0.0025 * (RELACION * 1.95 * 0.06) ** 2);
  return (fuerza / masa) * 3.6 * RELACION;
}
const cargaReal = (rpm) => 500 - 15 * ((rpm - 4000) / 1000) ** 2;
let reloj = Date.parse('2026-05-01T10:00:00Z'),
  serie = 0;
const lee = (clave, unidad, valor) => ({ clave, etiqueta: clave, unidad, valor });
function muestrasDe(avance, { tiradas = 5, ruido = 0.004 } = {}) {
  const r = azar(1000 + ++serie),
    muestras = [];
  for (let n = 0; n < tiradas; n++) {
    reloj += 120000;
    const f = 1 + ruido * 2 * r();
    let rpm = 2400;
    for (let tiempo = 0; rpm < 6200; tiempo += 100) {
      muestras.push({
        fecha: new Date(reloj + tiempo).toISOString(),
        lectura: [
          lee('STAT_MOTORDREHZAHL_WERT', '1/min', rpm),
          lee('STAT_MOTORTEMPERATUR_WERT', 'Grad C', 90),
          lee('STAT_GESCHWINDIGKEIT_WERT', 'km/h', rpm / RELACION),
          lee('STAT_LAST_WERT', 'mg/Hub', cargaReal(rpm)),
          lee('STAT_PWG_WINKEL_WERT', '%', 100),
          lee('STAT_AN_LUFTTEMPERATUR_WERT', 'Grad C', 20),
          lee('lambda', 'lambda', 0.86),
          ...[1, 2, 3, 4, 5, 6].map((c) => lee('picado_' + c, '°', 0)),
        ],
      });
      for (let i = 0; i < 10; i++)
        rpm += acelera(rpm, parReal(rpm, cargaReal(rpm), avance) * f) * 0.01;
    }
    muestras.push({
      fecha: new Date(reloj + 60000).toISOString(),
      lectura: [lee('STAT_MOTORDREHZAHL_WERT', '1/min', 1500), lee('STAT_PWG_WINKEL_WERT', '%', 0)],
    });
  }
  return muestras;
}

const SES_A = '2026-05-01 100000 MS42 0110C6',
  SES_B = '2026-05-01 100001 MS42 0110C6';
function fakeMapas(reg) {
  return {
    obtenerMapa: async ({ sesion }) => {
      const s = reg.get(sesion);
      if (!s) throw new MapaError('Esa sesión no existe.', 404);
      return { m: s.m, def: s.def };
    },
    archivo: ({ sesion }) => reg.get(sesion).m.bytes,
    abrirSesion: (sesion) => ({ familia: reg.get(sesion).familia, propuestas: [] }),
    sesiones: () =>
      [...reg.entries()].map(([sesion, s]) => ({
        sesion,
        fecha: '2026-05-01T10:00:00Z',
        motor: 'M52',
        familia: s.familia,
        version: s.m.version,
        propuestas: 0,
      })),
  };
}
function montar(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-banco-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const z = mapaInventado(),
    b = conAvance(z, 18);
  const reg = new Map([
    [SES_A, { m: z.m, def: z.def, familia: 'MS42' }],
    [SES_B, { m: b, def: z.def, familia: 'MS42' }],
  ]);
  const mapas = fakeMapas(reg);
  const memoria = crearAprendizaje({ root, clock: () => reloj + 60000, mapas });
  const { id: coche } = memoria.crearCoche(FICHA);
  const servicio = crearServicioBanco({
    aprendizaje: { memoria },
    mapas,
    clock: () => reloj + 60000,
  });
  const guardar = (sesion, avance, opciones) =>
    memoria.registrarPrueba({
      coche,
      mapa: { sesion, propuesta: null, sha256: sha(mapas.archivo({ sesion })), grabado: true },
      muestras: muestrasDe(avance, opciones),
      condiciones: { marcha: 3, temperaturaExterior: 20, averias: 0, avisoPicado: 'apagado' },
      origen: 'REAL',
    });
  memoria.marcarPuesto({ coche, sesion: SES_A });
  return { root, memoria, servicio, coche, mapas, z, b, guardar };
}

test('sin pruebas no calibra, pero da estado y avisos', async (t) => {
  const { servicio, coche } = montar(t);
  const e = await servicio.get({ coche });
  assert.equal(e.calibrado, false);
  assert.equal(e.mapaPuesto.sesion, SES_A);
  assert.equal(e.autorizaEscritura, false);
  const r = await servicio.calibrar({ coche, vehiculo: VEHICULO });
  assert.equal(r.modelo.estado, 'sin calibrar');
  assert.equal(r.guardado, false);
  assert.ok(r.modelo.motivos.length);
});

test('calibra con las pruebas reales, guarda el modelo vigente y lo relee', async (t) => {
  const { servicio, coche, guardar } = montar(t);
  guardar(SES_A, 15);
  const r = await servicio.calibrar({ coche, vehiculo: VEHICULO });
  assert.equal(r.modelo.estado, 'calibrado', r.modelo.motivos.join(' '));
  assert.equal(r.guardado, true);
  assert.ok(r.modelo.parametros.nmPorMg.length === 3);
  // Se relee desde el archivo de solo añadir.
  const e = await servicio.get({ coche });
  assert.equal(e.calibrado, true);
  assert.equal(e.modelo.version, r.modelo.version);
  // Calibrar otra vez con los mismos datos no añade un modelo repetido.
  const otra = await servicio.calibrar({ coche, vehiculo: VEHICULO });
  assert.equal(otra.guardado, false);
});

test('simula un cambio de mapa entre dos sesiones, con ganancia e incertidumbre', async (t) => {
  const { servicio, coche, guardar } = montar(t);
  guardar(SES_A, 15);
  await servicio.calibrar({ coche, vehiculo: VEHICULO });
  const s = await servicio.simular({ coche, sesion: SES_A, sesionB: SES_B });
  assert.equal(s.estimable, true, JSON.stringify(s.noSePuedeEstimar));
  assert.equal(s.estado, 'calibrado');
  assert.ok(s.resumen.ganancia > 0);
  assert.ok(s.franjas.some((f) => f.cv));
  // Sin segundo mapa ni pedido, se queja.
  await assert.rejects(() => servicio.simular({ coche, sesion: SES_A }), /segundo mapa/);
});

test('busca variantes con su gravedad y nunca autoriza escritura', async (t) => {
  const { servicio, coche, guardar } = montar(t);
  guardar(SES_A, 15);
  await servicio.calibrar({ coche, vehiculo: VEHICULO });
  const r = await servicio.buscarVariantes({ coche, limite: 20 });
  assert.ok(r.variantes.length);
  for (const v of r.variantes) {
    assert.ok(['verde', 'ambar', 'rojo'].includes(v.gravedad));
    assert.equal(v.autorizaEscritura, false);
    assert.ok(v.queMedir.length);
  }
});

test('congela una predicción y la contrasta con una prueba posterior; todo queda guardado', async (t) => {
  const { servicio, coche, guardar, root } = montar(t);
  guardar(SES_A, 15);
  await servicio.calibrar({ coche, vehiculo: VEHICULO });
  const simulacion = await servicio.simular({ coche, sesion: SES_A, sesionB: SES_B });
  const { prediccion } = await servicio.congelar({ coche, simulacion });
  assert.match(prediccion.huella, /^[0-9a-f]{64}$/);
  const e1 = await servicio.get({ coche });
  assert.equal(e1.prediccionesCongeladas.length, 1);
  // Pruebas reales posteriores: una con el mapa nuevo (B) y la referencia con el de partida (A).
  const ref = guardar(SES_A, 15).id;
  const nueva = guardar(SES_B, 18).id;
  const { contraste } = await servicio.contrastar({
    coche,
    prediccion: prediccion.huella,
    prueba: [nueva],
    referencia: [ref],
  });
  assert.ok(['acierto', 'compatible', 'fallo', 'sin decidir'].includes(contraste.resultado));
  const e2 = await servicio.get({ coche });
  assert.equal(e2.contrastes.length, 1);
  // Integridad: si se retoca el archivo de la predicción, deja de contar.
  const dir = path.join(root, 'Aprendizaje', coche, 'banco');
  const file = path.join(dir, 'prediccion-0001.json');
  const datos = JSON.parse(fs.readFileSync(file, 'utf8'));
  datos.datos.contenido.franjas[0].ganancia += 1;
  fs.writeFileSync(file, JSON.stringify(datos));
  const e3 = await servicio.get({ coche });
  assert.equal(e3.prediccionesCongeladas.length, 0);
});

test('lanzadas: estima rueda y motor con la pérdida de transmisión', async (t) => {
  const { servicio, coche, guardar } = montar(t);
  guardar(SES_A, 15);
  const r = await servicio.lanzadas({ coche, vehiculo: VEHICULO });
  assert.equal(r.estado, 'estimado');
  assert.equal(r.origen, 'estimado por lanzadas');
  const f = r.porMapa[0].franjas[0];
  assert.ok(f.motor.nm > f.rueda.nm && f.perdidaTransmision.nm > 0);
  assert.equal(r.autorizaEscritura, false);
});

test('banco de potencia: guarda la medición, contrasta y calibra; todo append-only', async (t) => {
  const { servicio, coche, guardar } = montar(t);
  guardar(SES_A, 15);
  await servicio.calibrar({ coche, vehiculo: VEHICULO });
  const simulacion = await servicio.simular({ coche, sesion: SES_A, sesionB: SES_B });
  const franjas = simulacion.franjas.filter((f) => f.parNm);
  assert.ok(franjas.length >= 4);
  const medicion = {
    lugar: 'motor',
    banco: 'Banco X',
    dudaRelativa: 0.05,
    puntos: franjas.map((f) => ({ rpm: f.rpm, parNm: f.parNm.a })),
  };
  const g = await servicio.anadirBanco({ coche, medicion });
  assert.equal(g.medicion.origen, 'APORTADO');
  const e1 = await servicio.get({ coche });
  assert.equal(e1.banco.length, 1);
  // Contraste contra la medición guardada (índice 0), lado A: dentro de banda.
  const c = await servicio.contrastarBanco({ coche, simulacion, medicion: 0, lado: 'a' });
  assert.equal(c.contraste.aceptado, true, JSON.stringify(c.contraste.zonas));
  const e2 = await servicio.get({ coche });
  assert.equal(e2.contrastesBanco.length, 1);
  // Una estimación aportada nunca se aplica al par absoluto.
  const cal = await servicio.calibrarBanco({ coche, simulacion, medicion: 0 });
  assert.ok(cal.calibracion.calibracionFriccion.factor);
  const e3 = await servicio.get({ coche });
  assert.equal(e3.calibracionAbsoluta, null);
  assert.equal(cal.aplicada, false);
  assert.equal(e3.sugerenciasAportadas, 1);
});

test('congelar crea revisiones enlazadas (nunca reescribe ni antedata)', async (t) => {
  const { servicio, coche, guardar } = montar(t);
  guardar(SES_A, 15);
  await servicio.calibrar({ coche, vehiculo: VEHICULO });
  const simulacion = await servicio.simular({ coche, sesion: SES_A, sesionB: SES_B });
  const a = await servicio.congelar({ coche, simulacion, condiciones: { marcha: 3 } });
  const b = await servicio.congelar({
    coche,
    simulacion,
    aceptacion: { criterio: 'dentro de banda', cobertura: 0.8 },
  });
  assert.equal(a.prediccion.revision, 1);
  assert.equal(a.prediccion.anterior, null);
  assert.equal(b.prediccion.revision, 2);
  assert.equal(b.prediccion.anterior, a.prediccion.huella);
  assert.equal(b.prediccion.aceptacion.cobertura, 0.8);
  // La fecha es del reloj del servidor, en UTC.
  assert.equal(a.prediccion.fecha.slice(-1), 'Z');
  const e = await servicio.get({ coche });
  assert.equal(e.prediccionesCongeladas.length, 2);
  assert.equal(e.prediccionesCongeladas[1].revision, 2);
});

test('sin sesión ni mapa puesto, se explica y no sigue', async (t) => {
  const { memoria, mapas } = montar(t);
  const { id } = memoria.crearCoche({ ...FICHA, nombre: 'otro sin puesto' });
  const servicio = crearServicioBanco({ aprendizaje: { memoria }, mapas });
  await assert.rejects(() => servicio.buscarVariantes({ coche: id }), /mapa de referencia/);
});

/* ---------- Rutas /banco: protegidas por sesión, como /mapas ---------- */
test('las rutas /banco exigen la sesión del panel y devuelven el estado', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-banco-http-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const server = start({
    ventanaNativa: true,
    root,
    clock: () => Date.parse('2026-05-01T10:00:00Z'),
    readState: async () => [{ pa: null, k: null }, false],
  });
  t.after(() => server.close());
  if (!server.listening) await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /<section id="banco-virtual" data-view="banco-virtual"/);
  assert.equal((await fetch(base + '/app/banco-ui.js')).status, 200);
  const clave = JSON.parse(/id="rev6-session">(.*?)<\/script>/.exec(html)[1]);
  const pedir = (ruta, cuerpo, sesion = clave) =>
    fetch(base + ruta, {
      method: 'POST',
      headers: { Origin: base, 'X-Session': sesion, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
  assert.equal((await pedir('/banco/inicio', {}, 'otra')).status, 403);
  const coche = await (await pedir('/aprendizaje/crear', FICHA)).json();
  assert.ok(coche.id);
  const e = await (await pedir('/banco/estado', { coche: coche.id })).json();
  assert.equal(e.calibrado, false);
  assert.equal(e.autorizaEscritura, false);
  assert.equal(e.ficha.familia, 'MS42');
  const mal = await pedir('/banco/estado', { coche: 'no-existe' });
  assert.equal(mal.status, 404);
  // El informe del banco se genera y se puede leer por la ruta de informes.
  const informe = await (await pedir('/banco/informe', { coche: coche.id })).json();
  assert.match(informe.html, /Informe del banco virtual\.html$/);
  const bytes = await (await pedir('/informes/archivo', { archivo: informe.html })).text();
  assert.match(bytes, /Banco virtual/);
});

test('la pantalla del banco no mete HTML', () => {
  const ui = fs.readFileSync(path.join(__dirname, '../app/banco-ui.js'), 'utf8');
  assert.doesNotMatch(ui, /innerHTML|insertAdjacentHTML|outerHTML/);
});
