'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { condicionesEscritura } = require('../escritorio/condiciones-escritura.cjs');

const hipotetico = Object.freeze({
  lecturaConfirmada: true,
  copiaIntegra: true,
  sha256: 'a'.repeat(64),
  restauracionSimulada: true,
  cargador: true,
  tensionMedidaEnEstePaso: true,
  tension: 13,
  contacto: true,
  motorParado: true,
  moduloUnico: true,
  aceptacionSesion: true,
});

for (const [campo, dato, motivo] of [
  ['lecturaConfirmada', false, /lectura/],
  ['copiaIntegra', false, /copia/],
  ['sha256', 'incorrecta', /copia/],
  ['restauracionSimulada', false, /restauración/],
  ['cargador', false, /cargador/],
  ['tensionMedidaEnEstePaso', false, /tensión/],
  ['contacto', false, /contacto/],
  ['motorParado', false, /motor parado/],
  ['moduloUnico', false, /solo módulo/],
  ['aceptacionSesion', false, /aceptación/],
]) {
  test('condiciones de taller simuladas: se bloquea por ' + campo, () => {
    const fallos = condicionesEscritura('motor', { ...hipotetico, [campo]: dato });
    assert.equal(fallos.length, 1);
    assert.match(fallos[0], motivo);
  });
}
test('umbrales simulados con cargador: DME 13,0 V y GM5 12,2 V', () => {
  assert.match(condicionesEscritura('motor', { ...hipotetico, tension: 12.9 })[0], /13,0 V/);
  assert.deepEqual(condicionesEscritura('motor', hipotetico), []);
  assert.match(condicionesEscritura('confort', { ...hipotetico, tension: 12.1 })[0], /12,2 V/);
  assert.deepEqual(condicionesEscritura('confort', { ...hipotetico, tension: 12.2 }), []);
  assert.match(condicionesEscritura('otro', hipotetico)[0], /módulo sin dato/);
});
