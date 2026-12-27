'use strict';
/* Codificación y reparación del cuadro con uno fingido: ningún trabajo llega a un cable. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');
const {
  crearCodificacionCoche,
  buferSuma,
  sumaCuadro,
  impulsosDesdeGps,
} = require('../escritorio/codificacion-coche.cjs');
const {
  runCodificacion,
  scriptCodificacion,
  listaTrabajos,
} = require('../escritorio/ediabas-rev6.cjs');

// La misma expresión con la que el puente admite o rechaza una lista de trabajos.
const [, ADMITE] = /TITAN_COD_TRABAJOS -cnotmatch '\\A(.+?)\\z'/.exec(scriptCodificacion),
  admitida = (trabajos) =>
    trabajos.length <= 96 && new RegExp('^' + ADMITE + '$').test(listaTrabajos(trabajos));

// ---- Fichas DATEN mínimas con la organización del cuadro: palabras y memoria corrida.
const u16 = (n) => [n & 255, n >> 8],
  u32 = (n) => [...u16(n & 0xffff), ...u16(n >>> 16)],
  be = (...n) => n.flatMap((x) => [x >> 8, x & 255]),
  txt = (t) => [...Buffer.from(t, 'latin1'), 0];
function marco(tipo, carga = []) {
  const b = [carga.length, ...u16(tipo), ...carga];
  return [...b, b.reduce((a, x) => a ^ x, 0)];
}
function archivo(tablas, filas) {
  const ids = Object.keys(tablas);
  return Buffer.from([
    ...marco(0x100),
    ...marco(0x200),
    ...ids.flatMap((n, i) => [
      ...marco(0x300, [...u16(i), ...txt(n)]),
      ...marco(0x400, txt(tablas[n][0])),
      ...marco(0x500, txt(tablas[n][1])),
    ]),
    ...marco(0xff00),
    ...filas.flatMap(([n, carga]) => marco(ids.indexOf(n), carga)),
  ]);
}
const LUGAR = 'BLOCKNR,WORTADR,BYTEADR';
const TABLAS = {
  SPEICHERORG: ['SS', 'STRUKTUR,TYP'],
  CODIERDATENBLOCK: ['{L}LWS', LUGAR + ',BEZEICHNUNG'],
  HERSTELLERDATENBLOCK: ['{L}LWS', LUGAR + ',BEZEICHNUNG'],
  PARZUWEISUNG_PSW1: ['W(B)', 'PSW,DATUM'],
  PARZUWEISUNG_FSW: ['{L}LWW{B}(B){B}{B}', LUGAR + ',FSW,INDEX,MASKE,EINHEIT,INDIVID'],
};
const FF = [0xff],
  ALTO = [0xff, 0],
  BAJO = [0, 0xff],
  SI_NO = { nicht_aktiv: [0], aktiv: [1] };
const CURVA_2 = be(70, 0, 400, 290, 900, 645, 1500, 1253, 9000, 7818),
  CURVA_3 = be(70, 0, 9000, 7818, 9000, 7818, 9000, 7818, 9000, 7818);
// dirección, bytes, máscara, función y valores. Como en BMW, el valor va sin desplazar.
const comunes = (k) => [
  [0x00, 1, FF, 'FEHLERZAEHLER', { grundcode_var: [0] }],
  [0x01, 1, FF, 'FEHLER_1_CODE', { grundcode_var: [0] }],
  [0x18, 2, FF, 'ZEITINSPEKTIONS_ZAEHLER_0', { ece: be(716) }],
  [0x22, 2, FF, 'KM_SERVICE_INTERVALL', { '25.000_km': be(25000), '11.000_km': be(11000) }],
  [0x36, 2, FF, 'KALIBRIERFAKTOR_VERBRAUCH', { wert_01: be(1000) }],
  [0x3e, 1, FF, 'CODIERUNG_ERFOLGT', { codierung_erfolgt: [0], nicht_codiert: [255] }],
  [0x47, 1, FF, 'OFFSET_GESAMTWEGSTRECKE', { grundcode_var: [0] }],
  [0x48, 1, [0x0f], 'SPRACHE', { deutsch: [0], englisch: [1], spanisch: [4] }],
  [0x4b, 1, [0x20], 'BC_V_KORREKTUR', SI_NO],
  [0x4c, 1, [0x40], 'LICHTWARNUNG', SI_NO],
  [0x50, 2, FF, 'K_ZAHL_TACHO', { '4961_imp/km': be(4961), '4846_imp/km': be(4846) }],
  [0x52, 2, FF, 'K_ZAHL_TACHO_KOMPL', { a: be(4961 ^ 0xffff), b: be(4846 ^ 0xffff) }],
  [0x54, 2, FF, 'K_ZAHL_WEG', { '4912_imp/km': be(4912), [k + '_imp/km']: be(k) }],
  [0x56, 2, FF, 'K_ZAHL_WEG_KOMPL', { a: be(4912 ^ 0xffff), b: be(k ^ 0xffff) }],
  [0xf0, 12, BAJO, 'KUEHLMITTELTEMP_ANZEIGEWI', { kennlinie_01: be(0, 31, 90, 90, 148, 164) }],
];
const FICHAS = {
  'KMBE46M3.C22': [
    ...comunes(4797),
    [0x86, 1, [0x80], 'BFD_ASC_REG', SI_NO],
    [0x8c, 2, FF, 'BC_V_KORREKTUR', { wert_01: be(870), wert_02: be(852) }, 'fabricante'],
    [0xd2, 2, FF, 'TACHO_SKALA_ENDWERT', { wert_01: be(810) }],
    [0xd4, 2, FF, 'TACHO_SKALA_ENDWERT_KOMPL', { wert_01: be(810 ^ 0xffff) }],
    [0xf0, 12, ALTO, 'KUEHLMITTELTEMP_WERT', { kennlinie_02: be(15, 60, 85, 95, 105, 115) }],
    [0x122, 20, FF, 'DREHZAHL_KENNLINIE', { kennlinie_03: CURVA_3, kennlinie_02: CURVA_2 }],
  ],
  'KMB_E46.C06': [
    ...comunes(4798),
    [0x86, 1, [0x80], 'FZG_VERZOEGERUNG', SI_NO],
    [0xf0, 12, ALTO, 'KUEHLMITTELTEMP_WERT', { kennlinie_01: be(15, 50, 75, 115, 125, 130) }],
    [0x122, 1, FF, 'TEMP_SCHWELLE_WARMLAUF', { wert_01: [0x12] }],
    [0x123, 1, FF, 'TEMP_SCHWELLE_BETRIEB', { wert_01: [0x19] }],
    [0x124, 2, FF, 'SCHWELLE_STARTVERZOEGER', { wert_01: be(0x6419) }],
    [0x126, 6, FF, 'NIVEAU_1', { wert_01: be(30, 98, 1013) }],
    [0x12c, 10, FF, 'SCHWELLEN', { wert_01: be(600, 641, 662, 641, 662) }],
  ],
  // Un módulo por bloques, con un contador en el mismo bloque que una opción.
  'LSZ.C34': [
    [0x00, 1, FF, 'FEHLERZAEHLER', { grundcode_var: [0] }],
    [0x01, 1, [0x01], 'LICHTWARNUNG', SI_NO],
  ],
};
function datos(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'titan-daten-kmb-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const todas = Object.values(FICHAS).flat(),
    claves = [...new Set(todas.map((x) => x[3]))],
    valores = [...new Set(todas.flatMap((x) => Object.keys(x[4])))];
  const dic = (lista) =>
    archivo(
      { SWT_EINTRAG: ['WS', 'KEYID,KEYWORD'] },
      lista.map((p, i) => ['SWT_EINTRAG', [...u16(i), ...txt(p)]]),
    );
  fs.writeFileSync(path.join(dir, 'SWTFSW01.DAT'), dic(claves));
  fs.writeFileSync(path.join(dir, 'SWTPSW01.DAT'), dic(valores));
  const lugar = (d, n) => [0, ...u32(d), ...u16(n)];
  for (const [nombre, funciones] of Object.entries(FICHAS)) {
    const org = nombre.startsWith('LSZ') ? ['BYTE', 'BLOCK'] : ['WORDMSB', 'FREI'],
      filas = [['SPEICHERORG', org.flatMap(txt)]];
    for (const [d, n, mascara, clave, opciones, fabricante] of funciones) {
      const desde = d - (d % 2),
        largo = d + n - desde;
      filas.push([
        fabricante ? 'HERSTELLERDATENBLOCK' : 'CODIERDATENBLOCK',
        [...lugar(desde, largo + (largo % 2)), ...txt('Z')],
      ]);
      const m = Array.from({ length: n }, (_, i) => mascara[i % mascara.length]);
      filas.push([
        'PARZUWEISUNG_FSW',
        [...lugar(d, n), ...u16(claves.indexOf(clave)), 0, ...u16(n), ...m, 1, 0x68, 0],
      ]);
      for (const [id, dato] of Object.entries(opciones))
        filas.push([
          'PARZUWEISUNG_PSW1',
          [...u16(valores.indexOf(id)), ...u16(dato.length), ...dato],
        ]);
    }
    fs.writeFileSync(path.join(dir, nombre), archivo(TABLAS, filas));
  }
  return dir;
}
function sumar(m, error = 0) {
  m[0x3f] = sumaCuadro(m, '06').calculada ^ error;
  return m;
}
/* Memoria con el primer valor de cada función y su suma. Sobre otra base, como si se le grabara
   encima: lo del fabricante no se toca. */
