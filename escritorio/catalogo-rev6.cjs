'use strict';
const config = require('./config.cjs');
const source = require('./catalogo-e46.json');
const pending = require('./fichas-pendientes-e46.json');
const { demoActions } = require('./simulacion-rev6.cjs');
const { TRABAJOS_MS42 } = require('./dme-motor.cjs');
const catalog = {
  version: source.version,
  modulos: Object.fromEntries(
    Object.entries(source.modulos).map(([id, m]) => {
      if (
        Object.hasOwn(m, 'sha256') ||
        Object.hasOwn(m, 'sgbd') ||
        m.variantes.some((v) => Object.hasOwn(v, 'sha256')) ||
        [m.grupo, m.grupoAlterno].some((g) => g && Object.hasOwn(g, 'sha256'))
      )
        throw Error('Las huellas se fijan en config.json.');
      const sgbd = config.sgbd.fijos[id];
      const conHuella = (g) => {
        if (!g) return null;
        if (!Object.hasOwn(config.sgbd.grupos, g.archivo)) throw Error('Grupo E46 sin huella.');
        return { ...g, sha256: config.sgbd.grupos[g.archivo] };
      };
      const grupo = conHuella(m.grupo),
        grupoAlterno = conHuella(m.grupoAlterno);
      return [
        id,
        {
          ...m,
          variantes: m.variantes.map((v) => ({ ...v, sha256: config.sgbd.variantes[v.sgbd] })),
          ...(sgbd ? { sgbd, sha256: config.sgbd.variantes[sgbd] } : {}),
          ...(grupo ? { grupo } : {}),
          ...(grupoAlterno ? { grupoAlterno } : {}),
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
function physicalAction(moduleId, actionId, sgbd) {
  const m = getModule(moduleId),
    a =
      getAction(moduleId, actionId) ??
      (m?.sgbd && Object.hasOwn(trabajosBmw(m), actionId) ? trabajosBmw(m)[actionId] : null);
  if (!m || !a || !allowedModuleAction(moduleId, a))
    throw Error(
      'Trabajo fuera del catálogo E46: pendiente de ficha o no admitido para este módulo.',
    );
  const args = a.args ?? '';
  if (sgbd !== undefined && sgbd !== m.sgbd) {
    const v = m.variantes.find((x) => x.sgbd === sgbd);
    if (moduleId !== 'motor' || !v || !TRABAJOS_MS42.includes(actionId))
      throw Error('TITÁN no acepta argumentos de ejecución ajenos al catálogo.');
    return { sgbd: v.sgbd, hash: v.sha256, job: a.trabajo, args };
  }
  return { sgbd: m.sgbd, hash: m.sha256, job: a.trabajo, args };
}
/* Trabajos que tienen todos los ficheros BMW de un módulo resuelto por su grupo. */
const TRABAJOS_GRUPO = deepFreeze({
  identificar: {
    id: 'identificar',
    nombre: 'Identificar',
    tipo: 'lectura',
    trabajo: 'IDENT',
    explicacion: 'Lee la referencia BMW, el hardware y el software del módulo.',
  },
  'leer-averias': {
    id: 'leer-averias',
    nombre: 'Leer averías',
    tipo: 'lectura',
    trabajo: 'FS_LESEN',
    explicacion: 'Lee las averías guardadas en el módulo.',
  },
  'borrar-averias': {
    id: 'borrar-averias',
    nombre: 'Borrar averías',
    tipo: 'borrar averías',
    trabajo: 'FS_LOESCHEN',
    explicacion: 'Guarda las averías, borra la memoria del módulo y vuelve a leerla.',
  },
});
const { 'borrar-averias': _borrar, ...SOLO_LECTURA } = TRABAJOS_GRUPO;
/* Adaptaciones de la DME, sin argumentos en el fichero de BMW. La MS42 solo tiene la general. */
const TRABAJOS_MOTOR = deepFreeze(
  Object.fromEntries(
    [
      [
        'adaptar-mariposa',
        'Borrar adaptación de mariposa',
        'ADAPT_DROSSELKLAPPE_LOESCHEN',
        'La DME vuelve a aprender los topes de la mariposa.',
      ],
      [
        'adaptar-mezcla',
        'Borrar adaptación de mezcla',
        'ADAPT_LAMBDA_LOESCHEN',
        'Pone a cero las correcciones de mezcla aprendidas.',
      ],
      [
        'adaptar-todo',
        'Borrar todas las adaptaciones',
        'ADAPT_LOESCHEN',
        'Pone a cero todo lo que la DME ha aprendido.',
      ],
    ].map(([id, nombre, trabajo, explicacion]) => [
      id,
      { id, nombre, tipo: 'adaptación', trabajo, args: '', explicacion },
    ]),
  ),
);
// El inmovilizador solo se diagnostica: no se borra ni se escribe.
const trabajosBmw = (m) =>
  !m
    ? {}
    : m.sgbd
      ? TRABAJOS_MOTOR
      : m.grupo
        ? m.id === 'ews'
          ? SOLO_LECTURA
          : TRABAJOS_GRUPO
        : {};
/* El GM5 guarda la semana y el año del borrado: son los dos argumentos de su FS_LOESCHEN. */
function semanaYAno(fecha) {
  const d = new Date(Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const ano = d.getUTCFullYear();
  return Math.ceil(((d - Date.UTC(ano, 0, 1)) / 86400000 + 1) / 7) + ';' + ano;
}
function trabajoGrupo(moduleId, actionId, ahora = new Date()) {
  const m = getModule(moduleId),
    trabajos = m?.sgbd ? {} : trabajosBmw(m);
  if (!Object.hasOwn(trabajos, actionId) || !allowedModuleAction(moduleId, trabajos[actionId]))
    throw Error('Trabajo por grupo fuera del catálogo E46.');
  return {
    job: trabajos[actionId].trabajo,
    args: moduleId === 'confort' && actionId === 'borrar-averias' ? semanaYAno(ahora) : '',
    grupos: [m.grupo, m.grupoAlterno].filter(Boolean),
    variantes: m.variantes,
  };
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
        Object.values(trabajosBmw(m)).map(({ id, nombre, tipo, explicacion }) => ({
          id,
          nombre,
          tipo,
          explicacion,
          demo: Object.hasOwn(demoActions(m.id), id),
          fisico: true,
          soloSimulacion: false,
        })),
      )
      // Trabajos que solo existen en una de las dos DME.
      .map((a) => (m.id === 'motor' && !TRABAJOS_MS42.includes(a.id) ? { ...a, solo: m.sgbd } : a)),
    candidatas: m.variantes.map(({ sgbd }) => ({
      sgbd,
      nota:
        sgbd === m.sgbd
          ? 'Se elige según el hardware que indica la DME.'
          : 'Se elige sola al leer el módulo.',
    })),
    ...(m.grupo
      ? {
          grupo: {
            archivo: m.grupo.archivo,
            nota: 'Grupo BMW que reconoce la variante del módulo.',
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
module.exports = {
  modules,
  getModule,
  getAction,
  physicalAction,
  publicCatalog,
  trabajosBmw,
  trabajoGrupo,
};
