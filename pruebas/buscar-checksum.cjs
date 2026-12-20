const assert = require("node:assert/strict");
const { test } = require("node:test");
const { crc } = require("../paginas/checksums-ms43.js");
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

function construirBinConPerfil(tam, { seedOffset, storedOffset, bloques, algoritmo, semilla }) {
  const buffer = binSintetico(tam);
  const calcular = algoritmo === "crc16" ? B.crcSobreBloques : B.sumaSobreBloques;
  const v = new DataView(buffer);
  if (algoritmo === "crc16") v.setUint16(seedOffset, semilla, true);
  else v.setUint32(seedOffset, semilla, true);
  const resultado = calcular(buffer, bloques, semilla);
  if (algoritmo === "crc16") v.setUint16(storedOffset, resultado, true);
  else v.setUint32(storedOffset, resultado, true);
  return buffer;
}

test("proponerYValidar: un solo BIN nunca confirma, queda sin contrastar", () => {
  const bloques = [[1000, 2000]];
  const buffer = construirBinConPerfil(4096, { seedOffset: 100, storedOffset: 200, bloques, algoritmo: "crc16", semilla: 0x55aa });
  const r = B.proponerYValidar({ buffers: [buffer], algoritmo: "crc16", bloques, storedOffset: 200 });
  assert.equal(r.estado, "sin_contrastar");
  assert.ok(r.candidatosDireccion.includes(100));
});

test("proponerYValidar (crc16): confirma cuando la dirección sobrevive a un segundo BIN independiente", () => {
  const bloques = [[1000, 2000]];
  const opciones = { seedOffset: 300, storedOffset: 400, bloques, algoritmo: "crc16", semilla: 0xbeef };
  const a = construirBinConPerfil(4096, opciones);
  const b = construirBinConPerfil(4096, opciones); // mismo "firmware": misma estructura, mismo relleno base
  const r = B.proponerYValidar({ buffers: [a, b], algoritmo: "crc16", bloques, storedOffset: 400 });
  assert.equal(r.estado, "confirmado");
  assert.equal(r.direccionSemilla, 300);
});

test("proponerYValidar: bloques equivocados no sobreviven al segundo BIN", () => {
  const bloques = [[1000, 2000]];
  const opciones = { seedOffset: 300, storedOffset: 400, bloques, algoritmo: "crc16", semilla: 0xbeef };
  const a = construirBinConPerfil(4096, opciones);
  const b = construirBinConPerfil(4096, opciones);
  // "a" se contrasta con bloques distintos a los que de verdad se usaron para calcular su resultado.
  const r = B.proponerYValidar({ buffers: [a, b], algoritmo: "crc16", bloques: [[1500, 2000]], storedOffset: 400 });
  assert.equal(r.estado, "sin_candidatos");
});

test("proponerYValidar: con dos candidatos que sobreviven, reporta ambiguo en vez de elegir uno", () => {
  const bloques = [[1000, 2000]];
  const buffer = binSintetico(4096);
  const v = new DataView(buffer);
  const semilla = 0x4242;
  v.setUint16(300, semilla, true);
  v.setUint16(310, semilla, true); // misma semilla repetida a propósito en dos direcciones
  const objetivo = B.crcSobreBloques(buffer, bloques, semilla);
  v.setUint16(400, objetivo, true);
  const r = B.proponerYValidar({ buffers: [buffer, buffer.slice(0)], algoritmo: "crc16", bloques, storedOffset: 400 });
  assert.equal(r.estado, "ambiguo");
  // Al menos las dos direcciones plantadas deben sobrevivir (puede haber alguna coincidencia
  // adicional por azar con el relleno sintético; eso solo refuerza que no hay que elegir una sola).
  assert.ok(r.candidatosDireccion.includes(300));
  assert.ok(r.candidatosDireccion.includes(310));
  assert.ok(r.candidatosDireccion.length >= 2);
});

test("proponerYValidar (suma32): la resta ya no basta por sí sola, hace falta sobrevivir al contraste", () => {
  const bloques = [
    [0, 400],
    [1000, 1600],
  ];
  // Semilla y resultado fuera de los bloques sumados: si el checksum se guardase dentro de su
  // propio rango, se incluiría a sí mismo como dato, que es justo el error que esto evita.
  const opciones = { seedOffset: 1800, storedOffset: 2000, bloques, algoritmo: "suma32", semilla: 0x9a1f0033 };
  const a = construirBinConPerfil(4096, opciones);
  const b = construirBinConPerfil(4096, opciones);
  const confirmado = B.proponerYValidar({ buffers: [a, b], algoritmo: "suma32", bloques, storedOffset: 2000, bitsSemilla: 32 });
  assert.equal(confirmado.estado, "confirmado");

  const rangoInventado = [[0, 800]];
  const fallido = B.proponerYValidar({ buffers: [a, b], algoritmo: "suma32", bloques: rangoInventado, storedOffset: 2000, bitsSemilla: 32 });
  assert.equal(fallido.estado, "sin_candidatos");
});

test("fallaAlMutar detecta un control negativo correcto y uno que no cubre nada", () => {
  const bloques = [[1000, 2000]];
  const opciones = { seedOffset: 300, storedOffset: 400, bloques, algoritmo: "crc16", semilla: 0xbeef };
  const buffer = construirBinConPerfil(4096, opciones);

  assert.equal(
    B.fallaAlMutar({ buffer, algoritmo: "crc16", bloques, storedOffset: 400, seedOffset: 300, posicion: 1500 }),
    true,
  );
  // Mutar fuera del bloque cubierto: el control debe delatar que esa posición no influye.
  assert.equal(
    B.fallaAlMutar({ buffer, algoritmo: "crc16", bloques, storedOffset: 400, seedOffset: 300, posicion: 3000 }),
    false,
  );
});