function memoriaDe(ficha, base) {
  const m = Buffer.from(base ?? Buffer.alloc(0x200));
  for (const [d, n, mascara, , opciones, fabricante] of FICHAS[ficha]) {
    if (fabricante && base) continue;
    const [v] = Object.values(opciones);
    for (let i = 0; i < n; i++) {
      const k = mascara[i % mascara.length];
      // Con la máscara en el byte alto, el valor de la ficha se desplaza hasta él.
      if (k === 0xff) m[d + i] = v[mascara === ALTO ? i + 1 : i];
      else m[d + i] &= ~k;
    }
  }
  return sumar(m);
}
const PISADO = () => memoriaDe('KMB_E46.C06', memoriaDe('KMBE46M3.C22'));

/* Un cuadro que contesta como C_KMB46: dirección de palabra (o de byte), suma y reinicio. */
function cuadro(memoria, indice = '22', porPalabra = true) {
  const c = {
    campos: {
      ID_BMW_NR: '6900000',
      ID_HW_NR: '01',
      ID_DIAG_INDEX: '02',
      ID_SW_NR: '03',
      ID_COD_INDEX: indice,
      ID_LIEF_TEXT: 'BOSCH',
    },
    memoria: Buffer.from(memoria),
    ordenes: [],
    escritas: [],
    estropear: null,
    falla: null,
    antes: null,
  };
  function memoriaPedida(job, d) {
    const lugar = d.readUInt16LE(17) * (porPalabra ? 2 : 1),
      n = d.readUInt16LE(13);
    assert.deepEqual([d[0], d[1], d[2], d[3], d[15]], [1, 2, 1, 0, n / 2]);
    const r = Buffer.from(d);
    if (job === 'C_S_AUFTRAG') {
      d.copy(c.memoria, lugar, 21, 21 + n);
      c.escritas.push([lugar, n]);
      c.estropear?.(c.memoria, c.escritas.length);
    } else {
      r.fill(0, 21, r.length - 1);
      c.memoria.subarray(lugar, lugar + n).copy(r, 21);
    }
    return r;
  }
  c.run = async (sgbd, trabajos, { grabar = false } = {}) => {
    const hechos = [];
    c.antes?.(trabajos, grabar);
    assert.ok(admitida(trabajos), 'el puente rechazaría la lista');
    for (const { job, datos: d } of trabajos) {
      if (grabar) c.ordenes.push(job);
      else assert.ok(['IDENT', 'C_S_LESEN'].includes(job));
      if (c.falla?.(job, d)) {
        hechos.push({ job, estado: 'ERROR_VERIFY', error: 0, campos: {} });
        break;
      }
      const uno = { job, estado: 'OKAY', error: 0, campos: {} };
      if (job === 'IDENT') uno.campos = { ...c.campos };
      else if (job === 'C_CHECKSUM') {
        let x = 0;
        for (let i = d[5] * 2; i < d[7] * 2 + 2; i++) x ^= c.memoria[i];
        c.memoria[d[17] * 2 + (d[10] ? 1 : 0)] = x;
      } else if (job !== 'SOFTWARE_RESET') uno.datos = memoriaPedida(job, d);
      hechos.push(uno);
    }
    return { exit: 0, unit: sgbd, trabajos: hechos };
  };
  return c;
}
function montar(t, m) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'titan-kmb-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const resultados = [],
    disco = { falla: null },
    carpeta = datos(t);
  function abrir() {
    const store = makeStore({ root }),
      { registrar, guardarCodificacion } = store,
      conDisco = (fn) => (x) => {
        if (disco.falla?.(x)) throw Error('ENOSPC');
        return fn(x);
      };
    const espia = {
      ...store,
      guardarCodificacion: conDisco(guardarCodificacion),
      registrar: conDisco((x) => {
        resultados.push(x.resultado);
        return registrar(x);
      }),
    };
    return {
      store,
      c: crearCodificacionCoche({ store: espia, datos: carpeta, run: (...a) => m.run(...a) }),
    };
  }
  return { root, ...abrir(), resultados, disco, reiniciar: () => abrir().c };
}
const opcion = (l, clave) => l.funciones.find((f) => f.clave === clave),
  hallazgo = (l, clave) => l.rescate.funciones.find((f) => f.clave === clave),
  rescate = (ficha) => ({ modulo: { id: 'cuadro', rescate: true, ficha } });
