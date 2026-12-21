'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');
const { marcos, preferencias, diccionario } = require('../herramientas/codificacion-catalogo.cjs');
const catalogo = require('../paginas/codificacion-catalogo.js');
const referencia = require('../docs/fichas/codificacion-preferencias-e46.json');

test('la copia de navegador coincide con los metadatos de docs', () => {
  assert.deepEqual(catalogo, referencia);
  assert.match(catalogo.huellaInventario, /^[a-f0-9]{64}$/);
});

const word = (n) => Buffer.from([n & 255, n >>> 8]);
const str = (v) => Buffer.from(v + '\0', 'ascii');
function marco(t, ...payload) {
  const b = Buffer.concat(payload);
  const contenido = Buffer.concat([Buffer.from([b.length]), word(t), b]);
  return Buffer.concat([contenido, Buffer.from([contenido.reduce((crc, x) => crc ^ x, 0)])]);
}
function definicion(id, nombre, formato, campos) {
  return [
    marco(0x300, word(id), str(nombre)),
    marco(0x400, str(formato)),
    marco(0x500, str(campos)),
  ];
}
const fichero = (defs, rows) =>
  Buffer.concat([marco(0x100), marco(0x200), ...defs.flat(), marco(0xff00), ...rows]);
const defTabla = () => definicion(1, 'SWT_EINTRAG', 'WS', 'KEYID,KEYWORD');
const defModulo = () => [
  definicion(15, 'PARZUWEISUNG_PSW1', 'W(B)', 'PSW,DATUM'),
  definicion(
    18,
    'PARZUWEISUNG_FSW',
    '{L}LWW{B}(B){B}{B}',
    'BLOCKNR,WORTADR,BYTEADR,FSW,INDEX,MASKE,EINHEIT,INDIVID',
  ),
];
const fsw = (n) => marco(18, Buffer.alloc(7), word(n), Buffer.alloc(5));
const psw = (n) => marco(15, word(n), Buffer.alloc(2));

test('catálogo de preferencias muestra solo módulos respaldados y huella reproducible', () => {
  const { huella, ...carga } = catalogo;
  assert.equal(huella, createHash('sha256').update(JSON.stringify(carga)).digest('hex'));
  assert.equal(catalogo.recuentoInventario, 153);
  assert.deepEqual(Object.keys(catalogo.modulos), ['gm5', 'lsz', 'ike', 'ihka']);
  assert.ok(Object.values(catalogo.fuentes).every((x) => /^[a-f0-9]{64}$/.test(x)));
  assert.match(JSON.stringify(catalogo), /KOMFORTSCHLIESSUNG_FB|TEMPERATUR_EINHEIT/);
  assert.doesNotMatch(JSON.stringify(catalogo), /WORTADR|BYTEADR|MASKE|ANLIEFER|DATUM|bastidor/i);
  for (const modulo of Object.values(catalogo.modulos)) {
    assert.ok(Object.hasOwn(catalogo.fuentes, modulo.archivo));
    assert.ok(modulo.funciones.some((f) => f.editable));
    for (const f of modulo.funciones)
      if (f.editable) assert.equal(f.opciones[0].id, f.fabricaDemo);
      else assert.deepEqual(f.opciones, []);
  }
});

test('solo conserva palabras y opciones asociadas a filas permitidas, y usa intersección si se repiten', () => {
  const filtros = new Set(['A_PREFERENCIA']);
  const globals = fichero(
    [defTabla()],
    [marco(1, word(1), str('A_PREFERENCIA')), marco(1, word(2), str('OMITIR_OTRA'))],
  );
  const claves = diccionario(globals, (x) => filtros.has(x));
  assert.deepEqual([...claves], [[1, 'A_PREFERENCIA']]);
  const m = fichero(defModulo(), [fsw(1), psw(2), psw(9), fsw(2), psw(5), fsw(1), psw(2)]);
  const resultado = preferencias(
    m,
    filtros,
    claves,
    new Map([
      [2, 'activo'],
      [5, 'ignorar'],
      [9, 'inactivo'],
    ]),
  );
  assert.deepEqual([...resultado], [['A_PREFERENCIA', ['activo']]]);
});

test('un fichero truncado o alterado no produce metadatos verificables', () => {
  const b = fichero([defTabla()], [marco(1, word(1), str('A'))]);
  assert.throws(() => marcos(b.subarray(0, b.length - 1)), /incompleto/);
  b[b.length - 2] ^= 1;
  assert.throws(() => marcos(b), /marco incorrecto/);
});

test('PDC y RLS son candidatos con huellas; ni estos ni radio/DME se activan', () => {
  const candidatos = Object.fromEntries(catalogo.candidatas.map((x) => [x.id, x]));
  assert.deepEqual(candidatos.pdc.referencias.map((r) => r.archivo), ['PDC.C01', 'PDC.C02', 'PDC.C03']);
  assert.deepEqual(candidatos.rls.referencias.map((r) => r.archivo), ['RLS.C02']);
  assert.deepEqual(candidatos.radio.referencias, []);
  assert.deepEqual(candidatos.motor.referencias, []);
  for (const [id, candidato] of Object.entries(candidatos)) {
    assert.equal(catalogo.modulos[id], undefined);
    for (const ref of candidato.referencias) assert.match(catalogo.fuentes[ref.archivo], /^[a-f0-9]{64}$/);
  }
});
