'use strict';
// Análisis determinista de archivos: BIN, checksums, hexadecimal, codificación y curvas.
const { sha256, fallar, noDisponible } = require('./base.cjs');
const Checksums = require('../../paginas/checksums-ms43.js');
const Firmware = require('../../paginas/firmware-ms43.js');
const Trazas = require('../../paginas/trazas-ncs.js');

const hx = (n, w = 0) => '0x' + n.toString(16).toUpperCase().padStart(w, '0');
const arrayBuffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const comoFile = (b) => ({
  size: b.length,
  slice: (a, z) => ({ arrayBuffer: async () => arrayBuffer(b.subarray(a, z)) }),
});

async function identificarFirmware(bytes) {
  try {
    return await Firmware.leer(comoFile(bytes));
  } catch (e) {
    return { estado: 'no_identificado', tamano: bytes.length, nota: e.message };
  }
}

/* Un tamaño correcto no acredita una lectura: casi todo FF es memoria sin programar. */
function avisoVacio(bytes) {
  let relleno = 0;
  for (const v of bytes) if (v === 0xff) relleno++;
  const proporcionFF = relleno / bytes.length;
  return {
    proporcionFF: Number(proporcionFF.toFixed(4)),
    ...(proporcionFF > 0.95
      ? { avisoContenido: 'El archivo está casi vacío (más del 95 % es FF). No parece una lectura útil: no lo des por bueno aunque el tamaño y la familia coincidan.' }
      : {}),
  };
}

async function analizarBin(bytes) {
  return {
    bytes: bytes.length,
    sha256: sha256(bytes),
    ...avisoVacio(bytes),
    identificacion: await identificarFirmware(bytes),
  };
}

function regiones(a, b, max = 200) {
  const out = [];
  let inicio = -1,
    distintos = 0;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i <= n; i++) {
    const d = i < n && a[i] !== b[i];
    if (d) distintos++;
    if (d && inicio < 0) inicio = i;
    if (!d && inicio >= 0) {
      if (out.length < max)
        out.push({
          desde: hx(inicio, 5),
          hasta: hx(i - 1, 5),
          bytes: i - inicio,
          antes: a.subarray(inicio, Math.min(i, inicio + 16)).toString('hex'),
          despues: b.subarray(inicio, Math.min(i, inicio + 16)).toString('hex'),
        });
      else out.truncado = true;
      inicio = -1;
    }
  }
  return { bytesDistintos: distintos, regiones: out, listaTruncada: out.truncado === true };
}

async function compararBin(a, b) {
  return {
    a: await analizarBin(a),
    b: await analizarBin(b),
    mismoTamano: a.length === b.length,
    ...regiones(a, b),
  };
}

function verificarChecksum(bytes) {
  try {
    return Checksums.verificar(arrayBuffer(bytes));
  } catch (e) {
    noDisponible('Sin algoritmo verificado para este archivo: ' + e.message);
  }
}

/* Corrige solo los cuatro cálculos verificados del perfil MS430069, sobre una copia.
   Primero las sumas: sus valores quedan dentro de los tramos cubiertos por los CRC. */
function corregirChecksum(original) {
  const antes = verificarChecksum(original);
  const b = Buffer.from(original);
  const destino = {
    'Suma de monitorización de calibración': [0x72ffc, 4],
    'Suma de monitorización de programa': [0x6fdae, 4],
    'CRC16 de calibración': [0x73fe0, 2],
    'CRC16 de programa': [0x6fde0, 2],
  };
  for (const prefijo of ['Suma', 'CRC16'])
    for (const nombre of Object.keys(destino).filter((n) => n.startsWith(prefijo))) {
      const c = verificarChecksum(b).comprobaciones.find((x) => x.nombre === nombre);
      const [at, n] = destino[nombre];
      b.writeUIntLE(Number(c.calculado), at, n);
    }
  const despues = verificarChecksum(b);
  if (!despues.coincide) fallar('No se pudo cerrar la corrección. No se genera ningún archivo.');
  return { antes, despues, bytes: b, cambios: regiones(original, b) };
}