const M3 = 'KMBE46M3.C22',
  NORMAL = 'KMB_E46.C06',
  CURVA = [{ clave: 'DREHZAHL_KENNLINIE', valor: 'kennlinie_03' }],
  mirado = { id: 'cuadro', fichaConfirmada: M3 },
  deshacer = { id: 'cuadro', deshacer: true };
/* Lee con la ficha del M3 y repara lo que se pida, con la ficha confirmada. */
async function reparar(c, cambios = CURVA) {
  const { lectura } = await c.leer(rescate(M3));
  return grabar(c, c.preparar({ modulo: mirado, lectura, cambios }));
}
async function planear(c, cambios, pedido = { modulo: 'cuadro' }) {
  const l = await c.leer(pedido);
  return c.preparar({ modulo: 'cuadro', lectura: l.lectura, cambios });
}
const grabar = (c, { plan }) => c.grabar({ plan, confirmado: true });

test('La suma se pide como BMW: tramo, máscara y byte según el índice', () => {
  const campos = (b) => [b[5], b[7], b[9], b[10], b[17]];
  assert.equal(buferSuma('22').length, 24);
  assert.deepEqual(campos(buferSuma('22')), [0x20, 0xff, 0, 0xff, 0x1f]);
  assert.deepEqual(campos(buferSuma('06')), [0x20, 0xff, 0, 0xff, 0x1f]);
  assert.deepEqual(campos(buferSuma('07')), [0x38, 0xb6, 0xff, 0, 0xb7]);
  assert.deepEqual(campos(buferSuma('24')), [0x38, 0xb6, 0xff, 0, 0xb7]);
  const m = Buffer.alloc(0x400);
  m[0x70] = 0x55;
  m[0x16d] = 0x0f;
  m[0x6f] = m[0x16f] = 0xff;
  assert.deepEqual(sumaCuadro(m, '23'), { correcta: false, guardada: 0, calculada: 0x5a });
});

test('El puente solo recalcula la suma y reinicia en un cuadro, y nunca al leer', async () => {
  const suma = { job: 'C_CHECKSUM', datos: buferSuma('22') },
    fin = { job: 'SOFTWARE_RESET' };
  for (const [sgbd, trabajo, opciones] of [
    ['C_KMB46', suma, {}],
    ['C_KMB46', fin, {}],
    ['C_LSZA', suma, { grabar: true }],
    ['C_LSZA', fin, { grabar: true }],
  ])
    await assert.rejects(runCodificacion(sgbd, [trabajo], opciones), /fuera de lista/);
  assert.match(scriptCodificacion, /-cnotin @\('C_KMB46','KOMBI46R'\)/);
});

test('Más impulsos: la aguja marca menos', () => {
  const nuevos = impulsosDesdeGps({ actual: 4961, marca: 110, gps: 100 });
  assert.equal(nuevos, 5457);
  // Llegan los mismos impulsos por hora y se reparten entre más impulsos por kilómetro.
  assert.equal(Math.round((110 * 4961) / nuevos), 100);
  assert.throws(() => impulsosDesdeGps({ actual: 4961, marca: 0, gps: 100 }), /GPS/);
});

