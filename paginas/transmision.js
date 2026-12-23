'use strict';
const Transmision = (() => {
  const tipos = ['Sin confirmar', 'Abierto', 'Autoblocante', 'Autoblocante M variable', 'Otro'];
  function numero(v, min, max, nombre) {
    const s = String(v).trim().replace(',', '.');
    const x = Number(s);
    if (!/^\d+(?:\.\d+)?$/.test(s) || !(x >= min && x <= max))
      throw Error('Revisa ' + nombre + ' (' + min + '–' + max + ').');
    return x;
  }
  function grupos(lista) {
    if (!Array.isArray(lista) || !lista.length || lista.length > 50)
      throw Error('Admite de 1 a 50 grupos.');
    return lista.map((g) => {
      if (
        typeof g.nombre !== 'string' ||
        !g.nombre.trim() ||
        g.nombre.length > 48 ||
        !tipos.includes(g.tipo)
      )
        throw Error('Indica el nombre y el tipo de cada diferencial.');
      return {
        nombre: g.nombre.trim(),
        tipo: g.tipo,
        relacion: numero(g.relacion, 1, 8, 'la relación del grupo'),
      };
    });
  }
  function calcular(c) {
    const lista = grupos(c.grupos);
    const caja = c.caja
      .trim()
      .split(/[;\s]+/)
      .map((x) => numero(x, 0.2, 12, 'las marchas'));
    if (caja.length < 2 || caja.length > 10 || caja.some((x, i) => i > 0 && x >= caja[i - 1]))
      throw Error('Usa de 2 a 10 marchas en orden descendente.');
    const nominal =
      (Math.PI *
        (numero(c.llanta, 10, 26, 'la llanta') * 25.4 +
          (2 * numero(c.ancho, 100, 400, 'el ancho') * numero(c.perfil, 15, 90, 'el perfil')) /
            100)) /
      1000;
    const metros = String(c.medida).trim()
      ? numero(c.medida, 1, 3.5, 'la circunferencia')
      : nominal;
    const rpm = numero(c.rpm, 500, 12000, 'las RPM'),
      par = numero(c.par, 0, 3000, 'el par'),
      ef = numero(c.ef, 1, 100, 'el rendimiento') / 100;
    const filas = caja.map((m, i) => ({
      marcha: i + 1,
      relacion: m,
      siguiente: i + 1 < caja.length ? (rpm * caja[i + 1]) / m : null,
      datos: lista.map((g) => {
        const total = g.relacion * m,
          k = (metros * 0.06) / total;
        return { total, kmh: rpm * k, rpm100: 100 / k, nm: par * total * ef };
      }),
    }));
    return { caja, metros, nominal, rpm, par, ef, grupos: lista, filas };
  }
  function estimar(filas, modelo, marcha, acoplada) {
    if (acoplada !== true) throw Error('Confirma que no hay deslizamiento ni cambio de marcha.');
    const m = modelo.caja[marcha - 1];
    if (!m) throw Error('Selecciona una marcha disponible.');
    if (filas.some((x) => x.marcha != null && x.marcha !== marcha))
      throw Error('El registro contiene otras marchas. Selecciona solo el tramo en marcha fija.');
    if (filas.length < 10 || filas.at(-1).t - filas[0].t < 5)
      throw Error('Se requieren al menos 10 muestras en 5 s o más.');
    const v = filas
      .map((x, i) => {
        if (
          !Number.isFinite(x.t) ||
          !Number.isFinite(x.rpm) ||
          !Number.isFinite(x.velocidad) ||
          x.velocidad < 10 ||
          x.rpm < 500 ||
          (i && (!(x.t > filas[i - 1].t) || x.t - filas[i - 1].t > 2))
        )
          throw Error(
            'Faltan señales válidas de tiempo, RPM o km/h, hay huecos o la velocidad es demasiado baja.',
          );
        return (x.rpm * modelo.metros * 0.06) / (m * x.velocidad);
      })
      .sort((a, b) => a - b);
    const valor = (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2;
    if (v.some((x) => Math.abs(x / valor - 1) > 0.04))
      throw Error('Relación inestable. Comprueba el tramo, la marcha y el deslizamiento.');
    const compatibles = modelo.grupos.filter((g) => Math.abs(valor / g.relacion - 1) <= 0.03);
    return {
      valor,
      muestras: v.length,
      compatibles: compatibles.map((g) => g.nombre),
      confirmado: false,
    };
  }
  return { tipos, grupos, calcular, estimar };
})();
if (typeof module !== 'undefined') module.exports = Transmision;
