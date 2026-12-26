'use strict';
const { sgbd } = require('./config.cjs');
const grupo = 'd_00d0';
const variantes = Object.freeze(['LSZ', 'LSZ_2']);
const valoresAllBlocks = Object.freeze(['', 'XYZ', 'ja', 'nein', '1', '0']);
const esLecturaLsz = (modulo, accion) => modulo === 'luces' && accion === 'leer-averias';
const bloques = Object.freeze(Array.from({ length: 8 }, (_, i) => 'F_ZAHL_BLOCK_' + (i + 1)));
function varianteRespuesta(data) {
  // BMW EDIABAS API Interface Description, §§4.2.1 / 4.3.1:
  // VARIANTE = ECU; OBJECT = fichero que contiene el trabajo. Ambos son datos del conjunto 0.
  const sistema = Array.isArray(data?.rows) ? data.rows.find((r) => r?.set === 0)?.campos : null;
  const variante =
    typeof sistema?.VARIANTE === 'string' ? sistema.VARIANTE.trim().toUpperCase() : null;
  const objeto = typeof sistema?.OBJECT === 'string' ? sistema.OBJECT.trim().toUpperCase() : null;
  if (!variantes.includes(variante) || !(objeto === variante || objeto === variante + '.PRG'))
    return null;
  if (data.rows.some((r) => !r?.campos || typeof r.campos !== 'object' || Array.isArray(r.campos)))
    return null;
  for (const { campos } of data.rows)
    if (campos.VARIANTE !== undefined && String(campos.VARIANTE).trim().toUpperCase() !== variante)
      return null;
  return variante;
}
function validarContadores(data) {
  const campos = data.rows.map((r) => r.campos);
  const entero = (v) => typeof v === 'string' && /^\d{1,5}$/.test(v);
  function leer(nombre) {
    const valores = campos.filter((c) => Object.hasOwn(c, nombre)).map((c) => c[nombre]);
    return valores.length && valores.every(entero) && new Set(valores.map(Number)).size === 1
      ? Number(valores[0])
      : null;
  }
  const porBloque = bloques.map(leer),
    graves = leer('F_ZAHL');
  const totalFilas = campos.filter((c) => Object.hasOwn(c, 'F_ORT_NR')).length;
  // F_ZAHL suma solo los bloques 1–3. Para acreditar «cero» o un total
  // sin ambigüedad se contrastan los ocho contadores y todas las filas.
  if (
    porBloque.some((n) => n === null) ||
    (campos.some((c) => Object.hasOwn(c, 'F_ZAHL')) &&
      (graves === null || graves !== porBloque.slice(0, 3).reduce((a, b) => a + b, 0))) ||
    porBloque.reduce((a, b) => a + b, 0) !== totalFilas
  )
    return null;
  return { porBloque, graves };
}
function motivoSinDatos(d) {
  if (d?.exit === 2) return 'No se detecta el cable K+DCAN en el puerto configurado.';
  if (d?.exit === 3)
    return 'Otro programa está usando el cable. Cierra INPA, Tool32, NCS Expert y WinKFP y repite.';
  // 19 es IFH-0009: la centralita no contesta.
  if (d?.exit === 5 || (d?.exit === 6 && d.error === 19))
    return 'La centralita no responde. Revisa el contacto, el conector OBD y el interruptor del cable.';
  // Códigos que no son fallos de cable y tienen causa propia: no deben llevar «revisa el cable».
  if (d?.exit === 4)
    return 'La configuración de EDIABAS no es válida (interfaz, ruta de centralitas o modo simulación). Revisa EDIABAS.INI / OBD; no es el cable.';
  if (d?.exit === 8)
    return 'La librería de EDIABAS (API32) no es la esperada. Revisa la instalación de EDIABAS; no es el cable.';
  if (d?.exit === 9)
    return 'TITÁN rechazó la petición por seguridad (argumentos no válidos). Es un fallo interno, no del cable.';
  // exit 10 es la respuesta ilegible o truncada; cualquier otro código distinto de 0 sin motivo
  // propio es una comunicación incompleta o inestable. Se dejan fuera los códigos que ya salieron
  // por ramas anteriores (2, 3 y 5 del cable; 4, 8 y 9 por causa propia; el subcaso 6+error 19) y
  // los que tienen su mensaje más abajo: 6 (contestación de la ECU), 7 (fichero no original) y
  // 11 (código de EDIABAS).
  if (typeof d?.exit === 'number' && ![0, 6, 7, 11].includes(d.exit))
    return 'La centralita respondió de forma incompleta. Revisa el cable y el contacto y vuelve a intentarlo.';
  return null;
}
function estadoFallo(data) {
  const motivo = motivoSinDatos(data);
  if (motivo) return { error: motivo, retry: false };
  if (data?.exit === 11)
    return {
      error: 'EDIABAS ' + (Number.isInteger(data.error) ? data.error : 'sin código'),
      retry: false,
    };
  if (data?.exit !== 0 || data?.complete !== true)
    return {
      error:
        'Comprobación de seguridad, transporte o respuesta incompleta (' +
        (data?.exit ?? 'sin código') +
        ').',
      retry: false,
    };
  if (
    data.origin === 'sintetico' ||
    data?.job !== 'FS_LESEN' ||
    data?.unit !== grupo ||
    !varianteRespuesta(data)
  )
    return { error: 'Variante LSZ no confirmada por el grupo.', retry: false };
  if (!Array.isArray(data.statuses) || !data.statuses.length)
    return { error: 'JOB_STATUS ausente.', retry: false };
  const bad = data.statuses.find((s) => s?.valor !== 'OKAY');
  if (bad) {
    // Solo resumen estático: no se reenvían datos sensibles de la ECU en el error.
    return { error: 'FS_LESEN rechazó la lectura (JOB_STATUS distinto de OKAY).', retry: true };
  }
  if (data.error !== 0) return { error: 'EDIABAS informó un error de resultado.', retry: false };
  if (!validarContadores(data))
    return {
      error: 'Contadores de averías incompletos o incoherentes; no se confirma cero.',
      retry: false,
    };
  return null;
}
module.exports = {
  grupo,
  variantes,
  valoresAllBlocks,
  esLecturaLsz,
  varianteRespuesta,
  validarContadores,
  estadoFallo,
  motivoSinDatos,
  huellaGrupo: sgbd.grupos[grupo + '.grp'],
  huellaVariante: (v) => (variantes.includes(v) ? sgbd.variantes[v] : null),
};
