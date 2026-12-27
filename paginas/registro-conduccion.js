'use strict';
((factory) => {
  const api = factory();
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.TitanRegistro = api;
})(() => {
  const canales = Object.freeze(
    [
      ['rpm', 'Régimen', 'Engine Speed', 'rpm'],
      ['carga', 'Carga', 'Engine Load', '%'],
      ['refrigerante', 'Refrigerante', 'Coolant Temperature', 'C'],
      ['aire', 'Aire de admisión', 'Intake Air Temperature', 'C'],
      ['mezcla1', 'Corrección de mezcla · banco 1', 'Fuel Trim Bank 1', '%'],
      ['mezcla2', 'Corrección de mezcla · banco 2', 'Fuel Trim Bank 2', '%'],
      ['vanosA', 'VANOS · admisión', 'VANOS Intake Position', 'deg'],
      ['vanosE', 'VANOS · escape', 'VANOS Exhaust Position', 'deg'],
      ['avance', 'Avance de encendido', 'Ignition Timing', 'deg'],
      ['tension', 'Tensión', 'Battery Voltage', 'V'],
    ].map(Object.freeze),
  );
  const escenarios = Object.freeze([
    Object.freeze({
      id: 'estable',
      nombre: 'Carga estable',
      nota: 'Variación moderada de régimen y carga.',
      cantidad: 81,
    }),
    Object.freeze({
      id: 'escalon',
      nombre: 'Cambio de carga',
      nota: 'Subida y bajada ficticias para probar la comparación.',
      cantidad: 93,
    }),
  ]);
  // El JSON de una grabación representa -0 y 0 como el mismo valor.
  const dec = (v, n = 2) => {
    const redondeado = Number(v.toFixed(n));
    return Object.is(redondeado, -0) ? 0 : redondeado;
  };
  function ejemplo(id) {
    const escenario = escenarios.find((s) => s.id === id);
    if (!escenario) throw new RangeError('Registro de ejemplo desconocido.');
    const filas = Array.from({ length: escenario.cantidad }, (_, i) => {
      const t = i * 250;
      const pulso = id === 'escalon' ? Math.max(0, 1 - Math.abs(i - 47) / 30) : 0;
      const v = Math.sin(i / 9);
      const w = Math.cos(i / 7);
      return Object.freeze({
        t,
        rpm: Math.round(1810 + 300 * v + 1220 * pulso),
        carga: dec(26 + 6 * w + 35 * pulso),
        refrigerante: dec(88 + i * 0.045 + 0.9 * pulso),
        aire: dec(29 + 1.8 * v - pulso),
        mezcla1: dec(1.7 * v + 3.1 * pulso),
        mezcla2: dec(1.4 * w + 2.4 * pulso),
        vanosA: dec(18 + 5.4 * v + 9 * pulso),
        vanosE: dec(9 + 2.6 * w + 6 * pulso),
        avance: dec(15 + 5 * w - 3.5 * pulso),
        tension: dec(13.8 + 0.13 * v - 0.22 * pulso),
      });
    });
    return Object.freeze({ ...escenario, origen: 'simulado', filas: Object.freeze(filas) });
  }
  function tramo(registro, desde, hasta) {
    if (registro?.origen !== 'simulado' || !Array.isArray(registro.filas))
      throw new TypeError('Este banco solo admite registros simulados.');
    if (
      !Number.isSafeInteger(desde) ||
      !Number.isSafeInteger(hasta) ||
      desde < 0 ||
      hasta < desde ||
      hasta >= registro.filas.length
    )
      throw new RangeError('Selecciona un tramo válido.');
    return registro.filas.slice(desde, hasta + 1);
  }
  function estadistica(filas, canal) {
    if (!canales.some(([id]) => id === canal)) throw new RangeError('Canal desconocido.');
    const vals = filas.map((f) => f[canal]).filter(Number.isFinite);
    return vals.length
      ? {
          min: Math.min(...vals),
          max: Math.max(...vals),
          media: vals.reduce((a, b) => a + b, 0) / vals.length,
        }
      : null;
  }
  function csvRomRaider(registro, desde, hasta) {
    const filas = tramo(registro, desde, hasta);
    const cero = filas[0].t;
    const encabezado = [
      'Time (msec)',
      ...canales.map(([, , nombre, unidad]) => nombre + ' (' + unidad + ')'),
    ];
    return (
      [
        encabezado.join(','),
        ...filas.map((f) =>
          [f.t - cero, ...canales.map(([id]) => (Number.isFinite(f[id]) ? f[id] : ''))].join(','),
        ),
      ].join('\r\n') + '\r\n'
    );
  }
  return Object.freeze({ canales, escenarios, ejemplo, tramo, estadistica, csvRomRaider });
});
