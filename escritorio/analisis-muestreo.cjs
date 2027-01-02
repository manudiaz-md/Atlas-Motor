'use strict';
/* Calidad de muestreo de una grabación de datos vivos (registro-marcha / importación).
   Mide el muestreo REAL observado (nunca promete una frecuencia), detecta huecos y estima
   cuántas muestras se perdieron, y sella el origen y el orden temporal. Son funciones puras:
   no tocan el cable, ni la adquisición, ni escriben nada. Sirven para que Taller y Performance
   sepan si una grabación es fiable antes de usarla. */

const ORIGENES = new Set(['REAL', 'ARCHIVO', 'GRABACION', 'SIMULADO']);
const MAX_HUECOS = 200;

function mediana(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

/* ms de cada muestra desde la primera. Prefiere el reloj monótono «tMs» de la captura
   (inmune a saltos del reloj de pared) cuando está en todas las muestras; si falta en
   alguna, cae a la fecha ISO de pared. Devuelve la base usada para poder declararla. */
function tiempos(muestras) {
  const conMonotono = muestras.every((m) => typeof m.tMs === 'number' && Number.isFinite(m.tMs));
  if (conMonotono) {
    const t0 = muestras[0].tMs;
    return { base: 'MONOTONO', t: muestras.map((m) => m.tMs - t0) };
  }
  const t0 = Date.parse(muestras[0].fecha);
  return { base: 'FECHA', t: muestras.map((m) => Date.parse(m.fecha) - t0) };
}

/* Devuelve métricas medidas de una grabación titan-grabacion/1. Con menos de dos muestras
   o fechas no numéricas dice que no hay suficiente, sin lanzar. */
function metricasMuestreo(grabacion, { factorHueco = 2.5 } = {}) {
  const muestras = grabacion && Array.isArray(grabacion.muestras) ? grabacion.muestras : null;
  if (!muestras || muestras.length < 2)
    return { suficiente: false, motivo: 'Hacen falta al menos dos muestras.' };
  const { base: baseTiempo, t } = tiempos(muestras);
  if (!t.every(Number.isFinite))
    return {
      suficiente: false,
      motivo:
        baseTiempo === 'MONOTONO'
          ? 'Alguna muestra no tiene un tiempo monótono válido.'
          : 'Alguna muestra no tiene una fecha válida.',
    };

  // Orden temporal: si una fecha retrocede, el sello de tiempo no es fiable.
  const ordenMonotono = t.every((x, i) => i === 0 || x >= t[i - 1]);
  const pasos = t.slice(1).map((x, i) => x - t[i]);
  const positivos = pasos.filter((p) => p > 0);
  const medio = mediana(positivos);

  const huecos = [];
  let muestrasPerdidasEstimadas = 0;
  if (medio > 0)
    pasos.forEach((p, i) => {
      if (p > medio * factorHueco) {
        const faltan = Math.max(0, Math.round(p / medio) - 1);
        muestrasPerdidasEstimadas += faltan;
        if (huecos.length < MAX_HUECOS)
          huecos.push({ indice: i + 1, ms: Math.round(p), muestrasFaltan: faltan });
      }
    });

  const duracionS = t[t.length - 1] / 1000;
  return {
    suficiente: true,
    origen: ORIGENES.has(grabacion.origen) ? grabacion.origen : 'DESCONOCIDO',
    fuente: typeof grabacion.fuente === 'string' ? grabacion.fuente : null,
    // Reloj con el que se midió: MONOTONO (tMs de la captura) o FECHA (pared).
    baseTiempo,
    ordenMonotono,
    muestras: muestras.length,
    duracionS: Number(duracionS.toFixed(3)),
    intervaloMedianoMs: Math.round(medio),
    intervaloMinMs: positivos.length ? Math.min(...positivos) : 0,
    intervaloMaxMs: pasos.length ? Math.max(...pasos) : 0,
    // Medido, no prometido: muestras válidas por segundo realmente observadas.
    porSegundoMedido: duracionS > 0 ? Number(((muestras.length - 1) / duracionS).toFixed(2)) : 0,
    huecos,
    muestrasPerdidasEstimadas,
  };
}

module.exports = { metricasMuestreo };
