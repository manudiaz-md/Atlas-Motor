'use strict';
const config = require('./config.cjs');
const source = require('./catalogo-e46.json');
const pending = require('./fichas-pendientes-e46.json');
const { demoActions } = require('./simulacion-rev6.cjs');
const { esGrupoSimulado } = require('./grupos-simulados.cjs');
const catalog = {
  version: source.version,
  modulos: Object.fromEntries(
    Object.entries(source.modulos).map(([id, m]) => {
      if (
        Object.hasOwn(m, 'sha256') ||
        Object.hasOwn(m, 'sgbd') ||
        m.variantes.some((v) => Object.hasOwn(v, 'sha256')) ||
        (m.grupo && Object.hasOwn(m.grupo, 'sha256'))
      )
        throw Error('Las huellas se fijan en config.json.');
      const sgbd = config.sgbd.fijos[id];
      const grupo = m.grupo ? { ...m.grupo, sha256: config.sgbd.grupos[m.grupo.archivo] } : null;
      if (grupo && !Object.hasOwn(config.sgbd.grupos, grupo.archivo))
        throw Error('Grupo E46 sin huella.');
      return [
        id,
        {
          ...m,
          variantes: m.variantes.map((v) => ({ ...v, sha256: config.sgbd.variantes[v.sgbd] })),
          ...(sgbd ? { sgbd, sha256: config.sgbd.variantes[sgbd] } : {}),
          ...(grupo ? { grupo } : {}),
        },
      ];
    }),
  ),
};

const token = /^[A-Z0-9_]{1,48}$/,
  sha = /^[A-F0-9]{64}$/,
  fixed = /^[A-Za-z0-9 ;:+.,_\-]{0,192}$/;
const types = new Set([
  'lectura',
  'datos en vivo',
  'borrar averías',
  'servicio',
  'adaptación',
  'lectura de codificación',
  'lectura de memoria',
]);
const exact = (re, v) => typeof v === 'string' && re.exec(v)?.[0] === v;
function allowedModuleAction(moduleId, a) {
  if (moduleId !== 'airbag' && moduleId !== 'ews') return true;
  return (
    (a?.id === 'identificar' && a.trabajo === 'IDENT' && a.tipo === 'lectura') ||
    (a?.id === 'leer-averias' && a.trabajo === 'FS_LESEN' && a.tipo === 'lectura') ||
    (moduleId === 'airbag' &&
      a?.id === 'borrar-averias' &&
      a.trabajo === 'FS_LOESCHEN' &&
      a.tipo === 'borrar averías')
  );
}
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}
if (catalog.version !== 2) throw Error('Versión del catálogo E46 desconocida.');
for (const [id, m] of Object.entries(catalog.modulos)) {
  if (
    id !== m.id ||
    typeof m.nombre !== 'string' ||
    typeof m.banco !== 'boolean' ||
    !Array.isArray(m.variantes) ||
    m.variantes.some((x) => !exact(token, x.sgbd) || !exact(sha, x.sha256))
  )
    throw Error('Módulo del catálogo E46 inválido.');
  for (const [key, a] of Object.entries(m.acciones)) {
    if (
      key !== a.id ||
      typeof a.nombre !== 'string' ||
      !types.has(a.tipo) ||
      !allowedModuleAction(id, a) ||
      !m.variantes.some((v) => v.sgbd === m.sgbd && v.sha256 === m.sha256) ||
      !exact(token, a.trabajo) ||
      !exact(fixed, a.args) ||
      !a.ficha ||
      typeof a.ficha.referencia !== 'string' ||
      !a.ficha.referencia.trim() ||
      !['Job-Info', '_JOBS'].includes(a.ficha.origen) ||
      Object.hasOwn(a, 'disponible') ||
      (a.tipo === 'datos en vivo' && (!Array.isArray(a.campos) || !a.campos.length))
    )
      throw Error('Acción sin ficha completa del PRG en el catálogo E46.');
  }
}
const modules = deepFreeze(catalog.modulos);
function getModule(id) {
  return typeof id === 'string' && Object.hasOwn(modules, id) ? modules[id] : null;
}
function getAction(moduleId, actionId) {
  const m = getModule(moduleId);
  return m && typeof actionId === 'string' && Object.hasOwn(m.acciones, actionId)
    ? m.acciones[actionId]
    : null;
}
function physicalAction(moduleId, actionId) {
  const m = getModule(moduleId),
    a = getAction(moduleId, actionId);
  if (!m || !a || !allowedModuleAction(moduleId, a))
    throw Error(
      'Trabajo fuera del catálogo E46: pendiente de ficha o no admitido para este módulo.',
    );
  return { sgbd: m.sgbd, hash: m.sha256, job: a.trabajo, args: a.args };
}
function publicCatalog() {
  return Object.values(modules).map((m) => ({
    id: m.id,
    nombre: m.nombre,
    banco: m.banco,
    acciones: Object.values(m.acciones)
      .filter(
        (x) =>
          !x.id.startsWith('senal-') &&
          !['lectura de codificación', 'lectura de memoria'].includes(x.tipo),
      )
      .map(({ id, nombre, tipo, explicacion }) => ({ id, nombre, tipo, explicacion }))
      .concat(
        esGrupoSimulado(m.id)
          ? Object.values(demoActions(m.id)).map((a) => ({
              ...a,
              demo: true,
              fisico: false,
              soloSimulacion: true,
              explicacion: 'Lectura de ejemplo. No se conecta al coche.',
            }))
          : [],
        m.id === 'luces'
          ? [
              {
                id: 'leer-averias',
                nombre: 'Leer averías LSZ',
                tipo: 'lectura',
                demo: false,
                fisico: true,
                soloSimulacion: false,
                estadoLectura: 'sin confirmar en el coche',
                explicacion:
                  'Solo lectura por el grupo LSZ. Los valores ALL_BLOCKS siguen sin confirmar en el coche.',
              },
            ]
          : [],
      ),
    candidatas: m.variantes.map(({ sgbd }) => ({
      sgbd,
      nota:
        sgbd === m.sgbd
          ? 'SGBD fijo del catálogo actual; no es una resolución automática.'
          : esGrupoSimulado(m.id)
            ? 'Ficha local de lectura; variante del vehículo aún sin comprobar.'
            : 'PRG local; pendiente de ficha y de identificar físicamente la variante.',
    })),
    ...(m.grupo
      ? {
          grupo: {
            archivo: m.grupo.archivo,
            nota: esGrupoSimulado(m.id)
              ? 'Grupo local. La demostración usa respuestas simuladas, no una resolución del vehículo.'
              : 'Grupo local; falta confirmar un trabajo informativo de resolución de variante.',
          },
        }
      : {}),
    pendientes: (pending[m.id] || []).map(({ nombre, falta, tipo }) => ({
      nombre,
      falta,
      ...(tipo ? { tipo } : {}),
    })),
  }));
}
module.exports = { modules, getModule, getAction, physicalAction, publicCatalog };
