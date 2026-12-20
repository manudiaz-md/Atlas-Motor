/* Adaptador de la vista. No i/o, diagnósticos ni escrituras. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./trazas-ncs.js'));
  else root.TitanCodificacion = factory(root.TitanTrazasNCS);
})(typeof globalThis === 'object' ? globalThis : this, function (core) {
  'use strict';
  if (!core) throw Error('No se cargó el lector de trazas NCS.');
  const alertDefault = 'Sin traducción en el glosario.';
  const translation = (t) =>
    typeof t === 'string' ? t : typeof t?.texto === 'string' ? t.texto : alertDefault;
  function leerOrden(text) {
    if (typeof text !== 'string' || text.length > 262144)
      throw Error('La orden debe ser un JSON normalizado, sin VIN.');
    const out = core.parsearOrden(text);
    return {
      formato: out.formato,
      modelo: out.modelo,
      caja: out.caja,
      opciones: out.opciones.map(
        (x) =>
          x.nombre +
          ' = ' +
          x.valor +
          (x.traduccion ? ' · traducción orientativa: ' + x.traduccion.texto : ''),
      ),
    };
  }
  function leerTraza(text, modulo = 'confort') {
    const trace = core.parsearTraza(text, { modulo });
    const items = trace.opciones.map((r) => ({ ...r, traduccion: translation(r.traduccion) }));
    Object.defineProperties(items, {
      modulo: { value: trace.modulo },
      omitidas: { value: trace.omitidas },
    });
    return items;
  }
  function compararTrazas(actual, referencia) {
    if (!Array.isArray(actual) || !Array.isArray(referencia))
      throw Error('Faltan dos trazas de texto.');
    if (actual.modulo && referencia.modulo && actual.modulo !== referencia.modulo)
      throw Error('Las etiquetas de módulo no coinciden.');
    const ref = new Map(referencia.map((x) => [x.nombre.toUpperCase(), x])),
      curr = new Map(actual.map((x) => [x.nombre.toUpperCase(), x]));
    return [...new Set([...curr.keys(), ...ref.keys()])].sort().map((nombre) => {
      const a = curr.get(nombre),
        b = ref.get(nombre);
      return {
        nombre: a?.nombre ?? b?.nombre ?? nombre,
        actual: a?.valor ?? null,
        referencia: b?.valor ?? null,
        cambia: a?.valor !== b?.valor,
        traduccion: a?.traduccion ?? b?.traduccion ?? alertDefault,
      };
    });
  }
  function demo() {
    return {
      orden: JSON.stringify(
        {
          formato: 'FA',
          modelo: 'E46 demostración',
          caja: 'automática',
          opciones: [
            { nombre: 'GETRIEBEART', valor: 'automatik' },
            { nombre: 'KOMFORTOEFFNUNG', valor: 'aktiv' },
          ],
        },
        null,
        2,
      ),
      actual: 'KOMFORTSCHLIESSUNG_FB\n\tnicht_aktiv\nKOMFORTOEFFNUNG_FB\n\taktiv\n',
      referencia: 'KOMFORTSCHLIESSUNG_FB\n\taktiv\nKOMFORTOEFFNUNG_FB\n\taktiv\n',
    };
  }
  return { leerOrden, leerTraza, compararTrazas, demo };
});
