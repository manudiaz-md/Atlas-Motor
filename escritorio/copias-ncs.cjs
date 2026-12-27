'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { createHash } = require('node:crypto');
const { bmw } = require('./config.cjs');
const { modulos: conTraza } = require('../paginas/trazas-ncs.js');

const MAX_TRAZA = 1024 * 1024;
const conZcs = Object.freeze(['ews', 'cuadro']);
const formatoZcs = Object.freeze({
  gm: /^[0-9A-F]{8}[0-9A-Z]$/,
  sa: /^[0-9A-F]{16}[0-9A-Z]$/,
  vn: /^[0-9A-F]{10}[0-9A-Z]$/,
});
const rutaTrazaNcs = path.win32.join(
  path.win32.dirname(path.win32.dirname(bmw.programas.ncs.ruta)),
  'WORK',
  'FSW_PSW.TRC',
);
const huella = (x) => createHash('sha256').update(x).digest('hex');

class CopiaError extends Error {}
function rechazar(mensaje) {
  throw new CopiaError(mensaje);
}

/* FSW_PSW.TRC: función al margen y su valor en la línea siguiente, con sangría. */
function contarOpciones(bytes) {
  const lineas = bytes
    .toString('latin1')
    .split(/\r\n?|\n/)
    .filter((l) => l.trim());
  if (lineas.some((l) => /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(l)))
    rechazar('El archivo de NCS no es una traza de texto.');
  let opciones = 0,
    funcion = false;
  for (const linea of lineas) {
    const esValor = /^[ \t]/.test(linea);
    if (esValor && funcion) opciones++;
    funcion = !esValor;
  }
  if (!opciones) rechazar('La traza de NCS está vacía. Repite la lectura del módulo.');
  return opciones;
}

function leerZcs(x) {
  if (!conZcs.includes(x?.origen)) rechazar('Indica si el ZCS viene del EWS o del cuadro.');
  const zcs = {};
  for (const [campo, formato] of Object.entries(formatoZcs)) {
    const valor = typeof x[campo] === 'string' ? x[campo].replace(/\s/g, '').toUpperCase() : '';
    if (!formato.test(valor))
      rechazar('Revisa ' + campo.toUpperCase() + '. Copia todos los caracteres, con el último.');
    // El control va aparte: SA completo mide lo mismo que un bastidor y el almacén lo ocultaría.
    zcs[campo] = { codigo: valor.slice(0, -1), control: valor.slice(-1) };
  }
  return { origen: x.origen, zcs };
}

/* Copias de codificación hechas por NCS Expert en esta sesión. Nunca abre NCS ni usa el cable. */
function crearCopiasNcs({ store, rutaTraza = rutaTrazaNcs, nombres = {} }) {
  const comprobar = (ref) => (ref ? { ...ref, integra: store.verificarReferencia(ref) } : null);
  const trazas = new Map(),
    ordenes = new Map();
  let espera = null;

  function estadoArchivo() {
    const st = fs.lstatSync(rutaTraza, { throwIfNoEntry: false });
    if (!st) return null;
    if (!st.isFile() || st.isSymbolicLink() || st.size > MAX_TRAZA)
      rechazar('El archivo de trabajo de NCS no es válido.');
    return st.mtimeMs + ':' + st.size;
  }

  return {
    esperar(modulo) {
      if (!conTraza.includes(modulo))
        rechazar('Este módulo no tiene copia de codificación por NCS.');
      const inicial = estadoArchivo();
      espera = { modulo, inicial, ultimo: inicial };
      return { modulo, estado: 'esperando' };
    },
    cancelar() {
      espera = null;
      return { estado: 'inactiva' };
    },
    /* Guarda la traza cuando es nueva y dos consultas seguidas la encuentran igual. */
    revisar() {
      if (!espera) return { estado: 'inactiva' };
      const { modulo, inicial, ultimo } = espera;
      const actual = estadoArchivo();
      if (!actual || actual === inicial) return { modulo, estado: 'esperando' };
      if (actual !== ultimo) {
        espera.ultimo = actual;
        return { modulo, estado: 'escribiendo' };
      }
      espera = null;
      const bytes = fs.readFileSync(rutaTraza),
        opciones = contarOpciones(bytes),
        sha256 = huella(bytes);
      for (const [otro, t] of trazas)
        if (otro !== modulo && t.sha256 === sha256)
          rechazar(
            'La traza es idéntica a la de ' + (nombres[otro] ?? otro) + '. Repite la lectura.',
          );
      const copia = { ...store.guardarTrazaNcs({ modulo, bytes }), opciones };
      trazas.set(modulo, copia);
      return { modulo, estado: 'guardada', copia };
    },
    guardarZcs(datos) {
      const { origen, zcs } = leerZcs(datos);
      const copia = store.guardarOrdenZcs({ origen, zcs });
      ordenes.set(origen, { copia, huella: huella(JSON.stringify(zcs)) });
      return { origen, copia, coinciden: this.zcsCoinciden() };
    },
    zcsCoinciden() {
      const [a, b] = conZcs.map((x) => ordenes.get(x)?.huella);
      return a && b ? a === b : null;
    },
    traza: (modulo) => comprobar(trazas.get(modulo)),
    zcs: (modulo) => comprobar(ordenes.get(modulo)?.copia),
  };
}

function cobertura({ catalogo, taller, ncs = null }) {
  const modulos = catalogo.map(({ id, nombre }) => {
    const { leido, copia, codificacion } = taller[id];
    const traza = ncs?.traza(id) ?? null,
      zcs = ncs?.zcs(id) ?? null;
    const usaTraza = conTraza.includes(id),
      usaZcs = conZcs.includes(id);
    const faltan = [];
    if (usaTraza && !traza && !codificacion) faltan.push('codificación');
    if (usaZcs && !zcs) faltan.push('ZCS');
    const danada = !!taller[id].danada || traza?.integra === false || zcs?.integra === false;
    const componentesReunidos =
      !danada && !faltan.length && (!usaZcs || ncs?.zcsCoinciden() === true);
    return {
      id,
      nombre,
      leido: leido || !!traza || !!zcs,
      diagnostico: copia,
      codificacion: usaTraza ? traza || (codificacion ? copia : null) : null,
      zcs,
      usaTraza,
      usaZcs,
      componentesReunidos,
      restaurable: false,
      modo: taller[id].modo,
      destino: taller[id].destino,
      origen: taller[id].origen ?? 'ARCHIVO',
      danada: taller[id].danada,
      compatibilidad: 'Pendiente de contrastar con la unidad',
      tipo: danada
        ? 'copia dañada'
        : traza
          ? 'traza NCS'
          : zcs
            ? 'orden ZCS'
            : codificacion
              ? 'datos de codificación'
              : copia
                ? 'solo diagnóstico'
                : 'sin copia',
      falta: faltan.length ? 'Falta ' + faltan.join(' y ') + '.' : null,
    };
  });
  return {
    modulos,
    completa: false,
    componentesReunidos: modulos.every((m) => m.componentesReunidos),
    zcsCoinciden: ncs?.zcsCoinciden() ?? null,
  };
}

module.exports = { crearCopiasNcs, cobertura, CopiaError, rutaTrazaNcs };
