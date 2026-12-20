'use strict';
const { obd, tensiones } = require('./config.cjs');

const step = (id, estado, detalle, solucion = '') => ({ id, estado, detalle, solucion });
function evaluarConexion(evidence = {}) {
  const validPort = (v) => typeof v === 'string' && /^COM[1-9]\d{0,2}$/.test(v);
  const detected = Array.isArray(evidence.ftdi)
    ? evidence.ftdi
        .filter((x) => x && validPort(x.puerto))
        .map((x) => ({
          puerto: x.puerto,
          codigo: Number.isInteger(x.codigo) ? x.codigo : null,
        }))
    : null;
  const expected = obd.puerto;
  const target = detected?.find((x) => x.puerto === expected);
  const others = [...new Set(detected?.map((x) => x.puerto) ?? [])].sort(
    (a, b) => Number(a.slice(3)) - Number(b.slice(3)),
  );
  const cable = evidence.adaptadorOk === true || target?.codigo === 0;
  let p;
  if (cable) p = step('cable', 'ok', 'K+DCAN detectado en ' + expected + '.');
  else if (target)
    p = step(
      'cable',
      'error',
      'El adaptador no está listo.',
      'Abre Administrador de dispositivos y revisa el controlador FTDI antes de volver a comprobar.',
    );
  else if (others.length)
    p = step(
      'cable',
      'error',
      'FTDI detectado en ' + others.join(', ') + ', no en ' + expected + '.',
      'Abre «Configurar cable». No cambies un puerto ocupado.',
    );
  else if (detected)
    p = step(
      'cable',
      'error',
      'No se detecta K+DCAN en ' + expected + '.',
      'Enchufa el cable al portátil. Si Windows no lo reconoce, revisa el controlador FTDI.',
    );
  else p = step('cable', 'pendiente', 'Puerto sin comprobar.', 'Pulsa «Comprobar conexión».');

  let e;
  if (evidence.programasBmwAbiertos === true)
    e = step(
      'ediabas',
      'error',
      'Hay programas BMW abiertos.',
      'Cierra INPA, Tool32, NCS Expert y WinKFP y vuelve a comprobar.',
    );
  else if (evidence.ediabasOK === true)
    e = step('ediabas', 'ok', 'Configuración de EDIABAS comprobada.');
  else if (evidence.ediabasOK === false)
    e = step(
      'ediabas',
      'error',
      'EDIABAS no está comprobado.',
      'Revisa la instalación y la configuración local. No cambies el puerto mientras otro programa BMW lo esté usando.',
    );
  else e = step('ediabas', 'pendiente', 'EDIABAS sin comprobar.', 'Pulsa «Comprobar conexión».');

  const source = origenTension(evidence.tension);
  const value = source ? evidence.tension.valor : null;
  const v =
    source && value !== null
      ? step(
          'tension',
          value >= tensiones.lectura ? 'ok' : 'error',
          textoTension(evidence.tension) + '.',
        )
      : step(
          'tension',
          'pendiente',
          evidence.motivoTensionDme === 'sin-tension-dme-verificada'
            ? 'DME sin dato de tensión.'
            : 'Tensión sin dato.',
          'Si TITÁN no puede medirla, indica la tensión comprobada.',
        );
  const c =
    evidence.contacto === true
      ? step('contacto', 'ok', 'Contacto puesto.')
      : evidence.contacto === false
        ? step('contacto', 'error', 'Contacto quitado.', 'Pon el contacto sin arrancar el motor.')
        : step(
            'contacto',
            'pendiente',
            'El contacto no se ha podido comprobar.',
            'Confirma que está puesto y el motor apagado.',
          );
  const d =
    evidence.dme === 'respuesta'
      ? step('dme', 'ok', 'La DME responde.')
      : evidence.dme === 'sin-respuesta'
        ? step(
            'dme',
            'error',
            'La DME no responde.',
            'Comprueba el contacto, el cable y, si tu coche tiene conector redondo en el vano motor, que su tapa esté colocada.',
          )
        : step(
            'dme',
            'pendiente',
            'DME sin identificar.',
            'Identifica el motor una vez comprobada la conexión.',
          );
  return {
    puertoEsperado: expected,
    puertoDetectado: cable ? expected : others.length === 1 ? others[0] : null,
    puedeLeer: source !== null && value !== null && value >= tensiones.lectura,
    pasos: [p, e, v, c, d],
  };
}
function origenTension(dato) {
  if (
    typeof dato?.valor !== 'number' ||
    !Number.isFinite(dato.valor) ||
    dato.valor < 0 ||
    dato.valor > 30
  )
    return null;
  if (dato.origen === 'dme') return 'DME';
  if (dato.origen === 'manual') return 'manual';
  return null;
}
function textoTension(dato) {
  const origen = origenTension(dato);
  return origen
    ? new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(dato.valor) +
        ' V · ' +
        origen
    : '';
}
module.exports = { evaluarConexion, textoTension };
