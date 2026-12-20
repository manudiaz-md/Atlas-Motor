'use strict';
const airbags = new Map([
  ['identificar', ['IDENT', 'lectura']],
  ['leer-averias', ['FS_LESEN', 'lectura']],
  ['borrar-averias', ['FS_LOESCHEN', 'borrar averías']],
]);
const ews = new Map([...airbags].slice(0, 2));
const writes = new Set([
  'borrar averías',
  'servicio',
  'adaptación',
  'actuador',
  'prueba de actuadores',
  'calibración',
  'purga',
  'procedimiento guiado',
  'programación',
  'codificación',
]);
const normal = (x) => (typeof x === 'string' ? x.toLocaleLowerCase('es').trim() : '');
function matchPolicy(moduleId, action) {
  const restricted = moduleId === 'airbag' ? airbags : moduleId === 'ews' ? ews : null;
  if (!restricted) return true;
  const allowed = restricted.get(action?.id);
  return !!allowed && action.trabajo === allowed[0] && normal(action.tipo) === allowed[1];
}
function isWrite(action) {
  return writes.has(normal(action?.tipo));
}
function unimplementedPhysical(action) {
  return [
    'actuador',
    'prueba de actuadores',
    'calibración',
    'purga',
    'procedimiento guiado',
  ].includes(normal(action?.tipo));
}
module.exports = { matchPolicy, isWrite, unimplementedPhysical };
