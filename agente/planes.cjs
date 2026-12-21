'use strict';
const { obd, tensiones } = require('../escritorio/config.cjs');
const { requisitoProgramacion } = require('../escritorio/voltaje.cjs');
// Orquestación exclusivamente simulada. No importa ni invoca herramientas, procesos o adaptadores.
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const TTL = 10 * 60 * 1000,
  BLOQUEO_PIN = 60 * 1000,
  MAX_INTENTOS = 10,
  MAX_PASOS = 8,
  MAX_PLANES = 200;
const TEMPERATURA_FIXTURE = Object.freeze({ min: 0, max: 110 }); // Margen del ensayo sintético, no especificación real.
const versionValida = (v) =>
  typeof v === 'string' &&
  /^[A-Za-z0-9][A-Za-z0-9-]{7,79}(?![\s\S])/.test(v) &&
  !/(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/i.test(v);
const VARIANTES = Object.freeze({
  actuador: Object.freeze({
    modulos: Object.freeze(['motor', 'cuadro', 'luces', 'confort']),
    titulo: 'Ensayo de actuador ficticio',
    riesgo:
      'En un vehículo real un actuador podría mover una pieza, accionar un relé o generar calor; este ensayo no invoca ningún actuador.',
    rollback:
      'Solo restablecer el estado de la simulación; no hay una orden física ni efecto que deshacer.',
  }),
  'vuelta-atras': Object.freeze({
    modulos: Object.freeze(['motor', 'cuadro', 'luces', 'confort']),
    titulo: 'Restauración de una versión ficticia',
    riesgo:
      'Puede sustituir cambios del escenario; si esa versión no pertenece al mismo módulo simulado, no se restaura.',
    rollback:
      'Conservar como evidencia la copia comprobada de esta sesión; cualquier vuelta posterior se propone y aprueba de nuevo.',
  }),
  'borrado-averias': Object.freeze({
    modulos: Object.freeze(['motor', 'cuadro']),
    titulo: 'Borrado de averías',
    riesgo: 'Se perdería el historial de averías del módulo si fuese una actuación real.',
    rollback:
      'No es reversible. La captura previa conserva la evidencia, pero no restaura el historial en el módulo.',
  }),
  servicio: Object.freeze({
    modulos: Object.freeze(['cuadro']),
    titulo: 'Reinicio de servicio',
    riesgo:
      'Se modificaría el intervalo de mantenimiento. Solo procede tras comprobar el servicio realizado.',
    rollback:
      'Conservar valores anteriores y comprobar el nuevo indicador. La restauración no se presume.',
  }),
  adaptacion: Object.freeze({
    modulos: Object.freeze(['motor']),
    titulo: 'Reinicio de adaptación',
    riesgo:
      'Se descartarían valores aprendidos; el comportamiento puede variar durante el reaprendizaje.',
    rollback:
      'Conservar la referencia previa y verificar el reaprendizaje. No se garantiza recuperar el estado aprendido.',
  }),
  codificacion: Object.freeze({
    modulos: Object.freeze(['cuadro', 'luces', 'confort']),
    titulo: 'Codificación ordinaria',
    riesgo: 'Cambiaría la configuración del módulo; una diferencia deja el plan detenido.',
    rollback:
      'Comparar con la copia de la sesión. En caso de diferencia solo se prepara revisión manual; no se restaura automáticamente.',
  }),
});
const CONTROLES = Object.freeze([
  'Solo simulación; no se conecta ni se escribe en un vehículo.',
  'K+DCAN en ' +
    obd.puerto +
    ', contacto puesto, velocidad cero y conexión disponible en el escenario.',
  'Solo fixture: 0 a 110 °C y ninguna avería crítica activa; equipo enchufado y sin suspensión simulada.',
  'Al menos ' + requisitoProgramacion + ' y cargador en el escenario.',
  'Copia del módulo comprobada en la misma sesión simulada.',
  'Primera operación en banco si hay pieza, salvo prueba de banco registrada.',
  'Volver a medir entre bloques simulados; si cae la tensión, no se inicia el siguiente.',
  'Comparar lectura esperada con observada y detenerse ante cualquier error o diferencia.',
]);
const MOTIVOS = Object.freeze({
  caducado: 'La propuesta de 10 minutos ha caducado. Prepara otra antes de aprobar.',
  registro: 'No se pudo completar el registro; no se continúa.',
  desconectado: 'Modo desconectado o escenario no verificable; no se ejecuta.',
  cable: 'El escenario no acredita el cable K+DCAN en ' + obd.puerto + '.',
  temperatura: 'La temperatura no consta en el intervalo sintético del ensayo.',
  critica: 'No consta que el escenario esté libre de averías críticas activas.',
  equipo: 'El escenario no acredita un equipo enchufado y sin suspensión.',
  contacto: 'El contacto debe estar puesto.',
  movimiento: 'La velocidad debe ser exactamente cero.',
  tension: 'Se requieren ' + requisitoProgramacion + ' o más y cargador conectado.',
  copia: 'Falta una copia verificada de este módulo de la sesión en curso.',
  nuevaCopia: 'No se pudo leer y guardar una copia nueva del siguiente módulo. El plan se detuvo.',
  banco: 'Con pieza de banco, la primera ejecución del tipo debe pasar por banco.',
  ejecutor: 'No hay respuesta verificable del ejecutor simulado.',
  lectura: 'La lectura de comprobación no contiene datos comparables.',
  diferencia: 'La lectura observada no coincide con la esperada. Plan detenido.',
});
const pinValido = (v) => typeof v === 'string' && /^[0-9]{6,12}(?![\s\S])/.test(v);
const object = (v) =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [null, Object.prototype].includes(Object.getPrototypeOf(v));
const fallo = (code, message) => Object.assign(Error(message), { code });
const escrituraDeModulo = (paso) =>
  ['codificacion', 'programacion', 'reprogramacion'].includes(paso?.tipo);
const separaModulos = (pasos) =>
  new Set(pasos.filter(escrituraDeModulo).map((paso) => paso.modulo)).size > 1;
const TERMINAL = new Set(['terminado', 'bloqueado', 'caducado']);
function frozen(v) {
  if (v !== null && typeof v === 'object') {
    for (const n of Object.values(v)) frozen(n);
    return Object.freeze(v);
  }
  return v;
}
function plantilla(input, i) {
  if (
    !object(input) ||
    !Object.hasOwn(input, 'tipo') ||
    !Object.hasOwn(input, 'modulo') ||
    typeof input.tipo !== 'string' ||
    typeof input.modulo !== 'string' ||
    !Object.hasOwn(VARIANTES, input.tipo) ||
    !VARIANTES[input.tipo].modulos.includes(input.modulo)
  )
    throw fallo('PASO_NO_PERMITIDO', 'El plan incluye un tipo o módulo no permitido.');
  const { tipo, modulo } = input,
    { titulo, riesgo, rollback } = VARIANTES[tipo];
  const restaurar = tipo === 'vuelta-atras';
  if (
    Object.keys(input).length !== (restaurar ? 3 : 2) ||
    (restaurar && (!Object.hasOwn(input, 'version') || !versionValida(input.version)))
  )
    throw fallo(
      'PASO_NO_PERMITIDO',
      'Solo se admite una referencia de versión ficticia en una vuelta atrás. Paso no permitido.',
    );
  return {
    indice: i + 1,
    tipo,
    modulo,
    ...(restaurar ? { version: input.version } : {}),
    titulo,
    riesgo,
    rollback,
    controles: [...CONTROLES],
    estado: 'pendiente',
    razon: null,
  };
}
function preflight(s, step) {
  if (!object(s) || s.conectado !== true || (s.modo && s.modo !== 'demo')) return 'desconectado';
  if (s.cable !== 'K+DCAN' || s.puerto !== obd.puerto) return 'cable';
  if (s.contacto !== true) return 'contacto';
  if (s.velocidad !== 0) return 'movimiento';
  if (
    !Number.isFinite(s.temperatura) ||
    s.temperatura < TEMPERATURA_FIXTURE.min ||
    s.temperatura > TEMPERATURA_FIXTURE.max
  )
    return 'temperatura';
  if (s.averiaCritica !== false) return 'critica';
  if (s.enchufado !== true || s.sinSuspension !== true) return 'equipo';
  if (
    typeof s.tension !== 'number' ||
    !Number.isFinite(s.tension) ||
    s.tension < tensiones.programacion ||
    s.cargador !== true
  )
    return 'tension';
  if (
    s.copia?.verificada !== true ||
    s.copia.mismaSesion !== true ||
    s.copia.modulo !== step.modulo
  )
    return 'copia';
  if (s.copia.modo !== undefined && s.copia.modo !== 'demo') return 'copia';
  if (
    !object(s.banco) ||
    typeof s.banco.pieza !== 'boolean' ||
    (s.banco.pieza && s.banco.verificado !== true && s.banco.enBanco !== true)
  )
    return 'banco';
  return null;
}
function lecturaComparable(v) {
  // Los valores solo se usan para cotejar en memoria; no se guardan en la vista ni en el registro.
  let total = 0;
  function copy(x, depth) {
    if (++total > 500 || depth > 12) throw new Error('lectura');
    if (x === null || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)))
      return x;
    if (typeof x === 'string' && x.length <= 4096) return x;
    if (Array.isArray(x)) return Array.from(x, (y) => copy(y, depth + 1));
    if (object(x))
      return Object.fromEntries(
        Object.keys(x)
          .sort()
          .map((k) => [k, copy(x[k], depth + 1)]),
      );
    throw new Error('lectura');
  }
  if (
    v === null ||
    v === undefined ||
    (typeof v === 'string' && !v.trim()) ||
    (object(v) && !Object.keys(v).length)
  )
    throw new Error('lectura');
  return JSON.stringify(copy(v, 0));
}
function crearMotor({
  clock = Date.now,
  pin,
  readSafety = () => ({ conectado: false }),
  runStep,
  actualizarCopia,
  audit = () => {},
} = {}) {
  if (
    typeof clock !== 'function' ||
    typeof readSafety !== 'function' ||
    typeof audit !== 'function' ||
    (actualizarCopia !== undefined && typeof actualizarCopia !== 'function') ||
    (runStep !== undefined && typeof runStep !== 'function')
  )
    throw new TypeError('Configuración del motor simulado no válida.');
  if (pin !== undefined && !pinValido(pin))
    throw fallo('PIN_CONFIG', 'El PIN local debe tener de 6 a 12 dígitos ASCII.');
  const sal = randomBytes(16),
    hash = pin === undefined ? null : scryptSync(pin, sal, 32);
  pin = undefined;
  let ultimoTiempo = -Infinity,
    fallos = 0,
    prohibidoHasta = -Infinity,
    activo = null;
  const planes = new Map();
  function ahora() {
    const actual = clock();
    if (!Number.isFinite(actual) || Math.abs(actual) > 8.63e15)
      throw new Error('Reloj no disponible.');
    ultimoTiempo = Math.max(ultimoTiempo, actual);
    return ultimoTiempo;
  }
  const iso = (t) => new Date(t).toISOString();
  function snapshot(p) {
    return frozen(
      structuredClone({
        id: p.id,
        modo: 'demo',
        estado: p.estado,
        creado: iso(p.creado),
        expira: iso(p.expira),
        siguiente: TERMINAL.has(p.estado) ? null : p.cursor + 1,
        aprobacionPorModulo: p.aprobacionPorModulo,
        razon: p.razon,
        pasos: p.pasos,
        historial: p.historial,
      }),
    );
  }
  async function evento(p, nombre, mensaje, step = null) {
    const fecha = iso(ahora()),
      indice = step?.indice ?? null;
    p.historial.push({ fecha, evento: nombre, indice, mensaje });
    const data = {
      fecha,
      id: p.id,
      modo: 'demo',
      evento: nombre,
      estado: p.estado,
      indice,
      mensaje,
    };
    if (step) {
      data.tipo = step.tipo;
      data.modulo = step.modulo;
    }
    await audit(frozen(data));
  }
  function vence(p) {
    if ((p.estado === 'propuesto' || p.estado === 'pendiente') && ahora() >= p.expira) {
      p.estado = 'caducado';
      p.razon = MOTIVOS.caducado;
      void evento(p, 'caducado', p.razon).catch(() => {});
    }
  }
  const avisoPermanente =
    'PIN deshabilitado para esta sesión. Reinicia TITÁN para aprobar o crear nuevas propuestas.';
  function pinEstado() {
    const permanente = fallos >= MAX_INTENTOS;
    const retryAfterMs = permanente ? 0 : Math.max(0, prohibidoHasta - ahora());
    return Object.freeze({
      fallos,
      bloqueado: permanente || retryAfterMs > 0,
      permanente,
      retryAt: retryAfterMs > 0 ? prohibidoHasta : null,
      retryAfterMs,
    });
  }
  function falloPin(code, mensaje) {
    const { retryAt, retryAfterMs } = pinEstado();
    return Object.assign(fallo(code, mensaje), { retryAt, retryAfterMs });
  }
  function exigirHabilitado() {
    if (fallos >= MAX_INTENTOS) throw falloPin('pin-deshabilitado', avisoPermanente);
  }
  function autenticar(input) {
    exigirHabilitado();
    if (!hash) throw fallo('PIN_NO_CONFIGURADO', 'No hay PIN local habilitado para aprobar.');
    const { retryAfterMs } = pinEstado();
    if (retryAfterMs > 0)
      throw falloPin(
        'pin-en-espera',
        `PIN en espera. Quedan ${Math.ceil(retryAfterMs / 1000)} segundos.`,
      );
    const forma = pinValido(input),
      prueba = scryptSync(forma ? input : '000000', sal, 32);
    if (!timingSafeEqual(prueba, hash) || !forma) {
      if (++fallos >= MAX_INTENTOS) {
        prohibidoHasta = -Infinity;
        for (const p of planes.values())
          if (!TERMINAL.has(p.estado)) {
            p.estado = 'bloqueado';
            p.razon = avisoPermanente;
            for (const paso of p.pasos)
              if (paso.estado !== 'verificado') {
                paso.estado = 'invalidado';
                paso.razon = avisoPermanente;
              }
            void evento(p, 'invalidado', avisoPermanente).catch(() => {});
          }
        throw falloPin('pin-deshabilitado', avisoPermanente);
      }
      const espera = BLOQUEO_PIN * 2 ** (fallos - 1);
      prohibidoHasta = ahora() + espera;
      throw falloPin(
        'pin-incorrecto',
        `PIN incorrecto. Espera ${espera / 60000} min antes de volver a probar.`,
      );
    }
  }
  function preparar(pasos) {
    exigirHabilitado();
    if (!Array.isArray(pasos) || !pasos.length || pasos.length > MAX_PASOS)
      throw fallo('PLAN_NO_VALIDO', 'Se requiere un plan de 1 a 8 pasos permitidos.');
    const lista = Array.from(pasos, plantilla);
    if (planes.size >= MAX_PLANES) {
      for (const p of planes.values()) vence(p);
      for (const p of planes.values())
        if (TERMINAL.has(p.estado)) {
          planes.delete(p.id);
          break;
        }
      if (planes.size >= MAX_PLANES)
        throw fallo('PLANES_COMPLETOS', 'Hay demasiadas propuestas pendientes.');
    }
    const creado = ahora(),
      p = {
        id: randomUUID(),
        creado,
        expira: creado + TTL,
        estado: 'propuesto',
        razon: null,
        cursor: 0,
        pasos: lista,
        aprobacionPorModulo: separaModulos(lista),
        historial: [],
      };
    planes.set(p.id, p);
    p.registro = evento(p, 'propuesto', 'Propuesta exclusivamente simulada.').then(
      () => true,
      () => false,
    );
    return snapshot(p);
  }
  function listar() {
    const out = [];
    for (const p of planes.values()) {
      vence(p);
      out.push(snapshot(p));
    }
    return frozen(out);
  }
  function estado(id) {
    const p = planes.get(id);
    if (!p) return null;
    vence(p);
    return snapshot(p);
  }
  async function detener(p, step, key) {
    if (fallos >= MAX_INTENTOS) return snapshot(p);
    p.estado = 'bloqueado';
    p.razon = MOTIVOS[key];
    if (step && step.estado !== 'verificado') {
      step.estado = 'error';
      step.razon = p.razon;
    }
    try {
      await evento(p, 'bloqueado', p.razon, step);
    } catch {}
    return snapshot(p);
  }
  async function aprobar(input) {
    exigirHabilitado();
    if (
      !object(input) ||
      typeof input.id !== 'string' ||
      !['todo', 'paso'].includes(input.alcance) ||
      !Object.hasOwn(input, 'pin')
    )
      throw fallo('APROBACION_NO_VALIDA', 'La aprobación debe indicar plan, PIN local y alcance.');
    const { id, alcance } = input;
    autenticar(input.pin);
    const p = planes.get(id);
    if (!p) throw fallo('PLAN_NO_EXISTE', 'No existe la propuesta.');
    vence(p);
    if (TERMINAL.has(p.estado)) return snapshot(p);
    if (p.aprobacionPorModulo && alcance === 'todo') {
      throw Object.assign(
        fallo(
          'APROBACION_POR_MODULO',
          'Este plan escribe en más de un módulo. Aprueba un paso cada vez con el PIN.',
        ),
        { status: 409 },
      );
    }
    if (activo) throw fallo('PLAN_EN_CURSO', 'Ya hay una simulación en curso.');
    activo = id;
    p.estado = 'en-curso';
    const invalidado = () => fallos >= MAX_INTENTOS;
    try {
      if (!(await p.registro)) return await detener(p, null, 'registro');
      if (invalidado()) return snapshot(p);
      try {
        await evento(
          p,
          'aprobado',
          alcance === 'todo' ? 'Aprobados los pasos restantes.' : 'Aprobado solo el próximo paso.',
          p.pasos[p.cursor],
        );
      } catch {
        return await detener(p, null, 'registro');
      }
      const fin = alcance === 'todo' ? p.pasos.length : p.cursor + 1;
      while (p.cursor < fin) {
        if (invalidado()) return snapshot(p);
        const step = p.pasos[p.cursor],
          contexto = frozen({
            modo: 'demo',
            planId: id,
            indice: step.indice,
            paso: structuredClone(step),
          });
        let motivo;
        try {
          motivo = preflight(await readSafety(frozen({ ...contexto, fase: 'antes' })), step);
        } catch {
          motivo = 'desconectado';
        }
        if (invalidado()) return snapshot(p);
        if (motivo) return await detener(p, step, motivo);
        if (!runStep) return await detener(p, step, 'ejecutor');
        step.estado = 'en-curso';
        try {
          await evento(
            p,
            'inicio',
            'Inicio del paso simulado; no se escribe en ningún módulo.',
            step,
          );
        } catch {
          return await detener(p, step, 'registro');
        }
        if (invalidado()) return snapshot(p);
        let r;
        try {
          r = await runStep(contexto);
        } catch {
          return await detener(p, step, 'ejecutor');
        }
        if (invalidado()) return snapshot(p);
        if (
          !object(r) ||
          (r.modo && r.modo !== 'demo') ||
          !Object.hasOwn(r, 'esperado') ||
          !Object.hasOwn(r, 'observado')
        )
          return await detener(p, step, 'lectura');
        let esperado, observado;
        try {
          esperado = lecturaComparable(r.esperado);
          observado = lecturaComparable(r.observado);
        } catch {
          return await detener(p, step, 'lectura');
        }
        if (esperado !== observado) return await detener(p, step, 'diferencia');
        step.estado = 'verificado';
        p.cursor++;
        try {
          await evento(p, 'verificado', 'Lectura de comprobación simulada coincidente.', step);
        } catch {
          return await detener(p, step, 'registro');
        }
        // Bloques discretos del fixture: consulta fresca después de cada ejecución, nunca se inicia el siguiente ante una caída.
        if (invalidado()) return snapshot(p);
        try {
          motivo = preflight(await readSafety(frozen({ ...contexto, fase: 'despues' })), step);
        } catch {
          motivo = 'desconectado';
        }
        if (invalidado()) return snapshot(p);
        if (motivo) return await detener(p, null, motivo);
        const siguiente = p.pasos[p.cursor];
        if (
          p.aprobacionPorModulo &&
          escrituraDeModulo(siguiente) &&
          siguiente.modulo !== step.modulo
        ) {
          let actualizada = false;
          try {
            actualizada =
              (await actualizarCopia?.(
                frozen({ modo: 'demo', planId: id, paso: structuredClone(siguiente) }),
              )) === true;
          } catch {}
          if (invalidado()) return snapshot(p);
          if (!actualizada) return await detener(p, siguiente, 'nuevaCopia');
          try {
            await evento(
              p,
              'copia-del-siguiente-modulo',
              'Nueva copia verificada del siguiente módulo en simulación.',
              siguiente,
            );
          } catch {
            return await detener(p, siguiente, 'registro');
          }
        }
      }
      p.estado = p.cursor === p.pasos.length ? 'terminado' : 'pendiente';
      try {
        await evento(
          p,
          p.estado,
          p.estado === 'terminado'
            ? 'Plan simulado terminado.'
            : 'Siguiente paso pendiente de aprobación.',
        );
      } catch {
        return await detener(p, null, 'registro');
      }
      vence(p);
      return snapshot(p);
    } finally {
      activo = null;
    }
  }
  function propuesta(id) {
    const plan = planes.get(id);
    const actual = clock();
    return plan &&
      plan.estado === 'propuesto' &&
      Number.isFinite(actual) &&
      Math.max(actual, ultimoTiempo) < plan.expira
      ? snapshot(plan)
      : null;
  }
  return Object.freeze({ preparar, listar, estado, propuesta, aprobar, pinEstado });
}
module.exports = { crearMotor };
