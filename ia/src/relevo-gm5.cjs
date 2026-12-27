'use strict';
const { version, exigir, texto, exacto } = require('./relevo.cjs');
const tipo = 'gm5-traducciones-1';
const piloto = (entradas) => ({
  version,
  id: 'titan-gm5-c05-154',
  tipo,
  criterio:
    '154 claves GM5.C05 autorizadas y únicas. Conservar alemán. Aportar español de taller, fuente y confianza. Sin equivalencia documentada indicar pendiente.',
  entradas,
});
// Solo el operador local proporciona el conjunto autorizado. Nunca procede de MCP.
function crearPoliticas(claves) {
  const permitidas = claves && new Set(claves);
  if (permitidas) exigir(permitidas.size === 154);
  const politica = {
    validarEntradas(lista) {
      exigir(
        Array.isArray(lista) &&
          lista.length === 154 &&
          new Set(lista.map((x) => x.clave)).size === 154,
      );
      for (const x of lista) {
        exacto(x, ['clave', 'aleman']);
        if (permitidas) exigir(permitidas.has(x.clave));
        const especial = /[./]/.test(x.clave);
        if (especial) {
          exigir(permitidas && x.aleman === x.clave);
          exigir(/^[A-Z][A-Z0-9_]*[./][A-Z0-9_]+$/.test(x.clave));
        } else texto(x.aleman);
        // Validar una proyección sin separadores. Se guarda siempre el literal.
        texto(x.clave.replace('/', '_'), 64);
        exigir(
          (especial || /^[A-Z][A-Z0-9_]{1,63}$/.test(x.clave)) &&
            !/EWS|SCHLUES|FAHRGEST|KM_STAND|KEY_|PASSW|ISN/.test(x.clave),
        );
      }
    },
    validarPropuesta(filas, lista) {
      exigir(Array.isArray(filas) && filas.length === lista.length);
      const originales = new Map(lista.map((x) => [x.clave, x.aleman]));
      for (const f of filas) {
        exacto(f, ['clave', 'aleman', 'espanol', 'fuente', 'confianza']);
        exigir(originales.has(f.clave) && originales.get(f.clave) === f.aleman);
        originales.delete(f.clave);
        texto(f.espanol);
        texto(f.fuente, 120);
        exigir(['alta', 'media', 'pendiente'].includes(f.confianza));
        exigir((f.confianza === 'pendiente') === (f.espanol === 'Sin traducción verificada'));
      }
    },
  };
  return new Map([[tipo, politica]]);
}
module.exports = { piloto, crearPoliticas, politicas: crearPoliticas() };
