'use strict';

// Datos inventados para comprobar filtros; no proceden de una centralita ni de un vehículo.
const serieFicticia = 'ZZ' + String(0).repeat(5);
const serieFicticiaAlterna = 'ZZ' + String(9).repeat(5);
const bastidorFicticio = ['WBA', 'ZZZ000X', serieFicticia].join('');
const bastidorFicticioGenerico = ['ZZZ', 'ZZZ000X', serieFicticiaAlterna].join('');

module.exports = Object.freeze({
  bastidorFicticio,
  bastidorFicticioGenerico,
  serieFicticia,
  serieFicticiaAlterna,
});