test('Graba solo las palabras que cambian, con su complemento, y luego la suma', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22')),
    { c, store, resultados } = montar(t, m),
    antes = Buffer.from(m.memoria);
  const l = await c.leer({ modulo: 'cuadro' });
  assert.equal(l.soloConsulta, null);
  assert.equal(l.sumaCorrecta, true);
  assert.equal(opcion(l, 'K_ZAHL_TACHO').tema, 'Adaptar cuadro M3');
  assert.equal(opcion(l, 'K_ZAHL_TACHO_KOMPL'), undefined);
  assert.equal(opcion(l, 'BC_V_KORREKTUR_FACTOR').opciones.length, 2);
  const plan = await planear(c, [
    { clave: 'K_ZAHL_TACHO', valor: 5200 },
    { clave: 'SPRACHE', valor: 'spanisch' },
  ]);
  assert.equal(store.codificacionesGuardadas('cuadro').length, 1);
  assert.deepEqual(m.escritas, []);
  await assert.rejects(c.grabar({ plan: plan.plan }), /permiso/);
  const r = await grabar(c, plan);
  assert.equal(r.final, 'grabado');
  assert.ok(r.cambios.every((x) => x.hecho));
  assert.deepEqual(m.escritas, [
    [0x48, 2],
    [0x50, 4],
  ]);
  assert.deepEqual(m.ordenes, [
    'IDENT',
    'C_S_AUFTRAG',
    'C_S_AUFTRAG',
    'C_CHECKSUM',
    'SOFTWARE_RESET',
  ]);
  assert.equal(m.memoria.readUInt16BE(0x50), 5200);
  assert.equal(m.memoria.readUInt16BE(0x52), 5200 ^ 0xffff);
  const distintos = [...antes.keys()].filter((i) => m.memoria[i] !== antes[i]);
  assert.ok(distintos.every((i) => [0x3f, 0x48, 0x50, 0x51, 0x52, 0x53].includes(i)));
  assert.equal(opcion(r.lectura, 'K_ZAHL_TACHO').valor, 5200);
  assert.deepEqual(resultados, ['inicio', 'grabado y comprobado']);
});

test('Con direcciones de byte se lee, pero no se graba', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22'), '22', false),
    { c } = montar(t, m);
  const l = await c.leer({ modulo: 'cuadro' });
  assert.equal(opcion(l, 'SPRACHE').valor, 'deutsch');
  assert.match(l.soloConsulta, /direcciones/);
  await assert.rejects(planear(c, [{ clave: 'SPRACHE', valor: 'spanisch' }]), /direcciones/);
  await assert.rejects(
    planear(c, [{ clave: 'SPRACHE', valor: 'spanisch' }], rescate()),
    /direcciones/,
  );
});

test('Los límites y las opciones protegidas los comprueba el servidor', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22')),
    { c } = montar(t, m);
  const con = (clave, valor) => planear(c, [{ clave, valor }]);
  for (const v of [4119, 5706, 25000, 5000.5, '5000', null, [5000]])
    await assert.rejects(con('K_ZAHL_TACHO', v), /Aguja de velocidad/);
  for (const v of [4120, 5705]) assert.ok((await con('K_ZAHL_TACHO', v)).plan);
  await assert.rejects(con('K_ZAHL_WEG', 5000), /no disponible/);
  assert.match((await con('K_ZAHL_WEG', '4797_imp/km')).avisos[0], /kilómetros/);
  for (const v of [699, 1301])
    await assert.rejects(con('KALIBRIERFAKTOR_VERBRAUCH', v), /entre 700/);
  assert.ok((await con('KALIBRIERFAKTOR_VERBRAUCH', 1050)).plan);
  for (const v of [
    [15, 60, 85, 95, 105],
    [15, 60, 60, 95, 105, 115],
    [15, 60, 85, 95, 105, 116],
    [15, 60, 85, 95, 105.5, 115],
  ])
    await assert.rejects(con('KUEHLMITTELTEMP_WERT', v), /6 puntos/);
  await grabar(c, await con('KUEHLMITTELTEMP_WERT', [15, 55, 80, 100, 108, 115]));
  assert.equal(m.memoria.subarray(0xf0, 0xfc).toString('hex'), '0f00371f505a645a6c9473a4');
  for (const clave of [
    'K_ZAHL_TACHO_KOMPL',
    'FEHLERZAEHLER',
    'FEHLER_1_CODE',
    'ZEITINSPEKTIONS_ZAEHLER_0',
    'OFFSET_GESAMTWEGSTRECKE',
    'CODIERUNG_ERFOLGT',
    'TACHO_SKALA_ENDWERT',
  ])
    await assert.rejects(con(clave, 'grundcode_var'), /no disponible/);
});

test('Un contador que cambia no bloquea; otra palabra o identidad, sí', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22')),
    { c } = montar(t, m);
  let plan = await planear(c, [{ clave: 'SPRACHE', valor: 'spanisch' }]);
  m.memoria[0x00] = 3;
  m.memoria[0x28] = 0x77;
  assert.equal((await grabar(c, plan)).final, 'grabado');
  assert.deepEqual([m.memoria[0x00], m.memoria[0x28]], [3, 0x77]);
  m.escritas.length = 0;
  const volver = [{ clave: 'SPRACHE', valor: 'deutsch' }];
  plan = await planear(c, volver);
  m.memoria[0x49] ^= 1;
  await assert.rejects(grabar(c, plan), /No se ha grabado nada/);
  plan = await planear(c, volver);
  m.campos.ID_SW_NR = '99';
  await assert.rejects(grabar(c, plan), /No se ha grabado nada/);
  assert.deepEqual(m.escritas, []);
});

