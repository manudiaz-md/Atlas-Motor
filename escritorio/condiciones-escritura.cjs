'use strict';
const { tensiones } = require('./config.cjs');

const modulosDeTaller = new Set([
  'motor',
  'confort',
  'luces',
  'cuadro',
  'dsc',
  'clima',
  'airbag',
  'ews',
]);

// Lista informativa para pruebas de seguridad. No llama a EDIABAS ni concede permiso de escritura.
function condicionesEscritura(modulo, x = {}) {
  const fallos = [];
  if (!modulosDeTaller.has(modulo)) fallos.push('módulo sin dato');
  // Una operación física en el coche siempre usa la comprobación completa.
  const completa = x.soloTensionDeBanco !== true;
  if (completa && x.lecturaConfirmada !== true) fallos.push('lectura en el coche sin validar');
  if (completa && (x.copiaIntegra !== true || !/^[a-f0-9]{64}$/i.test(x.sha256 ?? '')))
    fallos.push('copia íntegra de la sesión sin comprobar');
  if (completa && x.restauracionSimulada !== true)
    fallos.push('restauración no probada en simulación');
  // Codificar o programar cambia el contenido del módulo: sin copia restaurable no hay vuelta atrás.
  if (x.cambiaContenido === true && x.copiaRestaurable !== true)
    fallos.push('copia restaurable del módulo sin guardar');
  const minimo = modulo === 'motor' ? tensiones.programacion : tensiones.lectura;
  if (x.cargador !== true) fallos.push('cargador sin confirmar');
  if (x.tensionMedidaEnEstePaso !== true || !Number.isFinite(x.tension) || x.tension < minimo)
    fallos.push(
      'tensión sin comprobar o por debajo de ' + minimo.toFixed(1).replace('.', ',') + ' V',
    );
  if (completa && x.contacto !== true) fallos.push('contacto no confirmado');
  if (completa && x.motorParado !== true) fallos.push('motor parado sin confirmar');
  if (completa && x.moduloUnico !== true) fallos.push('debe haber un solo módulo en proceso');
  if (completa && x.aceptacionSesion !== true) fallos.push('falta la aceptación en esta sesión');
  return fallos;
}

module.exports = { condicionesEscritura };
