'use strict';
/* Codificación directa con módulos fingidos: ningún trabajo llega a un cable. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');
const { crearCodificacionCoche, bufer, extraer } = require('../escritorio/codificacion-coche.cjs');
const { colocar } = require('../escritorio/daten-ncs.cjs');
const { runCodificacion } = require('../escritorio/ediabas-rev6.cjs');

// ---- Fichas DATEN mínimas, con el mismo formato que las de BMW.
const u16 = (n) => [n & 255, n >> 8],
  u32 = (n) => [...u16(n & 0xffff), ...u16(n >>> 16)],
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
  RESERVIERTDATENBLOCK: ['{L}LWS', LUGAR + ',BEZEICHNUNG'],
  PARZUWEISUNG_PSW1: ['W(B)', 'PSW,DATUM'],
  PARZUWEISUNG_FSW: ['{L}LWW{B}(B){B}{B}', LUGAR + ',FSW,INDEX,MASKE,EINHEIT,INDIVID'],
};
const PALABRAS = ['LUZ_DIA', 'EINKLEMMSCHUTZ', 'TIEMPO', 'SOLAPADA', 'RESERVADA'],
  VALORES = ['nicht_aktiv', 'aktiv', '3_sec', '5_sec'];
const lugar = (bloque, dir, n) => [1, ...u32(bloque), ...u32(dir), ...u16(n)];
const fsw = (bloque, dir, clave, mascara, opciones) => [
  [
    'PARZUWEISUNG_FSW',
    [...lugar(bloque, dir, 1), ...u16(PALABRAS.indexOf(clave)), 0, ...u16(1), mascara, 1, 0x68, 0],
  ],
  ...opciones.map(([v, dato]) => [
    'PARZUWEISUNG_PSW1',
    [...u16(VALORES.indexOf(v)), ...u16(1), dato],
  ]),
];
const SI_NO = [
  ['nicht_aktiv', 0],
  ['aktiv', 1],
];
function datos(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'titan-daten-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dic = (lista) =>
    archivo(
      { SWT_EINTRAG: ['WS', 'KEYID,KEYWORD'] },
      lista.map((p, i) => ['SWT_EINTRAG', [...u16(i), ...txt(p)]]),
    );
  fs.writeFileSync(path.join(dir, 'SWTFSW01.DAT'), dic(PALABRAS));
  fs.writeFileSync(path.join(dir, 'SWTPSW01.DAT'), dic(VALORES));
  const ficha = archivo(TABLAS, [
    ['SPEICHERORG', [...txt('BYTE'), ...txt('BLOCK')]],
    ['CODIERDATENBLOCK', [...lugar(0, 0, 4), ...txt('A')]],
    ...fsw(0, 0, 'LUZ_DIA', 0x10, SI_NO),
    ...fsw(0, 1, 'EINKLEMMSCHUTZ', 0x01, SI_NO),
    ...fsw(0, 2, 'SOLAPADA', 0x03, [
      ['3_sec', 1],
      ['5_sec', 2],
    ]),
    ['CODIERDATENBLOCK', [...lugar(1, 0, 4), ...txt('B')]],
    ...fsw(1, 3, 'TIEMPO', 0x0c, [
      ['3_sec', 1],
      ['5_sec', 2],
    ]),
    ['RESERVIERTDATENBLOCK', [...lugar(2, 0, 4), ...txt('R')]],
    ...fsw(2, 0, 'RESERVADA', 0x01, SI_NO),
  ]);
  for (const n of ['LSZ.C34', 'LSZ.C28']) fs.writeFileSync(path.join(dir, n), ficha);
  return dir;
}
/* Un módulo que guarda sus bloques y contesta como los ficheros C_* de BMW. */
function modulo(indice = '34') {
  const m = {
    campos: {
      ID_BMW_NR: '6901234',
      ID_HW_NR: '01',
      ID_DIAG_INDEX: '02',
      ID_SW_NR: '03',
      ID_COD_INDEX: indice,
    },
    memoria: [Buffer.from([0xa0, 0x01, 0xf1, 0x55]), Buffer.from([1, 2, 3, 0xf7])],
    grabados: [],
    pedidos: [],
    falla: false,
  };
  m.run = async (sgbd, trabajos, { grabar } = {}) => {
    m.pedidos.push([sgbd, ...trabajos.map((x) => x.job)]);
    const hechos = [];
    for (const { job, datos: d } of trabajos) {
      if (job === 'IDENT') {
        hechos.push({ job, estado: 'OKAY', error: 0, campos: { ...m.campos } });
        continue;
      }
      const bloque = d.readUInt16LE(17) >> 8;
      if (job === 'C_C_AUFTRAG') {
        assert.equal(grabar, true);
        if (m.falla) {
          hechos.push({ job, estado: 'ERROR_VERIFY', error: 0, campos: {} });
          break;
        }
        m.memoria[bloque] = Buffer.from(d.subarray(21, -1));
        m.grabados.push(bloque);
        hechos.push({ job, estado: 'OKAY', error: 0, campos: {} });
        continue;
      }
      const r = Buffer.from(d);
      m.memoria[bloque].copy(r, 21);
      hechos.push({ job, estado: 'OKAY', error: 0, campos: {}, datos: r });
    }
    return { exit: 0, unit: sgbd, trabajos: hechos };
  };
  return m;
}
function montar(t, m) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'titan-cod-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = makeStore({ root });
  return { store, c: crearCodificacionCoche({ store, datos: datos(t), run: m.run }) };
}
const opcion = (l, clave) => l.funciones.find((f) => f.clave === clave);

