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
// Las funciones de más abajo (buscarSemillaCRC16, despejarSemillaSuma32...) solo generan
// candidatos a partir de UN archivo: con un solo BIN, un candidato que cuadra no demuestra que
// los bloques elegidos sean los reales — sobre todo en la suma de 32 bits, donde la resta
// siempre encuentra una semilla, acierte o no el rango. proponerYValidar() es la función que
// de verdad contrasta: exige varios BIN independientes de la misma versión, usa uno para
// generar candidatos y los demás para confirmarlos sin volver a ajustar nada. Con un solo BIN,
// marca el resultado como "sin_contrastar" en vez de darlo por bueno.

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

function leer(buffer, offset, bits) {
  if (bits !== 16 && bits !== 32) throw Error("bits debe ser 16 o 32.");
  const v = new DataView(buffer);
  return bits === 16 ? v.getUint16(offset, true) : v.getUint32(offset, true);
}

// Genera candidatos a partir de un BIN y los contrasta contra el resto, en vez de confiar en
// el ajuste de uno solo (ver docs/BUSCAR-CHECKSUM.md § "Por qué un solo BIN no basta").
//
// Paso 1: con el primer BIN, deduce qué valor de semilla reproduce el resultado almacenado
// para los bloques propuestos, y busca en ese mismo archivo las direcciones donde ese valor
// aparece literalmente — son los candidatos a "dirección de la semilla".
// Paso 2 (solo si hay más BIN): para cada candidato, comprueba que LEER la semilla desde esa
// misma dirección en cada BIN adicional, sin volver a ajustar nada, reproduce el resultado
// almacenado en ese otro archivo. Un candidato que no sobrevive a esta comprobación se descarta.
//
// Con un solo BIN no hay nada que contrastar: el resultado se marca "sin_contrastar", nunca
// "confirmado". Con varios, si más de un candidato sobrevive, el estado es "ambiguo" — TITÁN
// no debe elegir uno por su cuenta en ese caso, igual que esta herramienta tampoco lo hace.
function proponerYValidar({ buffers, algoritmo, bloques, storedOffset, bitsSemilla = 16 }) {
  if (!Array.isArray(buffers) || !buffers.length) throw Error("Indica al menos un BIN.");
  if (algoritmo !== "crc16" && algoritmo !== "suma32") throw Error('algoritmo debe ser "crc16" o "suma32".');

  const calcular = algoritmo === "crc16" ? crcSobreBloques : sumaSobreBloques;
  const [entrenamiento, ...resto] = buffers;
  const objetivoEntrenamiento = leer(entrenamiento, storedOffset, algoritmo === "crc16" ? 16 : 32);

  const valorSemilla =
    algoritmo === "crc16"
      ? buscarSemillaCRC16(entrenamiento, bloques, objetivoEntrenamiento)[0]
      : despejarSemillaSuma32(entrenamiento, bloques, objetivoEntrenamiento);

  const direcciones = buscarOffsetValor(entrenamiento, valorSemilla, bitsSemilla);

  if (!resto.length) {
    return {
      estado: "sin_contrastar",
      aviso: "Solo hay un BIN: estos candidatos ajustan ese archivo, pero no demuestran que el rango sea el real.",
      valorSemilla,
      candidatosDireccion: direcciones,
    };
  }

  const sobreviven = direcciones.filter((direccion) =>
    resto.every((buf) => {
      const semilla = leer(buf, direccion, bitsSemilla);
      const objetivo = leer(buf, storedOffset, algoritmo === "crc16" ? 16 : 32);
      return calcular(buf, bloques, semilla) === objetivo;
    }),
  );

  if (!sobreviven.length) {
    return { estado: "sin_candidatos", aviso: "Ningún candidato se sostiene en los demás BIN: revisa bloques o la dirección del resultado." };
  }
  if (sobreviven.length > 1) {
    return { estado: "ambiguo", aviso: "Varias direcciones de semilla sobreviven a la contrastación. No elijas una por tu cuenta.", candidatosDireccion: sobreviven };
  }
  return { estado: "confirmado", direccionSemilla: sobreviven[0], contrastadoCon: resto.length };
}

// Control negativo: sobre una COPIA en memoria, cambia un byte dentro de un bloque propuesto
// y comprueba que el resultado deja de coincidir. Si sigue coincidiendo, los bloques no cubren
// de verdad esa posición (o el cálculo no depende de ella), y el perfil propuesto es sospechoso.
// No modifica el archivo original en ningún caso.
function fallaAlMutar({ buffer, algoritmo, bloques, storedOffset, seedOffset, posicion, bitsSemilla = 16 }) {
  const calcular = algoritmo === "crc16" ? crcSobreBloques : sumaSobreBloques;
  const bits = algoritmo === "crc16" ? 16 : 32;
  const semilla = leer(buffer, seedOffset, bitsSemilla);
  const objetivo = leer(buffer, storedOffset, bits);
  if (calcular(buffer, bloques, semilla) !== objetivo) throw Error("El BIN original no verifica: revisa semilla, bloques y objetivo antes del control.");

  const copia = buffer.slice(0);
  new Uint8Array(copia)[posicion] ^= 0xff;
  const semillaMutada = leer(copia, seedOffset, bitsSemilla);
  return calcular(copia, bloques, semillaMutada) !== objetivo;
}

function leerBinCompleto(ruta) {
  const fs = require("node:fs");
  const datos = fs.readFileSync(ruta);
  if (datos.length !== 524288) throw Error("Se requiere un BIN completo de 512 KiB, como en checksums-ms43.js.");
  return datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength);
}

function cli(argv) {
  const [accion, ...resto0] = argv;

  if (accion === "proponer") {
    const [bloquesPath, algoritmo, storedOffsetHex, ...rutas] = resto0;
    if (!rutas.length) {
      console.error(
        "Uso: node herramientas/buscar-checksum.cjs proponer <bloques.json> <crc16|suma32> <storedOffsetHex> <bin1> [bin2] [bin3...]\n" +
          "Con un solo bin, el resultado queda marcado como sin contrastar.",
      );
      return 2;
    }
    const bloques = JSON.parse(require("node:fs").readFileSync(bloquesPath, "utf8")).map(([i, j]) => [Number(i), Number(j)]);
    const buffers = rutas.map(leerBinCompleto);
    const resultado = proponerYValidar({ buffers, algoritmo, bloques, storedOffset: Number(storedOffsetHex) });
    const hex = (n) => "0x" + (n >>> 0).toString(16);
    const formateado = { ...resultado };
    if ("valorSemilla" in formateado) formateado.valorSemilla = hex(formateado.valorSemilla);
    if ("direccionSemilla" in formateado) formateado.direccionSemilla = hex(formateado.direccionSemilla);
    if ("candidatosDireccion" in formateado) formateado.candidatosDireccion = formateado.candidatosDireccion.map(hex);
    console.log(JSON.stringify(formateado, null, 2));
    return 0;
  }

  const [, ruta, ...resto] = argv;
  if (!accion || !ruta) {
    console.error(
      "Uso:\n" +
        "  node herramientas/buscar-checksum.cjs proponer <bloques.json> <crc16|suma32> <storedOffsetHex> <bin1> [bin2...]\n" +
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
  leer,
  proponerYValidar,
  fallaAlMutar,
};
