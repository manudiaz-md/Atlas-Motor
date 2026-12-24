'use strict';
/* Qué DME lleva el coche, según el número de hardware que ella misma devuelve en IDENT.
   Es la tabla HW2 de d_0012.grp, el grupo de BMW para la dirección 12. VARIANTE e ID_MOTOR no
   sirven para esto: los pone el fichero elegido, no la centralita. */
const PORHARDWARE = Object.freeze({
  '06': 'DM528DS0',
  '07': 'DM524DS0',
  '09': 'DM5212R5',
  11: 'MS411DS1',
  14: 'BMSS501',
  15: 'MS420DS0',
  16: 'MS411DS1',
  18: 'MSS52DS0',
  19: 'MS430DS0',
  60: 'BMS43DS0',
  61: 'BMS46DS0',
});
// Mismos trabajos, argumentos y resultados en MS420DS0.prg y MS430DS0.prg.
const TRABAJOS_MS42 = Object.freeze([
  'identificar',
  'leer-averias',
  'datos-vivo',
  'senal-temperatura',
  'senal-velocidad',
  'senal-caudal',
  'senal-tension',
  'senal-mariposa',
  'borrar-averias',
  'adaptar-todo',
]);
function dmePorHardware(identidad) {
  const hw = String(identidad?.ID_HW_NR ?? '').trim();
  return Object.hasOwn(PORHARDWARE, hw) ? PORHARDWARE[hw] : null;
}
module.exports = { dmePorHardware, TRABAJOS_MS42 };