test('El bloque binario lleva la cabecera que pide BMW', () => {
  const b = bufer({ bloques: true, bloque: 5, direccion: 0, datos: Buffer.from([1, 2]) });
  assert.equal(
    b.toString('hex'),
    '01010001' + '00'.repeat(9) + '02000200' + '0005' + '0000' + '010203',
  );
  const p = bufer({ palabras: true, direccion: 0x1a, datos: Buffer.alloc(8) });
  assert.deepEqual([...p.subarray(0, 4), p[13], p[15], p[17]], [1, 2, 1, 0, 8, 4, 0x1a]);
  assert.deepEqual([...extraer(b, b)], [1, 2]);
  const otro = Buffer.from(b);
  otro[18] = 6;
  assert.throws(() => extraer(otro, b), /no corresponde/);
});

test('El valor de la ficha se lleva a los bits de su máscara', () => {
  assert.equal(colocar(Buffer.from([1]), Buffer.from([0x10]), 'BYTE')[0], 0x10);
  assert.equal(colocar(Buffer.from([4]), Buffer.from([0x03]), 'BYTE'), null);
  assert.deepEqual(
    [...colocar(Buffer.from([0, 3]), Buffer.from([0x07, 0]), 'WORDMSB')],
    [0x03, 0x00],
  );
});

test('Lee el módulo, explica sus opciones y guarda la copia una sola vez', async (t) => {
  const m = modulo(),
    { c, store } = montar(t, m);
  const l = await c.leer({ modulo: 'luces' });
  assert.equal(l.ficha, 'LSZ.C34');
  assert.equal(opcion(l, 'LUZ_DIA').valor, 'nicht_aktiv');
  assert.equal(opcion(l, 'TIEMPO').valor, '3_sec');
  assert.equal(opcion(l, 'EINKLEMMSCHUTZ').editable, false);
  assert.equal(opcion(l, 'RESERVADA'), undefined);
  assert.deepEqual(m.pedidos[1], ['C_LSZA', 'IDENT', 'C_C_LESEN', 'C_C_LESEN']);
  await c.leer({ modulo: 'luces' });
  assert.equal(store.codificacionesGuardadas('luces').length, 1);
  assert.deepEqual(m.grabados, []);
});

test('B0.3 rechaza la recuperación si faltan índices en ambas lecturas', async (t) => {
  const m = modulo();
  delete m.campos.ID_SW_NR;
  const { c } = montar(t, m);
  const l = await c.leer({ modulo: 'luces' });
  await c.leer({ modulo: 'luces' });
  assert.throws(() => c.prepararCopia({ modulo: 'luces', copia: l.copia }), /otro módulo/);
  assert.deepEqual(m.grabados, []);
});

test('Graba solo los bits elegidos, lo comprueba y sabe volver atrás', async (t) => {
  const m = modulo(),
    { c } = montar(t, m);
  const original = m.memoria.map((b) => b.toString('hex'));
  const l = await c.leer({ modulo: 'luces' });
  const plan = c.preparar({
    modulo: 'luces',
    lectura: l.lectura,
    cambios: [{ clave: 'LUZ_DIA', valor: 'aktiv' }],
  });
  assert.deepEqual(m.grabados, []);
  await assert.rejects(c.grabar({ plan: plan.plan }), /permiso/);
  const r = await c.grabar({ plan: plan.plan, confirmado: true });
  assert.equal(r.grabado, true);
  assert.equal(r.cambios[0].hecho, true);
  assert.deepEqual(m.grabados, [0]);
  assert.equal(m.memoria[0].toString('hex'), 'b001f155');
  assert.equal(m.memoria[1].toString('hex'), original[1]);
  await assert.rejects(c.grabar({ plan: plan.plan, confirmado: true }), /Prepara otra vez/);

  const vuelta = c.prepararCopia({ modulo: 'luces', copia: l.copia });
  assert.equal(vuelta.cambios[0].clave, 'LUZ_DIA');
  await c.grabar({ plan: vuelta.plan, confirmado: true });
  assert.deepEqual(
    m.memoria.map((b) => b.toString('hex')),
    original,
  );
});

