'use strict';
const { perfilDeclarado, esperableInmoOff } = require('./perfil-inmovilizador.cjs');
const READS = Object.freeze(['identificar', 'leer-averias', 'datos-vivo']);
const errorText = (error) =>
  typeof error?.message === 'string' ? error.message : 'Sin respuesta.';
function semanaBorrado(meta, ahora = new Date()) {
  const kw = String(meta?.semana ?? '');
  const jy = String(meta?.ano ?? '');
  if (!/^\d{1,2}$/.test(kw) || !/^\d{4}$/.test(jy)) return null;
  const semana = Number(kw),
    ano = Number(jy);
  if (semana < 1 || semana > 53 || ano < 1990 || ano > ahora.getFullYear()) return null;
  if (semana === 53) {
    const dia = new Date(Date.UTC(ano, 0, 1)).getUTCDay();
    const bisiesto = ano % 4 === 0 && (ano % 100 !== 0 || ano % 400 === 0);
    if (dia !== 4 && !(dia === 3 && bisiesto)) return null;
  }
  return { semana, ano };
}
function perfilGm5(valor) {
  const v = typeof valor === 'string' ? valor.trim().toUpperCase() : '';
  return (
    {
      ZKE5_LOW: 'básico',
      ZKE5_HIGH: 'confort',
      ZKE5_LOW_LIN: 'básico, con LIN',
      ZKE5_HIGH_LIN: 'confort, con LIN',
    }[v] ?? 'no determinado'
  );
}
async function recogerVehiculo({
  catalogo,
  ejecutar,
  modo = 'demo',
  destino = 'coche',
  tension = null,
  tensionInforme = null,
  inmovilizador = 'sin-dato',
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
  perfilDeclarado(inmovilizador);
  let evidenciaSimulada;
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
    const soloAveriasLsz =
      m.id === 'luces' && modo === 'fisico' && !allowed('identificar') && allowed('leer-averias');
    if (!allowed('identificar') && !soloAveriasLsz) {
      m.motivo = 'Identificación pendiente de ficha.';
      continue;
    }
    if (soloAveriasLsz) errores.push('Identificación pendiente de ficha.');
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
        if (/^[A-Fa-f0-9]{64}$/.test(data.copia?.sha256 ?? ''))
          m.copia = {
            sha256: data.copia.sha256,
            verificada: true,
            ...(typeof data.copia.archivo === 'string' ? { archivo: data.copia.archivo } : {}),
            ...(typeof data.copia.cambios === 'string' ? { cambios: data.copia.cambios } : {}),
          };
        if (accion === 'identificar') {
          if (!data?.identidad) throw Error('El módulo no devolvió una identificación.');
          const keys = new Set([
            'ID_BMW_NR',
            'ID_HW_NR',
            'ID_SW_NR',
            'ID_DATUM_KW',
            'ID_DATUM_JAHR',
            'ID_COD_INDEX',
            'ID_DIAG_INDEX',
          ]);
          if (m.id === 'confort' || m.id === 'luces') keys.add('ID_VARIANTE');
          m.identificacion = Object.fromEntries(
            (Array.isArray(data.identidad)
              ? data.identidad.map((x) => [x?.clave, x?.valor])
              : Object.entries(data.identidad)
            ).filter(([k, v]) => keys.has(k) && ['string', 'number'].includes(typeof v)),
          );
          if (typeof data.variante === 'string') m.identificacion.variante = data.variante;
          if (['confort', 'luces'].includes(m.id) && typeof data.origenVariante === 'string')
            m.identificacion.origenVariante = data.origenVariante;
          m.estado = 'ok';
          m.identidadLeida = true;
          if (modo === 'demo' && m.id === 'motor')
            evidenciaSimulada = data.perfilInmovilizadorSimulado;
        } else if (accion === 'leer-averias') {
          if (!Array.isArray(data?.averias))
            throw Error('El módulo no devolvió averías en formato compatible.');
          if (m.id === 'luces') {
            m.estadoLecturaAverias =
              modo === 'fisico' && data.estadoLectura === 'verificada en el coche'
                ? 'verificada en el coche'
                : 'sin confirmar en el coche';
            if (soloAveriasLsz) {
              m.identificacion = { variante: data.variante, origenVariante: data.origenVariante };
              m.estado = 'parcial';
            }
          }
          if (m.id === 'confort') {
            const meta = semanaBorrado(data.metaAverias);
            if (meta) m.metaAverias = meta;
          }
          m.averias = data.averias.map((f) => ({
            ...f,
            traduccion: f.orientativa ?? f.traduccion,
            ...(m.id === 'motor' ? { esperableInmoOff: esperableInmoOff(f, inmovilizador) } : {}),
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
    if (['ok', 'parcial'].includes(m.estado) && !m.copia)
      errores.push('Lectura sin copia comprobada.');
    if (errores.length) {
      if (m.estado === 'ok') m.estado = 'parcial';
      m.motivo = errores.join(' ');
    }
  }
  return {
    origen: modo === 'demo' ? 'demo' : 'fisico',
    modulos,
    tension: tensionInforme,
    inmovilizador: perfilDeclarado(inmovilizador, {
      modo,
      evidenciaSimulada,
      ews: modulos.find((m) => m.id === 'ews'),
    }),
  };
}
module.exports = { recogerVehiculo, semanaBorrado, perfilGm5 };
