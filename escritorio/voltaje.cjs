'use strict';
const { tensiones } = require('./config.cjs');
const MIN_LECTURA_V = tensiones.lectura;
const MIN_BANCO_V = MIN_LECTURA_V;
const MIN_PROGRAMACION_V = tensiones.programacion;
function suficiente(valor, minimo) {
  if (typeof valor !== 'number' && typeof valor !== 'string') return false;
  const texto = String(valor ?? '').trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(texto)) return false;
  const v = Number(texto.replace(',', '.'));
  return Number.isFinite(v) && v >= minimo;
}
const lectura = (valor) => suficiente(valor, MIN_LECTURA_V);
// Solo para ensayos de lógica. No autoriza trabajos ni recibe datos de la interfaz.
function banco(valor, bancoVerificado, fuenteEstabilizada) {
  return bancoVerificado === true && fuenteEstabilizada === true && suficiente(valor, MIN_BANCO_V);
}
const programacion = (valor, cargador) =>
  cargador === true && suficiente(valor, MIN_PROGRAMACION_V);
const requisito =
  'tensión de batería de ' + MIN_LECTURA_V.toFixed(1).replace('.', ',') + ' V o más';
const requisitoProgramacion = MIN_PROGRAMACION_V.toFixed(1).replace('.', ',') + ' V';
// BMW AG TI-538, §6.2: UBATT indica presencia y hasta puede estar fijado
// por configuración. STD:OBD/FTDI no acredita un muestreo analógico de pin 16.
// No se lanza UTILITY.PRG ni se interpreta un estado binario como voltios.
async function leerPin16() {
  return { capacidad: 'sin-medicion-analogica-verificada' };
}
const valorValido = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 30;
function crearSesionTension() {
  let cable = null,
    manual = null,
    medida = null;
  const desconocida = Object.freeze({ valor: null, origen: 'desconocida' });
  function observar(id, muestra) {
    if (id !== cable) manual = null;
    cable = id;
    medida =
      cable && muestra?.origen === 'pin16-analogico' && valorValido(muestra.valor)
        ? muestra.valor
        : null;
    return actual();
  }
  function actual() {
    if (!cable) return desconocida;
    if (medida !== null) return { valor: medida, origen: 'medida' };
    return manual === null ? desconocida : { valor: manual, origen: 'manual' };
  }
  function declarar(valor) {
    if (!valorValido(valor))
      return { error: 'Introduce una tensión real medida entre 0 y 30 V.', status: 400 };
    if (!cable) return { error: 'Conecta primero el cable K+DCAN.', status: 409 };
    if (medida !== null)
      return {
        error: 'Ya hay una medición del cable; no se sustituye por un dato manual.',
        status: 409,
      };
    if (manual !== null)
      return { error: 'La tensión manual ya está guardada para esta conexión.', status: 409 };
    manual = valor;
    return { tension: actual() };
  }
  return { observar, declarar };
}
module.exports = {
  crearSesionTension,
  leerPin16,
  MIN_BANCO_V,
  banco,
  MIN_LECTURA_V,
  MIN_PROGRAMACION_V,
  lectura,
  programacion,
  requisito,
  requisitoProgramacion,
};
