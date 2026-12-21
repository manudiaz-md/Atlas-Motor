'use strict';
const ETIQUETAS = Object.freeze({
  serie: 'De serie (EWS activo)',
  'inmo-off': 'Inmo off',
  'sin-dato': 'Sin dato',
});
const esPerfil = (valor) => typeof valor === 'string' && Object.hasOwn(ETIQUETAS, valor);

function perfilDeclarado(valor = 'sin-dato', { modo, evidenciaSimulada, ews } = {}) {
  if (!esPerfil(valor)) throw new TypeError('Perfil de inmovilizador no válido.');
  const prueba = modo === 'demo' && esPerfil(evidenciaSimulada) ? evidenciaSimulada : 'sin-dato';
  return Object.freeze({
    valor,
    etiqueta: ETIQUETAS[valor],
    contradiccion: valor !== 'sin-dato' && prueba !== 'sin-dato' && prueba !== valor,
    ewsNoAplica: valor === 'inmo-off' && ews?.estado === 'sin respuesta',
  });
}

function esperableInmoOff(averia, perfil) {
  return (
    perfil === 'inmo-off' &&
    [averia?.texto, averia?.aleman, averia?.original, averia?.F_ORT_TEXT].some(
      (texto) => typeof texto === 'string' && /\bEWS\b/i.test(texto),
    )
  );
}
module.exports = { esPerfil, perfilDeclarado, esperableInmoOff };