/* Conversiones puras: no asignan significado BMW a ningún byte. */
function interpretarHex(texto) {
  const limpio = String(texto).replace(/0x/gi, '').replace(/[\s,;:]/g, '');
  if (!/^(?:[0-9a-f]{2}){1,64}$/i.test(limpio))
    fallar('Introduce de 1 a 64 bytes en hexadecimal, con dos cifras por byte.');
  const b = Buffer.from(limpio, 'hex');
  const out = {
    bytes: [...b],
    binario: [...b].map((v) => v.toString(2).padStart(8, '0')),
    ascii: [...b].map((v) => (v >= 32 && v < 127 ? String.fromCharCode(v) : '.')).join(''),
  };
  if (b.length <= 6) {
    out.sinSignoBE = b.readUIntBE(0, b.length);
    out.sinSignoLE = b.readUIntLE(0, b.length);
    out.conSignoBE = b.readIntBE(0, b.length);
    out.conSignoLE = b.readIntLE(0, b.length);
  }
  out.nota = 'Conversión numérica. No indica qué parámetro de la centralita representa.';
  return out;
}

function leerTraza(bytes, modulo) {
  return Trazas.parsearTraza(bytes.toString('latin1'), { modulo, origen: 'importado' });
}
function compararCodificacion(a, b, modulo) {
  return { modulo, cambios: Trazas.compararOpciones(leerTraza(a, modulo), leerTraza(b, modulo)) };
}

/* FSW_PSW.MAN: cada función y, en la línea siguiente con sangría, su valor. */
function prepararMan(bytes, modulo, cambios) {
  const base = leerTraza(bytes, modulo);
  if (!Array.isArray(cambios) || !cambios.length) fallar('Indica al menos un cambio.');
  const actuales = new Map(base.opciones.map((o) => [o.nombre.toUpperCase(), o]));
  const vistos = new Set();
  const aplicados = cambios.map(({ nombre, valor }) => {
    const o = actuales.get(String(nombre).toUpperCase());
    if (!o) fallar('La función no aparece en la traza original: ' + nombre);
    if (vistos.has(o.nombre)) fallar('Función repetida: ' + o.nombre);
    vistos.add(o.nombre);
    if (!/^[A-Za-z0-9][A-Za-z0-9_./%-]{0,39}$/.test(valor)) fallar('Valor no válido: ' + valor);
    if (valor === o.valor) fallar('El valor de ' + o.nombre + ' no cambia.');
    return { nombre: o.nombre, antes: o.valor, despues: valor };
  });
  const man = aplicados.map((c) => c.nombre + '\r\n\t' + c.despues + '\r\n').join('');
  return {
    man,
    cambios: aplicados,
    validacion: {
      funcionesEnOriginal: true,
      valoresContrastadosConSpDaten: false,
      aviso:
        'TITÁN no dispone de los SP-Daten: no puede confirmar que esos valores existan para este hardware. Compruébalos en NCS Expert antes de codificar.',
    },
  };
}

/* Vuelve a los valores originales las funciones que cambiaron en la traza actual. */
function prepararRestauracion(original, actual, modulo) {
  const antes = new Map(leerTraza(original, modulo).opciones.map((o) => [o.nombre, o.valor]));
  const ahora = leerTraza(actual, modulo).opciones;
  const presentes = new Set(ahora.map((o) => o.nombre));
  const cambios = ahora
    .filter((o) => antes.has(o.nombre) && antes.get(o.nombre) !== o.valor)
    .map((o) => ({ nombre: o.nombre, valor: antes.get(o.nombre) }));
  const sinPareja = {
    soloEnOriginal: [...antes.keys()].filter((n) => !presentes.has(n)),
    soloEnActual: [...presentes].filter((n) => !antes.has(n)),
  };
  if (!cambios.length)
    return { cambios, sinPareja, nota: 'Las funciones comunes ya tienen el valor original.' };
  return { ...prepararMan(actual, modulo, cambios), sinPareja };
}

