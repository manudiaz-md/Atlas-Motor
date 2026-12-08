const assert = require("node:assert/strict");
const { test } = require("node:test");
const { crc } = require("../checksums-ms43.js");
const B = require("../herramientas/buscar-checksum.cjs");

function binSintetico(tam) {
  const a = new Uint8Array(tam);
  for (let i = 0; i < tam; i++) a[i] = (i * 37 + 11) & 0xff;
  return a.buffer;
}

test("buscarSemillaCRC16 recupera la semilla real para bloques contiguos y con huecos", () => {
  const buffer = binSintetico(4096);
  const semillaReal = 0x1234;

  const bloquesContiguos = [[100, 600]];
  const objetivoA = B.crcSobreBloques(buffer, bloquesContiguos, semillaReal);
  assert.deepEqual(B.buscarSemillaCRC16(buffer, bloquesContiguos, objetivoA), [semillaReal]);

  const bloquesConHuecos = [
    [0, 200],
    [500, 900],
    [1200, 1203],
  ];
  const objetivoB = B.crcSobreBloques(buffer, bloquesConHuecos, semillaReal);
  assert.deepEqual(B.buscarSemillaCRC16(buffer, bloquesConHuecos, objetivoB), [semillaReal]);
});

test("buscarSemillaCRC16 exige al menos un bloque y un ArrayBuffer real", () => {
  const buffer = binSintetico(1024);
  assert.throws(() => B.buscarSemillaCRC16(buffer, [], 0), /al menos un bloque/);
  assert.throws(() => B.buscarSemillaCRC16(new Uint8Array(buffer), [[0, 10]], 0), /ArrayBuffer/);
});

test("buscarSemillaCRC16 da una única candidata: el CRC16 reflejado es biyectivo en la semilla", () => {
  const buffer = binSintetico(1024);
  for (const objetivo of [0, 1, 0xabcd, 0xffff]) {
    assert.equal(B.buscarSemillaCRC16(buffer, [[0, 100]], objetivo).length, 1);
  }
});

test("despejarSemillaSuma32 recupera la semilla exacta por resta, sin búsqueda", () => {
  const buffer = binSintetico(2048);
  const bloques = [
    [0, 400],
    [1000, 1600],
  ];
  const semillaReal = 0x9a1f0033;
  const objetivo = B.sumaSobreBloques(buffer, bloques, semillaReal);
  assert.equal(B.despejarSemillaSuma32(buffer, bloques, objetivo), semillaReal >>> 0);
});

test("buscarLimiteBloque (crc16) encuentra el final exacto de un bloque", () => {
  const buffer = binSintetico(4096);
  const inicio = 300,
    finReal = 900,
    estado = 0x4a7b;
  const objetivo = crc(estado, new Uint8Array(buffer).subarray(inicio, finReal));
  const hallados = B.buscarLimiteBloque(buffer, "crc16", estado, inicio, objetivo);
  assert.ok(hallados.includes(finReal));
});

test("buscarLimiteBloque (suma32) exige inicio alineado y encuentra el final", () => {
  const buffer = binSintetico(4096);
  assert.throws(() => B.buscarLimiteBloque(buffer, "suma32", 0, 301, 0), /alineado/);

  const inicio = 300,
    finReal = 900,
    estado = 7;
  const objetivo = B.sumaSobreBloques(buffer, [[inicio, finReal]], estado);
  const hallados = B.buscarLimiteBloque(buffer, "suma32", estado, inicio, objetivo);
  assert.ok(hallados.includes(finReal));
});

test("buscarOffsetValor localiza un valor plantado y rechaza anchos no admitidos", () => {
  const buffer = binSintetico(4096);
  const v = new DataView(buffer);
  v.setUint16(777, 0xbeef, true);
  v.setUint32(2000, 0x0a0b0c0d, true);
  assert.ok(B.buscarOffsetValor(buffer, 0xbeef, 16).includes(777));
  assert.ok(B.buscarOffsetValor(buffer, 0x0a0b0c0d, 32).includes(2000));
  assert.throws(() => B.buscarOffsetValor(buffer, 0, 8), /16 o 32/);
});

test("rechaza bloques de longitud impar en la suma de 16 bits", () => {
  const buffer = binSintetico(64);
  assert.throws(() => B.sumaSobreBloques(buffer, [[0, 5]], 0), /longitud par/);
});
