'use strict';
/* Lector de los datos de codificación de BMW (DATEN\E46) instalados con NCS Expert. Solo lee. */
const fs = require('node:fs'),
  path = require('node:path');

const MAX_ARCHIVO = 2 * 1024 * 1024;

function texto(b) {
  const fin = b.indexOf(0);
  return fin < 0 ? '' : b.toString('latin1', 0, fin);
}
/* Cada marco: longitud, tipo, carga y XOR de control. Primero las definiciones y luego las filas. */
function marcos(bytes) {
  const data = [],
    bloques = new Map();
  let def = null,
    datos = false,
    i = 0,
    contador = 0;
  while (i < bytes.length) {
    const n = bytes[i],
      final = i + n + 4;
    if (final > bytes.length) throw Error('Marco incompleto.');
    const tipo = bytes.readUInt16LE(i + 1),
      carga = bytes.subarray(i + 3, final - 1);
    let crc = 0;
    for (let j = i; j < final - 1; j++) crc ^= bytes[j];
    if (crc !== bytes[final - 1]) throw Error('Control de marco incorrecto.');
    i = final;
    if (contador++ < 2) {
      if (tipo !== contador * 0x100) throw Error('Cabecera DATEN no admitida.');
      continue;
    }
    if (!datos && tipo === 0x300 && carga.length >= 3) {
      if (def && def.length !== 3) throw Error('Definición incompleta.');
      const id = carga.readUInt16LE();
      if (bloques.has(id)) throw Error('Definición duplicada.');
      def = [texto(carga.subarray(2))];
      bloques.set(id, def);
    } else if (!datos && def && [0x400, 0x500].includes(tipo)) {
      if (def.length !== (tipo === 0x400 ? 1 : 2)) throw Error('Orden de definición incorrecto.');
      def.push(texto(carga));
    } else if (!datos && tipo === 0xff00 && carga.length === 0 && def?.length === 3) datos = true;
    else if (datos && bloques.has(tipo)) data.push([tipo, carga]);
    else throw Error('Secuencia DATEN no admitida.');
  }
  if (!datos) throw Error('No hay parte de datos.');
  return { data, bloques };
}
function tabla(bloques, nombre, formato, columnas) {
  const encontrados = [...bloques].filter(([, [valor]]) => valor === nombre);
  if (encontrados.length !== 1 || encontrados[0][1].slice(1).join() !== [formato, columnas].join())
    throw Error('No se reconoce la tabla ' + nombre + '.');
  return encontrados[0][0];
}
/* SWTFSW / SWTPSW: número de palabra clave → nombre. */
function diccionario(bytes) {
  const { data, bloques } = marcos(bytes);
  const id = tabla(bloques, 'SWT_EINTRAG', 'WS', 'KEYID,KEYWORD');
  const palabras = new Map();
  for (const [tipo, fila] of data)
    if (tipo === id && fila.length >= 3) palabras.set(fila.readUInt16LE(), texto(fila.subarray(2)));
  return palabras;
}
function leerArchivo(ruta) {
  const st = fs.lstatSync(ruta);
  if (!st.isFile() || st.isSymbolicLink() || st.size > MAX_ARCHIVO)
    throw Error('Archivo de datos no admitido.');
  return fs.readFileSync(ruta);
}
/* Ficha completa de un módulo: qué bloques tiene, dónde está cada función y con qué bits. */
function mapa(bytes, claves, valores) {
  const { data, bloques } = marcos(bytes);
  const nombreDe = (tipo) => bloques.get(tipo)[0];
  const f = tabla(
      bloques,
      'PARZUWEISUNG_FSW',
      '{L}LWW{B}(B){B}{B}',
      'BLOCKNR,WORTADR,BYTEADR,FSW,INDEX,MASKE,EINHEIT,INDIVID',
    ),
    p = tabla(bloques, 'PARZUWEISUNG_PSW1', 'W(B)', 'PSW,DATUM'),
    org = tabla(bloques, 'SPEICHERORG', 'SS', 'STRUKTUR,TYP');
  const salida = { estructura: null, tipo: null, bloques: [], funciones: [] };
  // Dirección: número de bloque opcional, dirección y longitud.
  const lugar = (fila) => {
    if (![0, 1].includes(fila[0]) || fila.length < (fila[0] ? 11 : 7))
      throw Error('Dirección incompleta.');
    const i = fila[0] ? 5 : 1;
    return {
      bloque: fila[0] ? fila.readUInt32LE(1) : 0,
      direccion: fila.readUInt32LE(i),
      longitud: fila.readUInt16LE(i + 4),
      fin: i + 6,
    };
  };
  let actual = null,
    zona = null;
  for (const [tipo, fila] of data) {
    if (tipo === org) {
      salida.estructura = texto(fila);
      salida.tipo = texto(fila.subarray(salida.estructura.length + 1));
    } else if (/^(CODIER|HERSTELLER|RESERVIERT)DATENBLOCK$/.test(nombreDe(tipo))) {
      const { fin, ...l } = lugar(fila);
      zona = { ...l, codificable: nombreDe(tipo) === 'CODIERDATENBLOCK' };
      salida.bloques.push(zona);
    } else if (tipo === f) {
      const { fin, ...l } = lugar(fila),
        clave = claves.get(fila.readUInt16LE(fin)),
        m = fin + 3 + fila[fin + 2],
        n = fila.readUInt16LE(m);
      if (!n || fila.length < m + 2 + n) throw Error('Máscara incompleta.');
      const corta = fila.subarray(m + 2, m + 2 + n);
      actual = null;
      if (!clave || !zona) continue;
      // Una máscara de un byte vale para toda la función.
      const mascara = Buffer.from(Array.from({ length: l.longitud }, (_, i) => corta[i % n]));
      actual = { clave, ...l, codificable: zona.codificable, mascara, opciones: [] };
      salida.funciones.push(actual);
    } else if (tipo === p) {
      const id = valores.get(fila.readUInt16LE()),
        datos = fila.subarray(4);
      if (datos.length !== fila.readUInt16LE(2)) throw Error('Opción incompleta.');
      const bits = actual && colocar(datos, actual.mascara, salida.estructura);
      if (id && bits && !actual.opciones.some((o) => o.datos.equals(bits)))
        actual.opciones.push({ id, datos: bits });
    } else actual = null;
  }
  if (!['BYTE', 'WORDMSB'].includes(salida.estructura) || !['BLOCK', 'FREI'].includes(salida.tipo))
    throw Error('Organización de memoria no admitida.');
  return salida;
}
/* El valor de la ficha viene sin desplazar: se lleva a los bits que marca la máscara. */
function colocar(datos, mascara, estructura) {
  if (datos.length !== mascara.length) return null;
  const paso = estructura === 'WORDMSB' && mascara.length % 2 === 0 ? 2 : 1,
    salida = Buffer.alloc(mascara.length);
  for (let i = 0; i < mascara.length; i += paso) {
    const m = mascara.readUIntBE(i, paso),
      v = datos.readUIntBE(i, paso);
    if (!m && v) return null;
    const puesto = m ? v * (m & -m) : 0;
    if (puesto >= 256 ** paso || puesto & ~m) return null;
    salida.writeUIntBE(puesto, i, paso);
  }
  return salida;
}
/* Fichas de una carpeta DATEN, leídas solo cuando hacen falta. */
function abrirDaten(dir) {
  const nombres = fs.readdirSync(dir),
    guardadas = new Map();
  const dic = (patron) => {
    const n = nombres.find((x) => patron.test(x));
    if (!n) throw Error('Faltan los nombres de funciones de NCS Expert.');
    return diccionario(leerArchivo(path.join(dir, n)));
  };
  const claves = dic(/^SWTFSW\d\d\.DAT$/i),
    valores = dic(/^SWTPSW\d\d\.DAT$/i);
  return {
    ficha(familia, indice) {
      const archivo = nombres.find((n) => n.toUpperCase() === familia + '.C' + indice);
      if (!archivo) return null;
      if (!guardadas.has(archivo))
        guardadas.set(archivo, {
          archivo,
          ...mapa(leerArchivo(path.join(dir, archivo)), claves, valores),
        });
      return guardadas.get(archivo);
    },
  };
}
module.exports = { marcos, diccionario, mapa, colocar, abrirDaten };