test('No graba si el módulo ha cambiado, y dice la verdad si falla', async (t) => {
  const m = modulo(),
    { c } = montar(t, m);
  const pedir = async () => {
    const l = await c.leer({ modulo: 'luces' });
    return c.preparar({
      modulo: 'luces',
      lectura: l.lectura,
      cambios: [{ clave: 'TIEMPO', valor: '5_sec' }],
    }).plan;
  };
  let plan = await pedir();
  m.memoria[1][0] ^= 0xff;
  await assert.rejects(c.grabar({ plan, confirmado: true }), /No se ha grabado nada/);
  plan = await pedir();
  m.campos = { ...m.campos, ID_BMW_NR: '6909999' };
  await assert.rejects(c.grabar({ plan, confirmado: true }), /No se ha grabado nada/);
  assert.deepEqual(m.grabados, []);
  plan = await pedir();
  m.falla = true;
  const r = await c.grabar({ plan, confirmado: true });
  assert.equal(r.grabado, false);
  assert.equal(r.cambios[0].hecho, false);
  assert.match(r.fallo, /ERROR_VERIFY/);
});

test('Protegidas, lecturas viejas, otro módulo y módulos de consulta se rechazan', async (t) => {
  const m = modulo(),
    { c } = montar(t, m);
  const l = await c.leer({ modulo: 'luces' });
  const con = (cambios, lectura = l.lectura) => c.preparar({ modulo: 'luces', lectura, cambios });
  assert.throws(() => con([{ clave: 'EINKLEMMSCHUTZ', valor: 'nicht_aktiv' }]), /no disponible/);
  assert.throws(() => con([{ clave: 'LUZ_DIA', valor: 'inventado' }]), /no disponible/);
  assert.throws(() => con([{ clave: 'LUZ_DIA', valor: 'aktiv' }], 'otra'), /Lee otra vez/);
  assert.throws(() => con([{ clave: 'LUZ_DIA', valor: 'nicht_aktiv' }]), /ya está así/);
  await assert.rejects(c.leer({ modulo: 'airbag' }), /no se codifica/);

  m.campos.ID_COD_INDEX = '28';
  const vieja = await c.leer({ modulo: 'luces' });
  assert.match(vieja.soloConsulta, /suma de control/);
  assert.throws(() => c.prepararCopia({ modulo: 'luces', copia: l.copia }), /suma de control/);
  m.campos.ID_COD_INDEX = '33';
  await assert.rejects(c.leer({ modulo: 'luces' }), /No hay ficha/);
});

test('El puente solo admite sus ficheros y no graba sin pedirlo', async () => {
  const d = bufer({ bloques: true, bloque: 0, direccion: 0, datos: Buffer.alloc(4) });
  await assert.rejects(runCodificacion('MS430DS0', [{ job: 'IDENT' }]), /fuera de lista/);
  await assert.rejects(
    runCodificacion('C_LSZA', [{ job: 'C_C_AUFTRAG', datos: d }]),
    /fuera de lista/,
  );
  await assert.rejects(
    runCodificacion('C_LSZA', [{ job: 'SOFTWARE_RESET', datos: d }], { grabar: true }),
    /fuera de lista/,
  );
});

test('Luces C28 explica solo consulta y C34 conserva opciones sin escribir', async (t) => {
  for (const indice of ['28', '34']) {
    const m = modulo(indice),
      { c } = montar(t, m),
      l = await c.leer({ modulo: 'luces' });
    assert.equal(l.ficha, 'LSZ.C' + indice);
    assert.equal(opcion(l, 'LUZ_DIA').editable, indice === '34');
    if (indice === '28')
      for (const f of l.funciones) {
        assert.match(f.motivoConsulta, /suma de control/);
        assert.deepEqual(f.opciones, []);
      }
    assert.deepEqual(m.grabados, []);
  }
});
