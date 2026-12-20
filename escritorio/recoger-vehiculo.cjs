'use strict';
const READS = Object.freeze(['identificar', 'leer-averias', 'datos-vivo']);
const errorText = (error) =>
  typeof error?.message === 'string' ? error.message : 'Sin respuesta.';
async function recogerVehiculo({
  catalogo,
  ejecutar,
  modo = 'demo',
  destino = 'coche',
  tension = null,
  tensionInforme = null,
  cargador = false,
  confirmado = false,
}) {
  if (
    !Array.isArray(catalogo) ||
    typeof ejecutar !== 'function' ||
    !['demo', 'fisico'].includes(modo)
  )
    throw new TypeError('Informe de vehículo: origen no admitido.');
  if (modo === 'fisico' && confirmado !== true)
    throw new TypeError('Confirma la lectura física antes de generar el informe.');
  const modulos = [];
  for (const entry of catalogo) {
    const m = { id: entry.id, nombre: entry.nombre, estado: 'sin respuesta' };
    modulos.push(m);
    const allowed = (id) =>
      entry.acciones?.some(
        (a) =>
          a.id === id &&
          (modo === 'demo'
            ? a.demo !== false
            : a.fisico !== false && a.disponible !== false && !a.soloSimulacion),
      );
    const errores = [];
    if (!allowed('identificar')) {
      m.motivo = 'Identificación pendiente de ficha.';
      continue;
    }
    for (const accion of READS) {
      if (!allowed(accion)) {
        if (accion !== 'identificar')
          errores.push(
            accion === 'leer-averias'
              ? 'Averías pendientes de ficha.'
              : 'Canales en vivo pendientes de ficha.',
          );
        continue;
      }
      try {
        const data = await ejecutar({
          modo,
          modulo: m.id,
          accion,
          destino,
          tension: modo === 'demo' ? 12.6 : tension,
          cargador: modo === 'fisico' && cargador,
          confirmado,
        });
        if (data?.modulo !== m.id || data?.modo !== modo || data?.accion !== accion)
          throw Error('Se descartó una respuesta que no corresponde a este módulo y trabajo.');
        if (accion === 'identificar') {
          if (!data?.identidad) throw Error('El módulo no devolvió una identificación.');
          const keys = new Set([
            'ID_BMW_NR',
            'ID_HW_NR',
            'ID_SW_NR',
            'ID_COD_INDEX',
            'ID_DIAG_INDEX',
          ]);
          m.identificacion = Object.fromEntries(
            (Array.isArray(data.identidad)
              ? data.identidad.map((x) => [x?.clave, x?.valor])
              : Object.entries(data.identidad)
            ).filter(([k, v]) => keys.has(k) && ['string', 'number'].includes(typeof v)),
          );
          if (typeof data.variante === 'string') m.identificacion.variante = data.variante;
          if (/^[A-Fa-f0-9]{64}$/.test(data.copia?.sha256 ?? '') && data.modo === modo)
            m.copia = { sha256: data.copia.sha256, verificada: true };
          m.estado = 'ok';
        } else if (accion === 'leer-averias') {
          if (!Array.isArray(data?.averias))
            throw Error('El módulo no devolvió averías en formato compatible.');
          m.averias = data.averias.map((f) => ({
            ...f,
            traduccion: f.orientativa ?? f.traduccion,
          }));
        } else {
          if (!Array.isArray(data?.lectura))
            throw Error('El módulo no devolvió canales en vivo en formato compatible.');
          m.datosVivos = data.lectura;
        }
      } catch (error) {
        errores.push(errorText(error));
        if (accion === 'identificar') break;
      }
    }
    if (errores.length) {
      if (m.estado === 'ok') m.estado = 'parcial';
      m.motivo = errores.join(' ');
    }
  }
  return { origen: modo === 'demo' ? 'demo' : 'fisico', modulos, tension: tensionInforme };
}
module.exports = { recogerVehiculo };