test('Si no queda exacto o falla a mitad, devuelve lo de antes y lo dice', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22')),
    { c, resultados } = montar(t, m),
    original = Buffer.from(m.memoria);
  const cambios = [
    { clave: 'SPRACHE', valor: 'spanisch' },
    { clave: 'K_ZAHL_TACHO', valor: 5200 },
  ];
  const probar = async () => grabar(c, await planear(c, cambios));
  // Se graba otra cosa la primera vez.
  m.estropear = (x, n) => {
    if (n === 2) x[0x51] ^= 1;
  };
  let r = await probar();
  assert.deepEqual([r.final, r.grabado], ['devuelto', false]);
  assert.match(r.fallo, /está como antes/);
  assert.deepEqual(m.memoria, original);
  // Falla la segunda orden, con la primera ya grabada.
  m.estropear = null;
  let fallos = 0;
  m.falla = (job, d) => job === 'C_S_AUFTRAG' && d[17] === 0x28 && !fallos++;
  r = await probar();
  assert.equal(r.final, 'devuelto');
  assert.match(r.fallo, /ERROR_VERIFY/);
  assert.deepEqual(m.memoria, original);
  // No se recalcula la suma: el cambio no se da por bueno.
  fallos = 0;
  m.falla = (job) => job === 'C_CHECKSUM' && !fallos++;
  assert.equal((await probar()).final, 'devuelto');
  assert.deepEqual(m.memoria, original);
  // Tampoco se puede devolver.
  m.falla = null;
  m.estropear = (x) => {
    x[0x51] = 1;
  };
  await assert.rejects(probar(), /Sin comprobar: no uses el cuadro/);
  // Deja de contestar después de grabar: no se escribe a ciegas.
  m.estropear = null;
  m.memoria = Buffer.from(original);
  const plan = await planear(c, cambios);
  let grabaciones = 0;
  m.antes = (_, escribe) => {
    if (escribe) grabaciones++;
    else if (grabaciones) throw Error('sin cable');
  };
  await assert.rejects(grabar(c, plan), /Sin comprobar/);
  assert.equal(grabaciones, 1);
  assert.deepEqual(
    resultados.filter((x) => x !== 'inicio'),
    [...Array(3).fill('no grabado y devuelto al original'), ...Array(2).fill('sin comprobar')],
  );
});

test('Volver a una copia devuelve opciones, no contadores ni servicio', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22')),
    { c } = montar(t, m);
  const l = await c.leer({ modulo: 'cuadro' });
  m.memoria[0x00] = 3;
  m.memoria[0x18] = 1;
  m.memoria[0x47] = 9;
  m.memoria[0x48] = 4;
  m.memoria.writeUInt16BE(11000, 0x22);
  sumar(m.memoria);
  await c.leer({ modulo: 'cuadro' });
  const plan = c.prepararCopia({ modulo: 'cuadro', copia: l.copia });
  assert.deepEqual(
    plan.cambios.map((x) => x.clave),
    ['SPRACHE'],
  );
  assert.equal((await grabar(c, plan)).final, 'grabado');
  assert.deepEqual([m.memoria[0], m.memoria[0x18], m.memoria[0x47], m.memoria[0x48]], [3, 1, 9, 0]);
  assert.equal(m.memoria.readUInt16BE(0x22), 11000);
});

test('Rescate: complemento roto, copia entera y reparación de esa palabra', async (t) => {
  const mala = memoriaDe('KMBE46M3.C22');
  mala[0x53] ^= 0x10;
  const m = cuadro(mala),
    { c, store } = montar(t, m);
  await assert.rejects(c.leer({ modulo: 'cuadro' }), /Reparar un cuadro/);
  const l = await c.leer(rescate(M3));
  assert.equal(store.leerCodificacion(l.copia).bruto.palabra, mala.toString('hex').toUpperCase());
  assert.equal(l.rescate.suma.correcta, false);
  assert.equal(l.rescate.fabricante, 'BOSCH');
  const x = hallazgo(l, 'K_ZAHL_TACHO');
  assert.deepEqual([x.estado, x.complementoRoto, x.propuesta], ['invalido', true, '4961_imp/km']);
  const plan = c.preparar({
    modulo: 'cuadro',
    lectura: l.lectura,
    cambios: [{ clave: 'K_ZAHL_TACHO', valor: x.propuesta }],
  });
  assert.equal((await grabar(c, plan)).final, 'grabado');
  assert.deepEqual(m.escritas, [[0x52, 2]]);
  assert.deepEqual(m.memoria, memoriaDe('KMBE46M3.C22'));
});

test('Rescate: sin la copia en bruto en disco no se graba', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c, root } = montar(t, m);
  const l = await c.leer(rescate('KMBE46M3.C22'));
  const plan = c.preparar({ modulo: mirado, lectura: l.lectura, cambios: CURVA });
  const copia = path.join(root, l.copia);
  assert.ok(fs.existsSync(copia));
  fs.rmSync(copia);
  await assert.rejects(grabar(c, plan));
  assert.deepEqual(m.ordenes, []);
  assert.deepEqual(m.escritas, []);
});

test('Rescate: curva pisada por la ficha normal → solo cambian sus palabras', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c } = montar(t, m),
    antes = Buffer.from(m.memoria);
  // Con su propio índice parece sano: la avería solo se ve comparando con la ficha del M3.
  const suya = await c.leer(rescate());
  assert.ok(suya.rescate.funciones.every((x) => x.estado !== 'invalido'));
  const l = await c.leer(rescate('KMBE46M3.C22'));
  assert.equal(l.soloConsulta, null);
  assert.equal(l.rescate.fichas[0].archivo, 'KMB_E46.C06');
  const dicho = l.rescate.conclusiones.join(' ');
  assert.match(dicho, /E46 normal \(índice 06\), pero su escala/);
  assert.match(dicho, /no cambia el índice/);
  assert.match(dicho, /configuración de otro cuadro/);
  assert.match(dicho, /cuentavueltas/);
  const curva = hallazgo(l, 'DREHZAHL_KENNLINIE');
  assert.deepEqual(
    [curva.estado, curva.creciente, curva.pareceDe, curva.pares.length],
    ['invalido', false, 'KMB_E46.C06', 5],
  );
  assert.deepEqual(
    curva.validos.map((x) => x.id),
    ['kennlinie_03', 'kennlinie_02'],
  );
  assert.deepEqual([curva.propuesta, curva.sugerida], [null, 'kennlinie_03']);
  assert.match(curva.origenSugerencia, /guías de usuarios/);
  assert.equal(hallazgo(l, 'KUEHLMITTELTEMP_WERT').propuesta, 'kennlinie_02');
  assert.equal(hallazgo(l, 'BFD_ASC_REG').estado, 'dudoso');
  const plan = c.preparar({ modulo: mirado, lectura: l.lectura, cambios: CURVA });
  assert.match(plan.avisos.join(' '), /físicamente de M3.*Quedan 1 /);
  const r = await grabar(c, plan);
  assert.equal(r.final, 'grabado');
  assert.deepEqual([...m.memoria.subarray(0x122, 0x136)], CURVA_3);
  for (const [d, n] of m.escritas) assert.ok(d >= 0x122 && d + n <= 0x136);
  const cambiados = [...antes.keys()].filter((i) => m.memoria[i] !== antes[i]);
  assert.ok(cambiados.every((i) => i === 0x3f || (i >= 0x122 && i < 0x136)));
  assert.equal(hallazgo(r.lectura, 'DREHZAHL_KENNLINIE').estado, 'correcto');
});

