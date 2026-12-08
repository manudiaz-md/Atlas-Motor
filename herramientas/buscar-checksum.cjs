"use strict";

// Ayuda offline a reconstruir el perfil de checksums de una versión MS43 distinta de la 430069
// ya contrastada en checksums-ms43.js. No escribe nada: solo lee un BIN local y calcula.
//
// El problema tiene dos incógnitas por cada checksum: dónde está la semilla (o cuál es) y
// dónde terminan sus bloques. Esta herramienta resuelve cada una por separado:
//
//   - La semilla del CRC16 reflejado se deduce sin fuerza bruta: el algoritmo es lineal,
//     así que basta construir una base de 16 vectores (uno por bit) y combinarlos.
//   - La semilla de la suma de monitorización sale directa por resta, porque es una
//     acumulación aritmética simple (mod 2^32), no hay nada que buscar.
//   - El límite de un bloque si se recorre byte a byte desde un inicio conocido, anotando
//     en qué posición el valor acumulado coincide con el objetivo.
//
// Ninguna función de este archivo decide un perfil por sí sola: cada resultado hay que
// contrastarlo con una segunda lectura y con la documentación de la versión en cuestión,
// igual que exige LEEME.md para el resto de TITÁN.

const { crc } = require("../checksums-ms43.js");

function crcSobreBloques(buffer, bloques, semilla) {
  const b = new Uint8Array(buffer);
  return bloques.reduce((v, [i, j]) => crc(v, b.subarray(i, j)), semilla);
}

function sumaSobreBloques(buffer, bloques, semilla) {
  const v = new DataView(buffer);
  let s = semilla >>> 0;
  for (const [i, j] of bloques) {
    if ((j - i) % 2 !== 0) throw Error("Cada bloque de la suma de 16 bits debe tener longitud par.");
    for (let k = i; k < j; k += 2) s = (s + v.getUint16(k, true)) >>> 0;
  }
  return s;
}

// Devuelve todas las semillas de 16 bits (normalmente una sola) para las que
// crcSobreBloques(buffer, bloques, semilla) === objetivo.
function buscarSemillaCRC16(buffer, bloques, objetivo) {
  if (!(buffer instanceof ArrayBuffer)) throw Error("Se espera un ArrayBuffer con el BIN completo.");
  if (!Array.isArray(bloques) || !bloques.length) throw Error("Indica al menos un bloque [inicio, fin].");

  const longitudTotal = bloques.reduce((n, [i, j]) => n + (j - i), 0);
  const ceros = new ArrayBuffer(longitudTotal);
  let cursor = 0;
  const bloquesCeros = bloques.map(([i, j]) => {
    const len = j - i;
    const r = [cursor, cursor + len];
    cursor += len;
    return r;
  });

  // T(semilla) = crc(semilla, ceros con la misma longitud y forma): la parte del resultado
  // que depende solo de la semilla, no de los datos reales (ver docs/BUSCAR-CHECKSUM.md).
  const t = (semilla) => crcSobreBloques(ceros, bloquesCeros, semilla);
  const base = [];
  for (let bit = 0; bit < 16; bit++) base.push(t(1 << bit));

  const c0 = crcSobreBloques(buffer, bloques, 0);
  const deseado = (objetivo ^ c0) & 0xffff;

  const candidatas = [];
  for (let semilla = 0; semilla < 0x10000; semilla++) {
    let valor = 0;
    for (let bit = 0; bit < 16; bit++) if (semilla & (1 << bit)) valor ^= base[bit];
    if (valor === deseado) candidatas.push(semilla);
  }
  return candidatas;
}

// La suma de monitorización es una acumulación aritmética: la semilla no hay que buscarla,
// se despeja directamente a partir del resultado y de los datos ya conocidos.
function despejarSemillaSuma32(buffer, bloques, objetivo) {
  const sinSemilla = sumaSobreBloques(buffer, bloques, 0);
  return ((objetivo >>> 0) - sinSemilla) >>> 0;
}

