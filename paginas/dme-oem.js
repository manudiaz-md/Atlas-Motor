/* Contraste local de identificaciones y referencias de fábrica ya legibles. Sin hardware. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TitanDmeOEM = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const id = (s, n) =>
    typeof s === 'string' && new RegExp('^\\d{' + n + '}$').test(s.trim()) ? s.trim() : null;
  const mercado = (s) =>
    typeof s === 'string' && /^[A-Z]{2,4}$/.test(s.trim().toUpperCase())
      ? s.trim().toUpperCase()
      : null;
  const obj = (o, keys) =>
    o &&
    typeof o === 'object' &&
    !Array.isArray(o) &&
    Object.keys(o).length === keys.length &&
    keys.every((k) => Object.hasOwn(o, k));
  function identidad(o) {
    if (!obj(o, ['hardware', 'zusb', 'mercado']))
      throw Error('Indica únicamente hardware, ZUSB y mercado.');
    const hardware = id(o.hardware, '7,11'),
      zusb = id(o.zusb, '7'),
      m = mercado(o.mercado);
    if (!hardware || !zusb || !m)
      throw Error(
        'Se requieren hardware BMW (7–11 cifras), ZUSB (7 cifras) y mercado (2–4 letras).',
      );
    return { hardware, zusb, mercado: m };
  }
  function referencias(texto) {
    if (typeof texto !== 'string' || !texto.trim()) return null;
    if (texto.length > 100000) throw Error('La ficha de referencias supera el límite local.');
    let x;
    try {
      x = JSON.parse(texto);
    } catch {
      throw Error('La ficha no es JSON válido.');
    }
    if (
      !obj(x, ['familia', 'registros']) ||
      x.familia !== 'E46 M54B30 MS43' ||
      !Array.isArray(x.registros) ||
      !x.registros.length ||
      x.registros.length > 200
    )
      throw Error('Se requiere una ficha declarada para E46 M54B30 MS43, con 1–200 registros.');
    return x.registros.map((r) => {
      if (
        !obj(r, ['hardware', 'zusb', 'mercado', 'caja']) ||
        !['manual', 'automatica'].includes(r.caja)
      )
        throw Error('Cada registro requiere hardware, ZUSB, mercado y caja manual o automatica.');
      return {
        ...identidad({ hardware: r.hardware, zusb: r.zusb, mercado: r.mercado }),
        caja: r.caja,
      };
    });
  }
  function verificar(observado, ficha) {
    const i = identidad(observado),
      r = referencias(ficha);
    if (!r) return { estado: 'sin referencia', cajas: [] };
    const cajas = [
      ...new Set(
        r
          .filter((x) => x.hardware === i.hardware && x.zusb === i.zusb && x.mercado === i.mercado)
          .map((x) => x.caja),
      ),
    ].sort();
    return {
      estado: cajas.length === 0 ? 'sin coincidencia' : cajas.length === 2 ? 'ambigua' : cajas[0],
      cajas,
    };
  }
  function cruzarOrden(orden, resultado) {
    if (orden == null) return { formato: null, estado: 'sin orden' };
    if (!['FA', 'ZCS'].includes(orden.formato))
      throw Error('Solo se admite una orden FA o ZCS normalizada.');
    const caja = String(orden.caja ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    if (
      !['manual', 'automatica'].includes(caja) ||
      !['manual', 'automatica'].includes(resultado?.estado)
    )
      return { formato: orden.formato, estado: 'indeterminada' };
    return { formato: orden.formato, estado: caja === resultado.estado ? 'coincide' : 'difiere' };
  }
  const ejemplo = () =>
    JSON.stringify(
      {
        familia: 'E46 M54B30 MS43',
        registros: [
          { hardware: '1000001', zusb: '1000011', mercado: 'ZZ', caja: 'automatica' },
          { hardware: '1000001', zusb: '1000012', mercado: 'ZZ', caja: 'manual' },
        ],
      },
      null,
      2,
    );
  return Object.freeze({ verificar, cruzarOrden, ejemplo });
});