test('Rescate: con solo la suma mal se recalcula, y lo intocable no se repara', async (t) => {
  const mala = memoriaDe('KMBE46M3.C22');
  mala[0x3e] = 0xff;
  mala[0x47] = 5;
  const m = cuadro(sumar(mala, 0x42)),
    { c } = montar(t, m);
  const l = await c.leer(rescate());
  assert.match(
    l.rescate.conclusiones.join(' '),
    /suma de control.*no codificado.*TITÁN no puede quitar esa marca/,
  );
  const con = (cambios) => c.preparar({ modulo: 'cuadro', lectura: l.lectura, cambios });
  for (const clave of ['OFFSET_GESAMTWEGSTRECKE', 'CODIERUNG_ERFOLGT', 'FEHLERZAEHLER'])
    assert.throws(() => con([{ clave, valor: 'grundcode_var' }]), /no disponible/);
  assert.throws(() => con([{ clave: 'DREHZAHL_KENNLINIE', valor: 'otra' }]), /no disponible/);
  const r = await grabar(c, con([{ clave: 'SUMA_DE_CONTROL', valor: 'recalcular' }]));
  assert.equal(r.final, 'grabado');
  assert.deepEqual(m.ordenes, ['IDENT', 'C_CHECKSUM', 'SOFTWARE_RESET']);
  assert.equal(r.lectura.sumaCorrecta, true);
  assert.deepEqual([m.memoria[0x3e], m.memoria[0x47]], [0xff, 5]);
});

test('Rescate: índice no válido o lectura ambigua → copia en bruto y sin grabar', async (t) => {
  const m = cuadro(memoriaDe('KMBE46M3.C22'), 'FF'),
    { c, store } = montar(t, m);
  const cambio = [{ clave: 'SPRACHE', valor: 'spanisch' }];
  const sin = await c.leer(rescate());
  assert.equal(sin.ficha, null);
  assert.equal(sin.rescate.fichas[0].archivo, 'KMBE46M3.C22');
  assert.ok(store.leerCodificacion(sin.copia).bruto.palabra);
  const l = await c.leer(rescate('KMBE46M3.C22'));
  assert.equal(hallazgo(l, 'SPRACHE').estado, 'correcto');
  assert.equal(l.rescate.puedeGrabar, false);
  await assert.rejects(
    planear(c, cambio, rescate('KMBE46M3.C22')),
    /índice de codificación válido/,
  );
  await assert.rejects(c.leer(rescate('LSZ.C34')), /no es de un cuadro/);

  m.campos.ID_COD_INDEX = '22';
  m.memoria.fill(0xff);
  const ambigua = await c.leer(rescate());
  assert.equal(ambigua.rescate.lectura, 'dudosa');
  assert.ok(store.leerCodificacion(ambigua.copia).bruto.byte);
  await assert.rejects(planear(c, cambio, rescate()), /No está claro cómo ordena/);
  assert.deepEqual(m.escritas, []);
});

test('Un volcado se analiza con sus dos órdenes de byte y nunca se graba', async (t) => {
  const m = { run: () => assert.fail('no debe tocar el cuadro') },
    { c, store } = montar(t, m);
  const pedir = (b, ficha) =>
    c.leer({ modulo: { id: 'cuadro', rescate: true, ficha, volcado: b.toString('base64') } });
  const derecho = await pedir(PISADO(), 'KMBE46M3.C22'),
    girado = await pedir(PISADO().swap16(), 'KMBE46M3.C22');
  assert.equal(derecho.rescate.lectura, 'normal');
  assert.equal(hallazgo(derecho, 'DREHZAHL_KENNLINIE').estado, 'invalido');
  assert.equal(girado.rescate.lectura, 'girada');
  assert.deepEqual(girado.rescate.funciones, derecho.rescate.funciones);
  assert.deepEqual([girado.rescate.puedeGrabar, girado.lectura], [false, null]);
  for (const n of [1024, 2048]) {
    const largo = Buffer.concat([memoriaDe('KMBE46M3.C22'), Buffer.alloc(n - 512, 0xff)]);
    assert.equal((await pedir(largo)).ficha, 'KMBE46M3.C22');
  }
  await assert.rejects(pedir(Buffer.alloc(100)), /512, 1024 o 2048/);
  assert.throws(
    () =>
      c.preparar({
        modulo: 'cuadro',
        lectura: null,
        cambios: [{ clave: 'SPRACHE', valor: 'spanisch' }],
      }),
    /Lee otra vez/,
  );
  assert.equal(store.codificacionesGuardadas('cuadro').length, 0);
});

test('Sin elegir ficha no se propone nada, y una curva sana de M3 no se pisa sin confirmar', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c } = montar(t, m);
  assert.equal((await reparar(c)).final, 'grabado');
  const sana = Buffer.from(m.memoria);
  m.escritas.length = 0;

  const l = await c.leer(rescate());
  assert.equal(l.ficha, NORMAL);
  assert.equal(l.rescate.fichaPedida, false);
  assert.ok(l.rescate.funciones.some((x) => x.estado === 'invalido' && x.pareceDe === M3));
  assert.ok(l.rescate.funciones.every((x) => x.propuesta === null && x.sugerida === null));
  assert.match(l.rescate.conclusiones.join(' '), /No has elegido ficha/);

  // Ni pidiéndola a propósito: falta confirmar que se ha mirado el cuadro.
  const con = await c.leer(rescate(NORMAL)),
    pisar = (modulo) =>
      c.preparar({
        modulo,
        lectura: con.lectura,
        cambios: [{ clave: 'SCHWELLEN', valor: 'wert_01' }],
      });
  assert.equal(con.rescate.confirmarFicha.ficha, NORMAL);
  assert.throws(() => pisar('cuadro'), /mirar la esfera y la etiqueta/);
  assert.throws(() => pisar(mirado), /mirar la esfera y la etiqueta/);
  assert.ok(pisar({ id: 'cuadro', fichaConfirmada: NORMAL }).plan);
  assert.deepEqual(m.escritas, []);
  assert.deepEqual(m.memoria, sana);
});