// Recorre [inicio, hasta) byte a byte (crc16) o palabra a palabra (suma32) partiendo de un
// estado conocido, y devuelve cada posición donde el acumulado coincide con el objetivo:
// esas posiciones son los límites de bloque candidatos.
function buscarLimiteBloque(buffer, algoritmo, estado, inicio, objetivo, opciones = {}) {
  const hasta = opciones.hasta ?? buffer.byteLength;
  if (inicio < 0 || hasta > buffer.byteLength || inicio >= hasta) throw Error("Rango de búsqueda inválido.");

  const b = new Uint8Array(buffer);
  const v = new DataView(buffer);
  const hallados = [];

  if (algoritmo === "crc16") {
    let valor = estado & 0xffff;
    for (let i = inicio; i < hasta; i++) {
      valor = crc(valor, b.subarray(i, i + 1));
      if (valor === (objetivo & 0xffff)) hallados.push(i + 1);
    }
  } else if (algoritmo === "suma32") {
    if (inicio % 2 !== 0) throw Error("La suma de 16 bits requiere un inicio alineado a word (offset par).");
    let valor = estado >>> 0;
    for (let i = inicio; i + 2 <= hasta; i += 2) {
      valor = (valor + v.getUint16(i, true)) >>> 0;
      if (valor === (objetivo >>> 0)) hallados.push(i + 2);
    }
  } else {
    throw Error('Algoritmo no admitido: usa "crc16" o "suma32".');
  }
  return hallados;
}

// Busca dónde vive literalmente un valor de 16 o 32 bits dentro del BIN, por si la semilla
// hallada corresponde a un número que de verdad está almacenado en el archivo (poco fiable
// por sí sola: un valor de 16 bits aparece por azar unas 8 veces en un BIN de 512 KiB).
function buscarOffsetValor(buffer, valor, bits) {
  if (bits !== 16 && bits !== 32) throw Error("bits debe ser 16 o 32.");
  const v = new DataView(buffer);
  const ancho = bits / 8;
  const objetivo = bits === 16 ? valor & 0xffff : valor >>> 0;
  const hallados = [];
  for (let i = 0; i + ancho <= buffer.byteLength; i++) {
    const actual = bits === 16 ? v.getUint16(i, true) : v.getUint32(i, true);
    if (actual === objetivo) hallados.push(i);
  }
  return hallados;
}

function leerBinCompleto(ruta) {
  const fs = require("node:fs");
  const datos = fs.readFileSync(ruta);
  if (datos.length !== 524288) throw Error("Se requiere un BIN completo de 512 KiB, como en checksums-ms43.js.");
  return datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength);
}

function cli(argv) {
  const [accion, ruta, ...resto] = argv;
  if (!accion || !ruta) {
    console.error(
      "Uso:\n" +
        "  node herramientas/buscar-checksum.cjs semilla-crc16 <bin> <bloques.json> <objetivoHex>\n" +
        "  node herramientas/buscar-checksum.cjs semilla-suma32 <bin> <bloques.json> <objetivoHex>\n" +
        "  node herramientas/buscar-checksum.cjs limite <bin> <crc16|suma32> <estadoHex> <inicioHex> <objetivoHex> [hastaHex]\n" +
        "  node herramientas/buscar-checksum.cjs buscar-valor <bin> <16|32> <valorHex>\n" +
        "bloques.json: archivo con [[inicio,fin], ...] en offsets decimales o 0x...",
    );
    return 2;
  }

  const buffer = leerBinCompleto(ruta);
  const hex = (n) => "0x" + (n >>> 0).toString(16);

  if (accion === "semilla-crc16" || accion === "semilla-suma32") {
    const bloques = JSON.parse(require("node:fs").readFileSync(resto[0], "utf8")).map(([i, j]) => [Number(i), Number(j)]);
    const objetivo = Number(resto[1]);
    if (accion === "semilla-crc16") {
      const candidatas = buscarSemillaCRC16(buffer, bloques, objetivo);
      console.log(candidatas.length ? candidatas.map(hex).join(", ") : "Sin solución: revisa bloques y objetivo.");
    } else {
      console.log(hex(despejarSemillaSuma32(buffer, bloques, objetivo)));
    }
    return 0;
  }

  if (accion === "limite") {
    const [algoritmo, estadoHex, inicioHex, objetivoHex, hastaHex] = resto;
    const hallados = buscarLimiteBloque(buffer, algoritmo, Number(estadoHex), Number(inicioHex), Number(objetivoHex), {
      hasta: hastaHex ? Number(hastaHex) : undefined,
    });
    console.log(hallados.length ? hallados.map(hex).join(", ") : "Sin coincidencias en el rango indicado.");
    return 0;
  }

  if (accion === "buscar-valor") {
    const [bits, valorHex] = resto;
    const hallados = buscarOffsetValor(buffer, Number(valorHex), Number(bits));
    console.log(hallados.length ? hallados.map(hex).join(", ") : "No aparece en el archivo.");
    return 0;
  }

  console.error("Operación no reconocida: " + accion);
  return 2;
}

if (require.main === module) process.exitCode = cli(process.argv.slice(2));

module.exports = {
  crcSobreBloques,
  sumaSobreBloques,
  buscarSemillaCRC16,
  despejarSemillaSuma32,
  buscarLimiteBloque,
  buscarOffsetValor,
};
