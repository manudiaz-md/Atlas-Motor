'use strict';
/* Mods y upgrades del E46: fichas con material, pasos, ITV y fuentes. Solo se leen. */
const datos = require('./mods-e46.json');

const ESTADOS = Object.freeze({
  viable: 'Viable',
  reforma: 'Viable con reforma en ITV',
  circuito: 'Solo circuito',
  no_recomendable: 'No recomendable',
});
const DIFICULTAD = ['fácil', 'media', 'difícil', 'profesional'];
const TIPOS = ['oficial', 'bmw', 'fabricante', 'club', 'comunidad'];
const DESTINOS = ['#personalizar', '#mapas', '#banco'];
const TEXTOS = ['id', 'nombre', 'resumen', 'valePara', 'volverAtras', 'itv'];
const LISTAS = ['herramientas', 'seguridad', 'pasos', 'comprobacion'];

const hayTexto = (t) => typeof t === 'string' && t.trim().length > 0;
const lista = (x, min = 1) => Array.isArray(x) && x.length >= min;

function fallosDeConexion(c, propias, fuentes) {
  if (!hayTexto(c.punto) || !hayTexto(c.dato)) return ['conexión incompleta'];
  const ids = [...new Set(c.fuentes ?? [])];
  if (ids.some((id) => !propias.has(id)))
    return ['conexión con una fuente que no está en la ficha'];
  if (ids.length >= 2 || ids.some((id) => fuentes[id]?.tipo === 'bmw')) return [];
  return ['conexión sin dos fuentes o una de BMW: ' + c.punto];
}

function fallosDeFicha(m, d) {
  const f = [];
  for (const k of TEXTOS) if (!hayTexto(m[k])) f.push('falta ' + k);
  for (const k of LISTAS)
    if (!lista(m[k]) || !m[k].every(hayTexto)) f.push('lista vacía o mal escrita: ' + k);
  if (!d.grupos.some((g) => g.id === m.grupo)) f.push('grupo desconocido');
  if (!Object.hasOwn(ESTADOS, m.estado)) f.push('estado desconocido');
  if (!DIFICULTAD.includes(m.dificultad)) f.push('dificultad desconocida');
  for (const k of ['tiempo', 'coste'])
    if (m[k] !== null && !hayTexto(m[k])) f.push(k + ' debe ser texto o null');
  if (!lista(m.material) || !m.material.every((x) => hayTexto(x.que) && hayTexto(x.cantidad)))
    f.push('material incompleto');
  if (!lista(m.sinConfirmar, 0)) f.push('falta sinConfirmar');
  if (!hayTexto(m.codificacion?.texto) || typeof m.codificacion.titan !== 'boolean')
    f.push('codificación incompleta');
  if (!lista(m.fuentes)) f.push('sin fuentes');
  const propias = new Set((m.fuentes ?? []).map((x) => x.id));
  for (const x of m.fuentes ?? [])
    if (!Object.hasOwn(d.fuentes, x.id) || !hayTexto(x.respalda)) f.push('fuente mal: ' + x.id);
  for (const c of m.conexiones ?? []) f.push(...fallosDeConexion(c, propias, d.fuentes));
  for (const e of m.enlaces ?? []) {
    const otra = /^mod:(.+)$/.exec(e.destino)?.[1];
    if (otra ? !d.mods.some((x) => x.id === otra) : !DESTINOS.includes(e.destino))
      f.push('enlace sin destino: ' + e.destino);
  }
  return f;
}

function validar(d) {
  const fallos = [];
  for (const [id, x] of Object.entries(d.fuentes)) {
    if (!/^https:\/\/[^\s]+$/.test(x.url)) fallos.push('fuente ' + id + ': enlace no válido');
    if (!hayTexto(x.titulo) || !TIPOS.includes(x.tipo)) fallos.push('fuente ' + id + ' incompleta');
  }
  const vistos = new Set();
  for (const m of d.mods) {
    if (vistos.has(m.id)) fallos.push(m.id + ': repetida');
    vistos.add(m.id);
    for (const x of fallosDeFicha(m, d)) fallos.push(m.id + ': ' + x);
  }
  return fallos;
}

const completa = (m) => ({
  ...m,
  estadoTexto: ESTADOS[m.estado],
  fuentes: m.fuentes.map((x) => ({ ...datos.fuentes[x.id], ...x })),
});

let catalogo = null;
function catalogoMods() {
  if (catalogo) return catalogo;
  const fallos = validar(datos);
  if (fallos.length) throw Error('Fichas de mods no válidas: ' + fallos.join('; '));
  catalogo = {
    revisado: datos.revisado,
    grupos: datos.grupos,
    estados: Object.entries(ESTADOS).map(([id, nombre]) => ({ id, nombre })),
    mods: datos.mods.map(completa),
  };
  return catalogo;
}

const llano = (t) =>
  String(t)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function listarMods({ grupo, estado, buscar } = {}) {
  const palabras = llano(buscar ?? '')
    .split(/\s+/)
    .filter(Boolean);
  return catalogoMods()
    .mods.filter(
      (m) =>
        (!grupo || m.grupo === grupo) &&
        (!estado || m.estado === estado) &&
        palabras.every((p) => llano(m.nombre + ' ' + m.resumen + ' ' + m.valePara).includes(p)),
    )
    .map(({ id, nombre, grupo: g, estado: e, estadoTexto, resumen, valePara, dificultad }) => ({
      id,
      nombre,
      grupo: g,
      estado: e,
      estadoTexto,
      resumen,
      valePara,
      dificultad,
    }));
}

const obtenerMod = (id) => catalogoMods().mods.find((m) => m.id === id) ?? null;

module.exports = {
  catalogoMods,
  listarMods,
  obtenerMod,
  validar,
  ESTADOS,
  GRUPOS: datos.grupos.map((g) => g.id),
};