test('En modo normal no se graba un cuadro cuya memoria es de otra familia', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c } = montar(t, m);
  const antes = await c.leer({ modulo: 'cuadro' });
  assert.equal((await reparar(c)).final, 'grabado');
  const cerrado = async () => {
    const l = await c.leer({ modulo: 'cuadro' });
    assert.match(l.soloConsulta, /KMBE46M3\.C22.*Reparar un cuadro/);
    const cambios = [{ clave: 'SPRACHE', valor: 'spanisch' }];
    assert.throws(() => c.preparar({ modulo: 'cuadro', cambios }), /solo se consulta/);
    assert.throws(
      () => c.prepararCopia({ modulo: 'cuadro', copia: antes.copia }),
      /solo se consulta/,
    );
  };
  // Con solo la curva reparada sigue encajando mejor C06, pero sus valores son de M3.
  await cerrado();
  m.memoria = memoriaDe(M3);
  await cerrado();
  assert.ok(m.escritas.every(([d]) => d >= 0x122));
});

test('Deshacer la última reparación, también después de cerrar TITÁN', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c, reiniciar } = montar(t, m),
    original = Buffer.from(m.memoria);
  assert.equal((await c.leer(rescate(M3))).rescate.deshacer, null);
  const r = await reparar(c);
  assert.equal(r.lectura.rescate.deshacer.posible, true);
  // Un contador avanza después: se queda como está.
  m.memoria[0x00] = 7;

  const nuevo = reiniciar(),
    l = await nuevo.leer(rescate());
  assert.deepEqual(
    [l.rescate.deshacer.ficha, l.rescate.deshacer.cambios.map((x) => x.clave)],
    [M3, ['DREHZAHL_KENNLINIE']],
  );
  m.escritas.length = 0;
  const plan = nuevo.preparar({ modulo: deshacer, lectura: l.lectura });
  assert.equal(plan.cambios[0].antesTexto, 'Curva 3 de BMW');
  await assert.rejects(nuevo.grabar({ plan: plan.plan }), /permiso/);
  assert.deepEqual(m.escritas, []);
  const vuelta = await grabar(nuevo, plan);
  assert.equal(vuelta.final, 'grabado');
  assert.ok(vuelta.cambios.every((x) => x.hecho));
  assert.ok(m.escritas.every(([d, n]) => d >= 0x122 && d + n <= 0x136));
  original[0x00] = 7;
  assert.deepEqual(m.memoria, original);
  // Ya está deshecha: no se ofrece otra vez.
  assert.equal(vuelta.lectura.rescate.deshacer, null);
  assert.throws(
    () => nuevo.preparar({ modulo: 'cuadro', lectura: vuelta.lectura.lectura, deshacer: true }),
    /No hay ninguna reparación/,
  );
});

test('No se deshace en otro cuadro ni si esos valores han cambiado', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c, store } = montar(t, m);
  const r = await reparar(c);
  const intentarlo = async () => {
    const l = await c.leer(rescate(M3));
    return [l.rescate.deshacer, () => c.preparar({ modulo: deshacer, lectura: l.lectura })];
  };
  const campos = m.campos;
  m.campos = { ...campos, ID_DATUM: '01.02.2003' };
  let [info, pedir] = await intentarlo();
  assert.equal(info, null);
  assert.throws(pedir, /No hay ninguna reparación/);
  m.campos = campos;
  m.memoria[0x124] ^= 1;
  [info, pedir] = await intentarlo();
  assert.deepEqual([info.posible, info.cambios], [false, []]);
  assert.throws(pedir, /ha cambiado después/);
  // Lo guardado para deshacer no aparece como una copia más.
  const registro = store.codificacionesGuardadas('cuadro').find((x) => x.reparacion);
  assert.ok(registro);
  assert.ok(r.lectura.copias.every((x) => x.archivo !== registro.archivo));
});

test('Una reparación que falla no tapa la anterior, y sin disco no se empieza', async (t) => {
  const m = cuadro(PISADO(), '06'),
    { c, disco } = montar(t, m);
  await reparar(c);
  let fallos = 0;
  m.falla = (job) => job === 'C_CHECKSUM' && !fallos++;
  const agua = [{ clave: 'KUEHLMITTELTEMP_WERT', valor: 'kennlinie_02' }],
    r = await reparar(c, agua);
  assert.equal(r.final, 'devuelto');
  assert.deepEqual(
    r.lectura.rescate.deshacer.cambios.map((x) => x.clave),
    ['DREHZAHL_KENNLINIE'],
  );
  m.falla = null;
  m.ordenes.length = 0;
  disco.falla = (x) => !!x.reparacion;
  await assert.rejects(reparar(c, agua), /disco\. No se ha grabado nada/);
  assert.deepEqual(m.ordenes, []);
});

test('Las listas reales pasan la guarda del puente, que sigue siendo estricta', () => {
  const suma = { job: 'C_CHECKSUM', datos: buferSuma('22') },
    fin = { job: 'SOFTWARE_RESET' },
    ident = { job: 'IDENT' };
  assert.equal(admitida([ident, suma, fin]), true);
  assert.equal(admitida([suma, fin]), false);
  assert.equal(admitida([ident, { job: 'EEPROM_SCHREIBEN' }]), false);
  assert.equal(admitida(Array(96).fill(ident)), true);
  assert.equal(new RegExp('^' + ADMITE + '$').test(listaTrabajos(Array(97).fill(ident))), false);
});