function simularCodificacion(bytes, modulo, cambios) {
  const { cambios: aplicados, validacion } = prepararMan(bytes, modulo, cambios);
  const nuevos = new Map(aplicados.map((c) => [c.nombre, c.despues]));
  const antes = leerTraza(bytes, modulo).opciones.map(({ nombre, valor }) => ({ nombre, valor }));
  return {
    cambios: aplicados,
    antes,
    despues: antes.map((o) => ({ ...o, valor: nuevos.get(o.nombre) ?? o.valor })),
    validacion,
  };
}

function puntos(curva, nombre) {
  if (!Array.isArray(curva) || curva.length < 2 || curva.length > 64)
    fallar(nombre + ': indica de 2 a 64 puntos.');
  curva.forEach((p, i) => {
    if (!Number.isFinite(p.celsius) || !Number.isFinite(p.aguja) || p.aguja < 0 || p.aguja > 100)
      fallar(nombre + ': cada punto necesita celsius y aguja (0 a 100 % del recorrido).');
    if (i && p.celsius <= curva[i - 1].celsius)
      fallar(nombre + ': las temperaturas deben crecer.');
    if (i && p.aguja < curva[i - 1].aguja) fallar(nombre + ': la aguja no puede retroceder.');
  });
  return curva;
}
function interpolar(curva, t) {
  if (t <= curva[0].celsius) return curva[0].aguja;
  for (let i = 1; i < curva.length; i++) {
    const a = curva[i - 1],
      b = curva[i];
    if (t <= b.celsius)
      return a.aguja + ((b.aguja - a.aguja) * (t - a.celsius)) / (b.celsius - a.celsius);
  }
  return curva.at(-1).aguja;
}
/* Solo convierte a hexadecimal con una tabla de equivalencias aportada y verificada. */
function simularCurva({ original, propuesta, equivalencias }) {
  puntos(original, 'Curva original');
  puntos(propuesta, 'Curva propuesta');
  const desde = Math.min(original[0].celsius, propuesta[0].celsius);
  const hasta = Math.max(original.at(-1).celsius, propuesta.at(-1).celsius);
  const paso = Math.max(1, Math.ceil((hasta - desde) / 60));
  const tabla = [];
  for (let t = desde; t <= hasta; t += paso) {
    const a = interpolar(original, t),
      b = interpolar(propuesta, t);
    tabla.push({
      celsius: t,
      agujaOriginal: Number(a.toFixed(1)),
      agujaPropuesta: Number(b.toFixed(1)),
      diferencia: Number((b - a).toFixed(1)),
    });
  }
  let hex = null;
  if (equivalencias !== undefined) {
    const mapa = new Map();
    for (const e of equivalencias ?? []) {
      if (!Number.isFinite(e.celsius) || !/^(?:[0-9A-F]{2}){1,4}$/i.test(e.hex))
        fallar('Cada equivalencia necesita celsius y hex.');
      mapa.set(e.celsius, e.hex.toUpperCase());
    }
    hex = propuesta.map((p) => {
      if (!mapa.has(p.celsius))
        fallar('No hay equivalencia verificada para ' + p.celsius + ' °C. No se interpola hex.');
      return { celsius: p.celsius, hex: mapa.get(p.celsius) };
    });
  }
  return {
    origen: 'SIMULADO',
    tabla,
    hex,
    aviso:
      'Simulación por interpolación lineal. No describe la respuesta real del cuadro ni valida temperaturas para el motor.',
  };
}

module.exports = {
  avisoVacio,
  identificarFirmware,
  analizarBin,
  compararBin,
  verificarChecksum,
  corregirChecksum,
  interpretarHex,
  leerTraza,
  compararCodificacion,
  prepararMan,
  prepararRestauracion,
  simularCodificacion,
  simularCurva,
};
