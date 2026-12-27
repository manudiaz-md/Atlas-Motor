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
const politica = {
  validarEntradas(lista) {
    exigir(
      Array.isArray(lista) &&
        lista.length === 154 &&
        new Set(lista.map((x) => x.clave)).size === 154,
    );
    for (const x of lista) {
      exacto(x, ['clave', 'aleman']);
      texto(x.clave, 64);
      texto(x.aleman);
      exigir(
        /^[A-Z][A-Z0-9_]{1,63}$/.test(x.clave) &&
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
module.exports = { piloto, politicas: new Map([[tipo, politica]]) };
