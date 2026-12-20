'use strict';
// Guion local de prueba independiente. No contiene trabajos del PRG, SGBD, argumentos ni huellas.
const { esGrupoSimulado } = require('./grupos-simulados.cjs');
const common = {
  identificar: { nombre: 'Identificación de ejemplo', tipo: 'lectura' },
  'leer-averias': { nombre: 'Averías de ejemplo', tipo: 'lectura' },
  'borrar-averias': { nombre: 'Borrado ficticio', tipo: 'borrar averías' },
  'datos-vivo': { nombre: 'Datos ficticios', tipo: 'datos en vivo' },
};
const options = {
  motor: {
    'adaptar-mariposa': { nombre: 'Adaptación ficticia de mariposa', tipo: 'adaptación' },
    'adaptar-ralenti': { nombre: 'Adaptación ficticia de ralentí', tipo: 'adaptación' },
  },
  cuadro: {
    aceite: { nombre: 'Reinicio ficticio de aceite', tipo: 'servicio' },
    inspeccion: { nombre: 'Reinicio ficticio de inspección', tipo: 'servicio' },
  },
  dsc: {},
  clima: {},
};
function demoActions(moduleId) {
  if (esGrupoSimulado(moduleId)) {
    const ids = moduleId === 'confort' ? ['identificar', 'leer-averias'] : ['identificar'];
    return Object.fromEntries(ids.map((id) => [id, { ...common[id], id }]));
  }
  if (!Object.hasOwn(options, moduleId)) return {};
  return Object.fromEntries(
    Object.entries({ ...common, ...options[moduleId] }).map(([id, a]) => [id, { ...a, id }]),
  );
}
const demoJob = (id) => 'SIM ' + id;
module.exports = { demoActions, demoJob };
