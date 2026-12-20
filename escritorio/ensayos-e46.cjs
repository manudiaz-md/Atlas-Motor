'use strict';
// Ensayos de interfaz. No hay puente, nombres de trabajo, comandos ni parámetros de EDIABAS.
const procedures = Object.freeze({
  actuador: Object.freeze({
    necesita: ['contacto', 'motorParado', 'zonaLibre'],
    explica:
      'Simulación: el ventilador de ejemplo se pondría en marcha. Comprueba contacto, motor parado y manos fuera de la zona. La parada de esta demostración no es una parada física.',
  }),
  calibracion: Object.freeze({
    necesita: ['llano', 'quieto', 'ruedasRectas'],
    explica:
      'Simulación: se compara una medida ficticia antes y después; se exige llano, vehículo quieto y ruedas rectas.',
  }),
  purga: Object.freeze({
    necesita: ['ordenDelManual'],
    explica:
      'Simulación de un asistente. Sin orden real de ruedas, instrucciones hidráulicas ni ciclos de válvulas. Consulta el procedimiento BMW exacto para ese sistema.',
  }),
});
const phases = Object.freeze([
  'Preparación y manual confirmado',
  'Paso de rueda A (ficticio)',
  'Paso de rueda B (ficticio)',
  'Paso de rueda C (ficticio)',
  'Paso de rueda D (ficticio)',
  'Revisión final simulada',
]);
const failure = (message, status = 422) => {
  const e = Error(message);
  e.status = status;
  throw e;
};
function makeEnsayos({ clock = Date.now } = {}) {
  let state = { estado: 'inactivo', tipo: null, mensaje: 'Solo simulación.' };
  let last = null;
  const publicState = () => {
    if (state.tipo === 'actuador' && state.estado === 'en curso' && clock() >= state.fin)
      state = {
        tipo: 'actuador',
        estado: 'finalizado',
        mensaje: 'La simulación terminó por tiempo.',
        paradaVisible: false,
      };
    const { fin, ...v } = state;
    return { ...v, ...(fin ? { restanteMs: Math.max(0, fin - clock()) } : {}) };
  };
  return function ensayo(body) {
    if (body?.modo !== 'demo' || !Object.hasOwn(procedures, body.tipo))
      failure('Este asistente solo funciona en simulación.', 403);
    const { tipo, accion, condiciones, confirmado } = body,
      config = procedures[tipo],
      current = publicState();
    if (accion === 'estado')
      return current.tipo === tipo
        ? current
        : { estado: 'inactivo', tipo, mensaje: config.explica };
    if (accion === 'parar') {
      if (current.tipo !== tipo || current.estado !== 'en curso') return current;
      state = {
        tipo,
        estado: 'detenido',
        mensaje: 'Ensayo simulado detenido. No se envió ningún trabajo.',
        paradaVisible: false,
      };
      return publicState();
    }
    if (accion === 'iniciar') {
      if (current.estado === 'en curso')
        failure('Termina o detén antes el ensayo que está en curso.', 409);
      if (confirmado !== true) failure('Confirma que entiendes lo que simula la prueba.');
      if (config.necesita.some((k) => condiciones?.[k] !== true))
        failure('Faltan condiciones previas: ' + config.explica);
      if (tipo === 'actuador') {
        state = {
          tipo,
          estado: 'en curso',
          mensaje: config.explica,
          fin: clock() + 4000,
          paradaVisible: true,
        };
      } else if (tipo === 'calibracion') {
        state = {
          tipo,
          estado: 'en curso',
          mensaje: config.explica,
          antes: { valor: 4, unidad: '°', origen: 'ficticio' },
          paradaVisible: true,
        };
      } else {
        state = {
          tipo,
          estado: 'en curso',
          mensaje: config.explica,
          paso: 0,
          pasos: [...phases],
          paradaVisible: true,
        };
      }
      last = null;
      return publicState();
    }
    if (
      accion !== 'paso' ||
      current.tipo !== tipo ||
      current.estado !== 'en curso' ||
      tipo === 'actuador'
    )
      failure('No hay un paso de ese tipo en curso.', 409);
    if (confirmado !== true || config.necesita.some((k) => condiciones?.[k] !== true))
      failure('Confirma este paso y las condiciones antes de continuar.');
    if (tipo === 'calibracion') {
      state = {
        ...state,
        estado: 'finalizado',
        mensaje: 'Comparación ficticia completada.',
        despues: { valor: 0, unidad: '°', origen: 'ficticio' },
        paradaVisible: false,
      };
    } else {
      if (!Number.isInteger(body.paso) || body.paso !== state.paso || last === body.paso)
        failure('Sigue el paso actual; no se puede saltar ni repetir.', 409);
      last = body.paso;
      if (state.paso === phases.length - 1)
        state = {
          ...state,
          estado: 'finalizado',
          mensaje: 'Asistente simulado terminado; no se accionó el ABS.',
          paradaVisible: false,
        };
      else state = { ...state, paso: state.paso + 1 };
    }
    return publicState();
  };
}
module.exports = { makeEnsayos };
