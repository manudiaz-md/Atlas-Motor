'use strict';
const { tensiones } = require('./config.cjs');
const MIN_LECTURA_V = tensiones.lectura;
const MIN_BANCO_V = MIN_LECTURA_V;
const MIN_PROGRAMACION_V = tensiones.programacion;
function suficiente(valor, minimo) {
  if (typeof valor !== 'number' && typeof valor !== 'string') return false;
  const texto = String(valor ?? '').trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(texto)) return false;
  const v = Number(texto.replace(',', '.'));
  return Number.isFinite(v) && v >= minimo;
}
const lectura = (valor) => suficiente(valor, MIN_LECTURA_V);
// Solo para ensayos de lógica. No autoriza trabajos ni recibe datos de la interfaz.
function banco(valor, bancoVerificado, fuenteEstabilizada) {
  return bancoVerificado === true && fuenteEstabilizada === true && suficiente(valor, MIN_BANCO_V);
}
const programacion = (valor, cargador) =>
  cargador === true && suficiente(valor, MIN_PROGRAMACION_V);
const requisito =
  'tensión de batería de ' + MIN_LECTURA_V.toFixed(1).replace('.', ',') + ' V o más';
const requisitoProgramacion = MIN_PROGRAMACION_V.toFixed(1).replace('.', ',') + ' V';
// Solo un trabajo de lectura declarado específicamente por su ficha de Job-Info.
// No se usa un estado UBATT, una lectura simulada ni un trabajo alternativo.
const accionTensionDme = 'senal-tension';
const valorValido = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 30;
function fichaTensionDme(catalogo) {
  const m = catalogo?.motor,
    a = m?.acciones?.[accionTensionDme],
    c = a?.campos?.[0];
  return m?.sgbd === 'MS430DS0' &&
    a?.id === accionTensionDme &&
    a.tipo === 'datos en vivo' &&
    a.trabajo === 'STATUS_UBATT' &&
    a.args === '' &&
    a.ficha?.origen === 'Job-Info' &&
    a.campos?.length === 1 &&
    c?.clave === 'STAT_UBATT_WERT' &&
    c?.alias === 'STATUS_UBATT_WERT' &&
    c?.unidadCampo === 'STAT_UBATT_EINH'
    ? { sgbd: m.sgbd, trabajo: a.trabajo, valor: c.clave, alias: c.alias, unidad: c.unidadCampo }
    : null;
}
function leerRespuestaDme(r, f) {
  if (
    !f ||
    r?.origin === 'sintetico' ||
    r?.unit !== f.sgbd ||
    r?.job !== f.trabajo ||
    r.exit !== 0 ||
    r.error !== 0 ||
    r.complete !== true ||
    !Array.isArray(r.rows) ||
    !r.rows.length ||
    !Array.isArray(r.statuses) ||
    !r.statuses.length ||
    r.lastSet !== r.rows.length - 1 ||
    r.rows.some((x, i) => x?.set !== i || !x.campos)
  )
    return null;
  const estados = r.rows.filter((x) => Object.hasOwn(x.campos, 'JOB_STATUS'));
  if (
    estados.length !== r.statuses.length ||
    estados.some(
      (x, i) =>
        x.campos.JOB_STATUS !== 'OKAY' ||
        r.statuses[i]?.set !== x.set ||
        r.statuses[i]?.valor !== 'OKAY',
    )
  )
    return null;
  const campos = r.rows.map((x) => x.campos);
  const recoger = (claves) =>
    campos.flatMap((c) => claves.filter((k) => Object.hasOwn(c, k)).map((k) => c[k]));
  const factor = (u) => {
    const unidad = typeof u === 'string' ? u.trim().toLowerCase() : '';
    return unidad === 'mv' ? 1000 : unidad === 'v' || unidad === 'volt' ? 1 : 0;
  };
  const unidades = recoger([f.unidad]).map(factor);
  const divisor = unidades[0];
  if (!divisor || unidades.some((u) => u !== divisor)) return { contacto: true, tension: null };
  // EDIABAS puede entregar los reales como «1.262400E+01» y dejar vacío el alias.
  const textos = recoger([f.valor, f.alias]).filter((n) => typeof n !== 'string' || n.trim());
  const valores = textos.map((n) =>
    typeof n === 'string' && /^\d+(?:[.,]\d+)?(?:e[-+]?\d+)?$/i.test(n.trim())
      ? Number(n.trim().replace(',', '.')) / divisor
      : NaN,
  );
  const n = valores[0];
  return {
    contacto: true,
    tension:
      valores.length > 0 && valores.every((x) => x >= 6 && x <= 18 && x === n)
        ? { valor: n, origen: 'dme' }
        : null,
  };
}
/* Deja constancia de lo que respondió la DME cuando el valor no se puede interpretar. */
function textoTensionDme(r, f) {
  const partes = r.rows.flatMap(({ campos }) =>
    [f.valor, f.alias, f.unidad]
      .filter((k) => Object.hasOwn(campos, k))
      .map((k) => k + ' «' + String(campos[k]).slice(0, 24) + '»'),
  );
  return 'Tensión de la DME sin interpretar: ' + (partes.join(', ') || 'sin campos de tensión');
}
function crearSesionTension() {
  let cable = null,
    manual = null,
    medida = null;
  const desconocida = Object.freeze({ valor: null, origen: 'desconocida' });
  function observar(id, muestra) {
    if (id !== cable) manual = null;
    cable = id;
    medida =
      cable && muestra?.origen === 'dme' && valorValido(muestra.valor) ? muestra.valor : null;
    return actual();
  }
  function actual() {
    if (!cable) return desconocida;
    if (medida !== null) return { valor: medida, origen: 'dme' };
    return manual === null ? desconocida : { valor: manual, origen: 'manual' };
  }
  function declarar(valor) {
    if (!valorValido(valor))
      return { error: 'Introduce una tensión real medida entre 0 y 30 V.', status: 400 };
    if (!cable) return { error: 'Conecta primero el cable K+DCAN.', status: 409 };
    if (medida !== null)
      return {
        error: 'Ya hay una medición de la DME; no se sustituye por un dato manual.',
        status: 409,
      };
    if (manual !== null)
      return { error: 'La tensión manual ya está guardada para esta conexión.', status: 409 };
    manual = valor;
    return { tension: actual() };
  }
  return { observar, declarar };
}
module.exports = {
  crearSesionTension,
  accionTensionDme,
  fichaTensionDme,
  leerRespuestaDme,
  textoTensionDme,
  MIN_BANCO_V,
  banco,
  MIN_LECTURA_V,
  MIN_PROGRAMACION_V,
  lectura,
  programacion,
  requisito,
  requisitoProgramacion,
};
