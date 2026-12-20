"use strict";

// Interfaz de terminal para reconstruir el perfil de checksums de una versión MS43 distinta
// de la 430069 ya contrastada en checksums-ms43.js. No escribe nada: solo lee un BIN local y
// calcula. La lógica vive en ../buscar-checksum.js (compartida con la sección "Buscar perfil
// de checksum" de Performance.html); este archivo solo añade la lectura de archivos y el CLI.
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
// proponerYValidar() es la función que de verdad contrasta: exige varios BIN independientes de
// la misma versión, usa uno para generar candidatos y los demás para confirmarlos sin volver a
// ajustar nada. Con un solo BIN, marca el resultado como "sin_contrastar" en vez de darlo por
// bueno. Ver docs/BUSCAR-CHECKSUM.md para el método completo.

const {
  crcSobreBloques,
  sumaSobreBloques,
  buscarSemillaCRC16,
  despejarSemillaSuma32,
  buscarLimiteBloque,
  buscarOffsetValor,
  leer,
  proponerYValidar,
  fallaAlMutar,
} = require("../paginas/buscar-checksum.js");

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
        "bloques.json: archivo con [[inicio,fin], ...] en offsets decimales o 0x...\n" +
        "También disponible sin terminal: sección «Buscar perfil de checksum» en Performance.html.",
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
