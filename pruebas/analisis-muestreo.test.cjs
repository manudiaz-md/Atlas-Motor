'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { metricasMuestreo } = require('../escritorio/analisis-muestreo.cjs');

const T0 = Date.parse('2027-01-02T00:00:00.000Z');
function grab(offsetsMs, { origen = 'REAL', fuente = 'coche' } = {}) {
  return {
    formato: 'titan-grabacion/1',
    origen,
    fuente,
    muestras: offsetsMs.map((ms) => ({
      fecha: new Date(T0 + ms).toISOString(),
      lectura: [{ clave: 'rpm', valor: 800 }],
    })),
  };
}

test('muestreo uniforme: mide intervalo y ritmo, sin huecos', () => {
  const offsets = Array.from({ length: 10 }, (_, i) => i * 100);
  const m = metricasMuestreo(grab(offsets));
  assert.equal(m.suficiente, true);
  assert.equal(m.origen, 'REAL');
  assert.equal(m.fuente, 'coche');
  assert.equal(m.ordenMonotono, true);
  assert.equal(m.muestras, 10);
  assert.equal(m.intervaloMedianoMs, 100);
  assert.equal(m.intervaloMinMs, 100);
  assert.equal(m.intervaloMaxMs, 100);
  assert.equal(m.porSegundoMedido, 10);
  assert.deepEqual(m.huecos, []);
  assert.equal(m.muestrasPerdidasEstimadas, 0);
});

test('hueco: lo detecta y estima las muestras perdidas', () => {
  const m = metricasMuestreo(grab([0, 100, 200, 700, 800]));
  assert.equal(m.intervaloMedianoMs, 100);
  assert.equal(m.huecos.length, 1);
  assert.deepEqual(m.huecos[0], { indice: 3, ms: 500, muestrasFaltan: 4 });
  assert.equal(m.muestrasPerdidasEstimadas, 4);
  assert.equal(m.intervaloMaxMs, 500);
});

test('menos de dos muestras: no hay suficiente', () => {
  assert.equal(metricasMuestreo(grab([0])).suficiente, false);
  assert.equal(metricasMuestreo({ muestras: [] }).suficiente, false);
  assert.equal(metricasMuestreo(null).suficiente, false);
});

test('fecha no válida: no hay suficiente, sin lanzar', () => {
  const g = grab([0, 100, 200]);
  g.muestras[1].fecha = 'no-es-fecha';
  const m = metricasMuestreo(g);
  assert.equal(m.suficiente, false);
  assert.match(m.motivo, /fecha/);
});

test('orden no monótono: lo marca pero sigue midiendo', () => {
  const m = metricasMuestreo(grab([0, 100, 50, 200]));
  assert.equal(m.suficiente, true);
  assert.equal(m.ordenMonotono, false);
});

test('origen fuera de catálogo: se marca DESCONOCIDO', () => {
  const m = metricasMuestreo(grab([0, 100, 200], { origen: 'RARO' }));
  assert.equal(m.origen, 'DESCONOCIDO');
});

/* Grabación con reloj monótono «tMs» por muestra (captura real) además de la fecha de pared. */
function grabMono(pares, { origen = 'REAL', fuente = 'coche' } = {}) {
  return {
    formato: 'titan-grabacion/1',
    origen,
    fuente,
    muestras: pares.map(({ tMs, fechaMs }) => ({
      fecha: new Date(T0 + fechaMs).toISOString(),
      tMs,
      lectura: [{ clave: 'rpm', valor: 800 }],
    })),
  };
}

test('reloj monótono: mide por tMs e ignora un salto del reloj de pared', () => {
  // tMs avanza 100 ms limpio; la fecha de pared da un salto atrás (corrección NTP).
  const m = metricasMuestreo(
    grabMono([
      { tMs: 0, fechaMs: 0 },
      { tMs: 100, fechaMs: 100 },
      { tMs: 200, fechaMs: 200 },
      { tMs: 300, fechaMs: -5000 },
      { tMs: 400, fechaMs: -4900 },
    ]),
  );
  assert.equal(m.suficiente, true);
  assert.equal(m.baseTiempo, 'MONOTONO');
  assert.equal(m.ordenMonotono, true);
  assert.equal(m.intervaloMedianoMs, 100);
  assert.deepEqual(m.huecos, []);
  assert.equal(m.muestrasPerdidasEstimadas, 0);
});

test('sin tMs en todas las muestras: cae a la fecha de pared', () => {
  const g = grabMono([
    { tMs: 0, fechaMs: 0 },
    { tMs: 100, fechaMs: 100 },
    { tMs: 200, fechaMs: 200 },
  ]);
  delete g.muestras[1].tMs;
  const m = metricasMuestreo(g);
  assert.equal(m.baseTiempo, 'FECHA');
  assert.equal(m.intervaloMedianoMs, 100);
});