test('Dos valores de BMW que se contradicen: se enseñan los dos y no se propone ninguno', async (t) => {
  const mala = memoriaDe(M3);
  mala.writeUInt16BE(4846 ^ 0xffff, 0x52);
  const m = cuadro(sumar(mala)),
    { c } = montar(t, m);
  const x = hallazgo(await c.leer(rescate(M3)), 'K_ZAHL_TACHO');
  assert.deepEqual([x.estado, x.propuesta, x.sugerida], ['invalido', null, null]);
  assert.match(x.actualTexto, /4\.961/);
  assert.match(x.complementoTexto, /4\.846/);
});

test('Un fallo del disco después de grabar no oculta que está grabado', async (t) => {
  const m = cuadro(memoriaDe(M3)),
    { c, disco } = montar(t, m);
  const plan = await planear(c, [{ clave: 'SPRACHE', valor: 'spanisch' }]);
  disco.falla = (x) => x.resultado !== 'inicio';
  const r = await grabar(c, plan);
  assert.deepEqual([r.final, r.fallo, r.avisos.length], ['grabado', null, 2]);
  assert.match(r.avisos.join(' '), /registro.*copia/);
  assert.equal(r.lectura.copia, null);
  assert.throws(
    () => c.preparar({ modulo: 'cuadro', cambios: [{ clave: 'SPRACHE', valor: 'deutsch' }] }),
    /Lee otra vez/,
  );
  // Si además no contesta, manda el estado del cuadro.
  disco.falla = null;
  const otro = await planear(c, [{ clave: 'SPRACHE', valor: 'deutsch' }]);
  disco.falla = (x) => x.resultado !== 'inicio';
  let escrito = false;
  m.antes = (_, graba) => {
    if (graba) escrito = true;
    else if (escrito) throw Error('sin cable');
  };
  await assert.rejects(grabar(c, otro), /Sin comprobar.*registro/);
});

test('Si cambia otra opción no se da por bueno, y se dice cuál', async (t) => {
  const m = cuadro(memoriaDe(M3)),
    { c, resultados } = montar(t, m);
  let plan = await planear(c, [{ clave: 'SPRACHE', valor: 'spanisch' }]);
  // Contador, servicio y una opción cambian a la vez: solo cuenta la opción.
  m.estropear = (x) => {
    x[0x00] = 4;
    x[0x18] = 1;
    x.writeUInt16BE(11000, 0x22);
    x[0x86] = 0x80;
  };
  const r = await grabar(c, plan);
  assert.deepEqual([r.grabado, r.final], [false, 'grabado-con-diferencias']);
  assert.deepEqual(r.diferencias, [
    {
      clave: 'BFD_ASC_REG',
      titulo: 'BFD_ASC_REG',
      esperadoTexto: 'Desactivado',
      ahoraTexto: 'Activado',
    },
  ]);
  assert.match(r.fallo, /BFD_ASC_REG/);
  assert.equal(resultados.at(-1), 'grabado con diferencias');
  // Y si cambió antes de grabar, no se empieza.
  m.estropear = null;
  plan = await planear(c, [{ clave: 'SPRACHE', valor: 'deutsch' }]);
  m.memoria[0x86] = 0;
  m.escritas.length = 0;
  await assert.rejects(grabar(c, plan), /No se ha grabado nada/);
  assert.deepEqual(m.escritas, []);
});

test('Volver a una copia avisa si cambia la cuenta de kilómetros', async (t) => {
  const m = cuadro(memoriaDe(M3)),
    { c } = montar(t, m);
  const l = await c.leer({ modulo: 'cuadro' });
  await grabar(c, await planear(c, [{ clave: 'K_ZAHL_WEG', valor: '4797_imp/km' }]));
  const plan = c.prepararCopia({ modulo: 'cuadro', copia: l.copia });
  assert.match(plan.avisos.join(' '), /Los kilómetros se contarán/);
});

test('En otro módulo, una copia no repone contadores y el disco no oculta el resultado', async (t) => {
  const bloque = Buffer.from([0x05, 0xa0]),
    ordenes = [];
  const run = async (sgbd, trabajos, { grabar: graba = false } = {}) => {
    assert.ok(admitida(trabajos));
    if (graba) ordenes.push(trabajos.map((x) => x.job));
    return {
      exit: 0,
      unit: sgbd,
      trabajos: trabajos.map(({ job, datos: d }) => {
        const uno = { job, estado: 'OKAY', error: 0, campos: {} };
        if (job === 'IDENT')
          uno.campos = {
            ID_BMW_NR: '6901234',
            ID_HW_NR: '01',
            ID_DIAG_INDEX: '02',
            ID_SW_NR: '03',
            ID_COD_INDEX: '34',
          };
        else if (job === 'C_C_AUFTRAG') d.copy(bloque, 0, 21, 23);
        else {
          uno.datos = Buffer.from(d);
          bloque.copy(uno.datos, 21);
        }
        return uno;
      }),
    };
  };
  const { c, disco } = montar(t, { run }),
    l = await c.leer({ modulo: 'luces' });
  const plan = c.preparar({
    modulo: 'luces',
    cambios: [{ clave: 'LICHTWARNUNG', valor: 'aktiv' }],
  });
  disco.falla = (x) => x.resultado !== 'inicio';
  const r = await grabar(c, plan);
  assert.deepEqual([r.grabado, r.avisos.length, bloque[1]], [true, 2, 0xa1]);
  assert.deepEqual(ordenes, [['IDENT', 'C_C_AUFTRAG']]);

  disco.falla = null;
  bloque[0] = 0x09;
  await c.leer({ modulo: 'luces' });
  await grabar(c, c.prepararCopia({ modulo: 'luces', copia: l.copia }));
  assert.deepEqual([...bloque], [0x09, 0xa0]);
});
