'use strict';
const { randomUUID } = require('node:crypto');
const volt = require('./voltaje.cjs');
const gl = require('./glosario-de.json');
const { demoActions, demoJob } = require('./simulacion-rev6.cjs');
const {
  leerGrupoSimulado,
  crearResolutorSimulado,
  esGrupoSimulado,
  metaAveriasGrupo,
} = require('./grupos-simulados.cjs');
const lsz = require('./lsz-lectura.cjs');
const { motivoSinDatos } = lsz;
const { dmePorHardware, TRABAJOS_MS42 } = require('./dme-motor.cjs');
const { trabajosBmw } = require('./catalogo-rev6.cjs');
const porGrupo = (d) => ['grupo-simulado', 'grupo-ediabas'].includes(d.variantSource);
const { matchPolicy, isWrite, unimplementedPhysical } = require('./seguridad-e46.cjs');
const SEP = 'traducción orientativa';
const terms = Object.entries(gl.terminos).sort((a, b) => b[0].length - a[0].length);
const rx = new RegExp(
  String.raw`(?<![\p{L}\d])(?:` +
    terms.map(([k]) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    String.raw`)(?![\p{L}\d])`,
  'giu',
);
const words = new Map(terms.map(([k, v]) => [k.toLocaleLowerCase('de'), v]));
function orientativa(original) {
  if (typeof original !== 'string' || !original) return SEP + ': sin texto';
  const out = original.replace(rx, (x) => words.get(x.toLocaleLowerCase('de')) ?? x);
  return (
    SEP +
    ': ' +
    (out === original ? 'sin equivalencias en el glosario; consulta el original.' : out)
  );
}
const writeIds = new Set([
  'borrar-averias',
  'aceite',
  'inspeccion',
  'adaptar-mariposa',
  'adaptar-ralenti',
  'codificar',
  'programar',
]);
const contentWrites = new Set(['codificación', 'programación', 'codificar', 'programar']);
const sinContenido = Object.freeze({
  codificacion: 'sin copia de codificación',
  memoria: 'sin lectura de memoria verificada',
});
const recordingIds = new Set(['iniciar-csv', 'guardar-csv']);
const scrubText = (s) =>
  s.replace(/\b[A-HJ-NPR-Z0-9](?:[ .-]?[A-HJ-NPR-Z0-9]){16}\b/gi, '[Bastidor omitido]');
const bannedKey = (k) =>
  /(?:^|_)(?:VIN|FIN)(?:_|$)|CHASIS|CHASSIS|FAHRGESTELL|PASSWORT|PASSWORD|SECRET|IMMOBILIZER_KEY|ISN/i.test(
    k,
  );
function scrub(obj) {
  if (typeof obj === 'string') return scrubText(obj);
  if (Array.isArray(obj)) return obj.map(scrub);
  if (obj && typeof obj === 'object')
    return Object.fromEntries(
      Object.entries(obj)
        .filter(([k]) => !bannedKey(k))
        .map(([k, v]) => [k, scrub(v)]),
    );
  return obj;
}
class WorkshopError extends Error {
  constructor(message, status = 409, original) {
    super(message);
    this.status = status;
    this.original = typeof original === 'string' ? scrubText(original) : undefined;
  }
}
const refuse = (msg, status, original) => {
  throw new WorkshopError(msg, status, original);
};
const isNat = (n) => Number.isSafeInteger(n) && n >= 0;
const decimal = (v, len) =>
  typeof v === 'string' &&
  v.length >= 1 &&
  v.length <= len &&
  /^\d+$/.test(v) &&
  v === v.match(/^\d+/)?.[0];
function payload(job, input) {
  const data = scrub(input);
  if (
    data?.exit !== 0 ||
    data.error !== 0 ||
    data.complete !== true ||
    !Array.isArray(data.rows) ||
    !Array.isArray(data.statuses)
  )
    refuse(
      'EDIABAS no completó ' + job + '.',
      502,
      String(data?.mensaje ?? data?.error ?? data?.exit ?? 'Sin respuesta'),
    );
  if (
    data.job !== job ||
    data.rows.some(
      (r) => !isNat(r?.set) || !r.campos || typeof r.campos !== 'object' || Array.isArray(r.campos),
    ) ||
    new Set(data.rows.map((r) => r.set)).size !== data.rows.length
  )
    refuse('Respuesta de ' + job + ' incompleta o incoherente.', 502);
  const bad = data.statuses.find((s) => s?.valor !== 'OKAY');
  if (
    !data.statuses.length ||
    bad ||
    data.statuses.some((s) => !isNat(s?.set)) ||
    new Set(data.statuses.map((s) => s.set)).size !== data.statuses.length ||
    data.rows.some(
      (r) =>
        Object.hasOwn(r.campos, 'JOB_STATUS') &&
        !data.statuses.some((x) => x.set === r.set && x.valor === r.campos.JOB_STATUS),
    )
  )
    refuse(
      'No se confirmó el éxito de ' + job + '.',
      502,
      bad?.valor ?? (data.statuses.length ? 'Estado incoherente' : 'JOB_STATUS ausente'),
    );
  return data;
}
function identity(data) {
  const rows = data.rows.filter((r) => Object.hasOwn(r.campos, 'ID_BMW_NR'));
  if (
    rows.length !== 1 ||
    !decimal(rows[0].campos.ID_BMW_NR, 11) ||
    rows[0].campos.ID_BMW_NR.length < 7
  )
    refuse('La respuesta no contiene una identificación BMW inequívoca.', 502);
  return Object.fromEntries(Object.entries(rows[0].campos).filter(([k]) => k.startsWith('ID_')));
}
function faults(data, sinContador = false) {
  const counts = data.rows
    .filter((r) => Object.hasOwn(r.campos, 'F_ANZ_NR'))
    .map((r) => r.campos.F_ANZ_NR);
  const entries = data.rows
    .filter((r) => Object.hasOwn(r.campos, 'F_ORT_NR'))
    .sort((a, b) => a.set - b.set);
  if (
    (!sinContador && !counts.length) ||
    counts.some((c) => !decimal(c, 3) || Number(c) !== entries.length)
  )
    refuse('El contador de averías no coincide con los resultados.', 502);
  return entries.map(({ campos: f }) => {
    if (!decimal(f.F_ORT_NR, 5) && !/^[0-9A-F]{1,6}$/i.test(f.F_ORT_NR ?? ''))
      refuse('Falta el código de una avería.', 502);
    // Una avería sin texto se enseña con su código: no se descarta la lectura entera.
    const texto =
      typeof f.F_ORT_TEXT === 'string' && f.F_ORT_TEXT.trim() ? f.F_ORT_TEXT : 'Sin texto de BMW';
    return {
      codigo: f.F_ORT_NR,
      texto,
      orientativa: orientativa(texto),
      frecuencia: decimal(f.F_HFK, 4) ? Number(f.F_HFK) : null,
      // El DSC MK60 no usa F_ART: da el síntoma y si está presente en campos propios.
      tipo: [
        ...Array.from({ length: 8 }, (_, i) => f['F_ART' + (i + 1) + '_TEXT']),
        f.F_SYMPTOM_TEXT,
        f.F_VORHANDEN_TEXT,
      ]
        .filter((x) => typeof x === 'string' && x && !/^-+$/.test(x.trim()))
        .join(' · '),
    };
  });
}
const exampleFaults = [
  {
    F_ORT_NR: '17',
    F_ORT_TEXT: 'Lambdasonde: Leitungsunterbrechung, sporadisch',
    F_HFK: '2',
    F_ART1_TEXT: 'sporadisch',
  },
  {
    F_ORT_NR: '19',
    F_ORT_TEXT: 'Nockenwelle: Signal unplausibel, statisch',
    F_HFK: '1',
    F_ART1_TEXT: 'statisch',
  },
];
const demoMotorFields = [
  { clave: 'SIM_RPM', etiqueta: 'Régimen del motor', unidad: 'rpm' },
  { clave: 'SIM_REFRIGERANTE', etiqueta: 'Temperatura de refrigerante', unidad: '°C' },
  { clave: 'SIM_VOLTAJE', etiqueta: 'Tensión', unidad: 'V' },
  { clave: 'SIM_CARGA', etiqueta: 'Carga calculada', unidad: '%' },
  { clave: 'SIM_VELOCIDAD', etiqueta: 'Velocidad', unidad: 'km/h' },
];
const demoFields = {
  motor: demoMotorFields,
  cuadro: [{ clave: 'SIM_NIVEL', etiqueta: 'Nivel de combustible', unidad: '%' }],
  dsc: [{ clave: 'SIM_RUEDA_DI', etiqueta: 'Rueda delantera izquierda', unidad: 'km/h' }],
  clima: [{ clave: 'SIM_CLIMA', etiqueta: 'Temperatura interior', unidad: '°C' }],
};
const demoReferences = Object.freeze({ cuadro: 'KOMBI46', dsc: 'DSC_MK60', clima: 'IHKA46' });
function synthetic(mod, a, state, now) {
  const job = demoJob(a.id);
  const referencia = demoReferences[mod.id] ?? mod.sgbd ?? mod.id;
  const row = [
    { set: 0, campos: { VARIANTE: referencia } },
    { set: 1, campos: { JOB_STATUS: 'OKAY' } },
  ];
  if (a.id === 'identificar')
    Object.assign(row[1].campos, {
      ID_BMW_NR: { motor: '1234567', cuadro: '2000001', dsc: '3000001', clima: '4000001' }[mod.id],
      ID_HW_NR: '01',
      ID_SW_NR: '0100',
      ID_COD_INDEX: '02',
      ID_DIAG_INDEX: '03',
    });
  if (a.id === 'leer-averias') {
    const f = state.borradas || mod.id !== 'motor' ? [] : exampleFaults;
    row[1].campos.F_ANZ_NR = String(f.length);
    for (const [i, x] of f.entries()) row.push({ set: i + 2, campos: x });
  }
  if (a.id === 'borrar-averias') state.borradas = true;
  if (a.id === 'datos-vivo')
    Object.assign(
      row[1].campos,
      Object.fromEntries(
        (demoFields[mod.id] || []).map((f, i) => [
          f.clave,
          String(
            mod.id === 'motor'
              ? [726 + (Math.floor(now / 1000) % 23), 86, 13.8, 16, 0][i]
              : { cuadro: 62, dsc: 0, clima: 21 }[mod.id],
          ),
        ]),
      ),
    );
  return {
    job,
    unit: referencia,
    resolvedVariant: referencia,
    complete: true,
    exit: 0,
    error: 0,
    statuses: [{ set: 1, valor: 'OKAY' }],
    rows: row,
    origin: 'sintetico',
  };
}
function readings(data, fields) {
  const collected = Object.assign({}, ...data.rows.map((r) => r.campos));
  if (!Array.isArray(fields) || !fields.length)
    refuse('Faltan campos y unidades verificados para estos datos.', 409);
  return fields.map((f) => {
    const raw = collected[f.clave];
    if (
      typeof raw !== 'string' ||
      !/^[-+]?\d+(?:[.,]\d+)?(?:E[-+]?\d{1,3})?$/i.test(raw) ||
      !Number.isFinite(Number(raw.replace(',', '.')))
    )
      refuse('No hay valor numérico válido para ' + f.etiqueta + '.', 502);
    const unit = f.unidadCampo ? collected[f.unidadCampo] : f.unidad;
    if (typeof unit !== 'string' || !unit.trim() || unit.length > 40)
      refuse('Falta la unidad real de ' + f.etiqueta + '.', 502);
    return {
      clave: f.clave,
      etiqueta: f.etiqueta,
      unidad: /^1\s*\/\s*min$/i.test(unit.trim()) ? 'rpm' : unit.trim(),
      valor: Number(raw.replace(',', '.')),
    };
  });
}
function makeWorkshop({
  catalog,
  runCatalog,
  store,
  clock = Date.now,
  resolverGrupoSimulado = crearResolutorSimulado(),
  runLsz = require('./ediabas-rev6.cjs').runLsz,
  runGrupo = require('./ediabas-rev6.cjs').runGrupo,
  copiaRestaurable = () => false,
}) {
  const sesion = randomUUID(),
    states = new Map();
  let busy = false;
  const copiaFrescaSimulada = Symbol();
  function context(r, m) {
    const key = [r.modo, m.id, r.destino].join(':');
    if (!states.has(key))
      states.set(key, {
        borradas: false,
        sgbd: null,
        dmeMirada: false,
        samples: null,
        times: [],
        identidad: null,
        leido: false,
        diagnostico: null,
        codificacion: false,
      });
    return states.get(key);
  }
  function provenance(r, m, s) {
    return { sesion, modo: r.modo, modulo: m.id, variante: s.variante, destino: r.destino };
  }
  /* Toda lectura correcta pasa por aquí. Solo la copia de «identificar» queda en s.copia y
     puede respaldar una escritura; s.diagnostico sirve para informar de lo guardado. */
  function copiarLectura(r, m, variante, datos) {
    const p = provenance(r, m, { variante });
    const copia = store.guardarCopia({ ...p, datos });
    if (!store.verificarCopia({ ...p, ref: copia }))
      refuse('La lectura de ' + m.nombre + ' no se pudo guardar con una copia comprobada.', 502);
    const s = context(r, m);
    s.diagnostico = { copia, procedencia: p };
    s.codificacion = Array.isArray(datos.codificacion);
    store.registrar({
      fecha: stamp(),
      modo: r.modo,
      modulo: m.id,
      variante,
      trabajo: 'copia automática',
      resultado: 'guardada',
      archivo: copia.archivo,
    });
    return copia;
  }
  function stamp() {
    return new Date(clock()).toISOString();
  }
  /* Fichero de la centralita: el que indicó su hardware o, sin ese dato, el del catálogo. */
  const sgbdDe = (r, m, s) => (r.modo === 'fisico' && s.sgbd) || m.sgbd;
  async function execute(m, a, r, s) {
    const sgbd = sgbdDe(r, m, s);
    if (!a) refuse('Trabajo fuera del catálogo: pendiente de ficha.');
    if (r.modo === 'fisico' && !matchPolicy(m.id, a))
      refuse('Este módulo no admite ese trabajo en TITÁN.', 403);
    const job = r.modo === 'demo' ? demoJob(a.id) : a.trabajo;
    const base = {
      fecha: stamp(),
      modo: r.modo,
      modulo: m.id,
      variante: (r.modo === 'fisico' ? sgbd : (s.variante ?? sgbd)) ?? null,
      trabajo: job,
      destino: r.destino,
      archivo: null,
    };
    // Keep the audit precondition even on simulated writes.
    store.registrar({ ...base, resultado: 'inicio' });
    let result;
    try {
      result =
        r.modo === 'demo'
          ? esGrupoSimulado(m.id)
            ? await leerGrupoSimulado({
                modulo: m,
                accion: a.id,
                modo: r.modo,
                resolver: resolverGrupoSimulado,
                varianteAnterior: s.variante,
              })
            : synthetic(m, a, s, clock())
          : !m.sgbd
            ? await runGrupo(m.id, a.id)
            : await runCatalog(m.id, a.id, ...(sgbd === m.sgbd ? [] : [sgbd]));
      if (r.modo === 'demo' && esGrupoSimulado(m.id) && !result)
        refuse('No se pudo resolver una variante autorizada del grupo simulado.', 502);
      const motivo = r.modo === 'fisico' ? motivoSinDatos(result) : null;
      if (motivo) {
        // Pueden haber cambiado de coche: la próxima lectura vuelve a preguntar qué DME es.
        s.sgbd = null;
        s.dmeMirada = false;
        refuse(motivo, 502, String(result.error ?? result.exit));
      }
      if (r.modo === 'fisico' && !m.sgbd) {
        if (result?.origin === 'sintetico') refuse('La respuesta no procede del coche.', 502);
        if (result?.exit === 0 && !m.variantes.some((v) => v.sgbd === result.resolvedVariant))
          refuse('El coche lleva una variante de este módulo que TITÁN no reconoce.', 502);
      } else if (
        r.modo === 'fisico' &&
        (result?.origin === 'sintetico' || (result?.unit !== undefined && result.unit !== sgbd))
      )
        refuse('El módulo de la respuesta no coincide con el catálogo.', 502);
      result = payload(job, result);
      for (const set of result.rows) {
        const variant = set.campos.VARIANTE;
        if (r.modo === 'fisico' && m.sgbd && variant && variant.toUpperCase() !== sgbd)
          refuse('La variante indicada no coincide con el catálogo.', 502, String(variant));
      }
    } catch (e) {
      store.registrar({ ...base, resultado: 'error' });
      throw e;
    }
    store.registrar({ ...base, resultado: 'respuesta recibida' });
    s.leido = true;
    return result;
  }
  function comprobarDme(m, accion, s) {
    if (m.id === 'motor' && s.sgbd === 'MS420DS0' && !TRABAJOS_MS42.includes(accion))
      refuse('La MS42 no tiene ese trabajo. Usa «Borrar todas las adaptaciones».');
  }
  /* Comprueba la solicitud completa antes de reservar el cable. No ejecuta ningún trabajo. */
  function prepararTrabajo(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request))
      refuse('Solicitud no válida.', 400);
    if (
      Object.keys(request).some(
        (k) =>
          !['modo', 'modulo', 'accion', 'tension', 'cargador', 'confirmado', 'destino'].includes(k),
      )
    )
      refuse('No se admiten parámetros libres.', 400);
    const { modo, modulo, accion, confirmado, destino } = request,
      r = request;
    if (
      !['demo', 'fisico'].includes(modo) ||
      !['coche', 'banco'].includes(destino) ||
      typeof modulo !== 'string' ||
      !Object.hasOwn(catalog, modulo) ||
      typeof accion !== 'string'
    )
      refuse('Módulo o modo no permitido.', 400);
    const lecturaLsz = modo === 'fisico' && destino === 'coche' && lsz.esLecturaLsz(modulo, accion);
    const m = catalog[modulo],
      list = lecturaLsz
        ? { 'leer-averias': { id: 'leer-averias', tipo: 'lectura', trabajo: 'FS_LESEN' } }
        : modo === 'demo'
          ? demoActions(modulo)
          : { ...trabajosBmw(m), ...m.acciones };
    if (accion === volt.accionTensionDme)
      refuse('La tensión de la DME se comprueba por la ruta dedicada.', 400);
    if (!Object.hasOwn(list, accion) && !recordingIds.has(accion))
      refuse('Trabajo fuera del catálogo: pendiente de ficha.', 400);
    if (modo === 'fisico' && destino === 'banco' && !m.banco)
      refuse('Este módulo no tiene una pieza de banco registrada.');
    const a = list[accion],
      s = context(r, m),
      writing = writeIds.has(accion) || isWrite(a);
    if (a && modo === 'fisico' && !matchPolicy(m.id, a))
      refuse('Este módulo no admite ese trabajo en TITÁN.', 403);
    const tipo = a?.tipo;
    if (recordingIds.has(accion) && !Object.hasOwn(list, 'datos-vivo'))
      refuse('Datos en vivo: pendiente de ficha.', 400);
    if (contentWrites.has(tipo) || contentWrites.has(accion)) {
      // Cambian el contenido del módulo: sin copia restaurable no hay vuelta atrás.
      if (!copiaRestaurable({ modo, destino, modulo }))
        refuse('Falta una copia restaurable del módulo. Guárdala antes de codificar.', 422);
      refuse('TITÁN todavía no codifica ni programa. Usa NCS Expert o WinKFP.');
    }
    if (modo === 'fisico' && unimplementedPhysical(a))
      refuse('Procedimiento físico pendiente de la ficha y sus condiciones completas.', 409);
    if (modo === 'fisico' && writing) comprobarDme(m, accion, s);
    if (modo === 'fisico' && confirmado !== true)
      refuse('Confirma el diagnóstico físico antes de proceder.', 422);
    if (writing && confirmado !== true)
      refuse('Confirma en español la acción y sus consecuencias.', 422);
    return { r, modo, modulo, accion, destino, m, list, a, s, writing, lecturaLsz };
  }

  async function consultarLsz({ modo, modulo, destino, m }) {
    const conf = m.grupo;
    if (
      conf?.archivo !== lsz.grupo + '.grp' ||
      conf.sha256 !== lsz.huellaGrupo ||
      !lsz.variantes.every((v) =>
        m.variantes.some((x) => x.sgbd === v && x.sha256 === lsz.huellaVariante(v)),
      )
    )
      refuse('Huellas del grupo y descripciones LSZ pendientes.', 403);
    const intentosAllBlocks = [];
    const inicio = Date.now();
    for (const valor of lsz.valoresAllBlocks) {
      if (Date.now() - inicio >= 60000) break;
      const audit = {
        fecha: stamp(),
        modo,
        modulo,
        trabajo: 'FS_LESEN',
        destino,
        argumento: valor,
      };
      store.registrar({ ...audit, resultado: 'inicio' });
      let data, fallo, averias;
      try {
        data = await runLsz(valor);
        fallo = lsz.estadoFallo(data);
        if (!fallo) {
          payload('FS_LESEN', data);
          averias = faults(data, true);
        }
      } catch {
        fallo = { error: 'Resultado LSZ no verificable.', retry: false };
      }
      if (!fallo) {
        intentosAllBlocks.push({ valor, estado: 'correcto', error: null });
        const variante = lsz.varianteRespuesta(data);
        store.registrar({ ...audit, resultado: 'lectura verificada', variante });
        return { rows: data.rows, averias, variante, intentosAllBlocks };
      }
      intentosAllBlocks.push({ valor, estado: 'error', error: fallo.error });
      store.registrar({ ...audit, resultado: fallo.error });
      if (!fallo.retry) break;
    }
    throw Object.assign(new WorkshopError('No se confirmó la lectura LSZ.', 502), {
      estadoLectura: 'sin confirmar en el coche',
      intentosAllBlocks,
    });
  }

  async function leerAveriasLsz(t) {
    const { r, m, s, answer } = t;
    const { rows, averias, variante, intentosAllBlocks } = await consultarLsz(t);
    const copia = copiarLectura(r, m, variante, {
      identificacion: { variante, alcance: 'solo averías, sin IDENT' },
      averias: rows,
    });
    s.leido = true;
    if (!s.variante || s.variante === variante) {
      s.variante = variante;
      s.copia = copia;
    }
    return {
      ...answer,
      averias,
      variante,
      grupo: lsz.grupo,
      origenVariante: 'resolución por grupo EDIABAS',
      estadoLectura: 'verificada en el coche',
      copia,
      intentosAllBlocks,
    };
  }

  /* IDENT responde igual con el fichero de la MS42 y con el de la MS43. Si el hardware es de la
     otra, se repite con su fichero para que averías y datos se interpreten bien. */
  async function identificarDme(m, a, r, s) {
    let d = await execute(m, a, r, s),
      id = identity(d);
    if (r.modo !== 'fisico' || m.id !== 'motor') return { d, id };
    s.dmeMirada = true;
    const dme = dmePorHardware(id);
    if (!dme) return { d, id };
    if (!m.variantes.some((v) => v.sgbd === dme))
      refuse('La centralita del motor no es una MS42 ni una MS43.', 409, dme);
    const repetir = dme !== sgbdDe(r, m, s);
    s.sgbd = dme;
    if (repetir) {
      d = await execute(m, a, r, s);
      id = identity(d);
      if (dmePorHardware(id) !== dme)
        refuse('La identificación del motor cambió durante la lectura.', 502);
    }
    return { d, id };
  }

  const varianteLeida = (d, sgbd) =>
    d.resolvedVariant ||
    (d.variantSource === 'sgbd-fijo' &&
    (d.reportedVariant == null || d.reportedVariant.toUpperCase() === sgbd)
      ? sgbd
      : null);

  async function identificar({ r, modo, m, list, a, s, answer, permiso }) {
    const { d, id } = await identificarDme(m, a, r, s);
    const sgbd = sgbdDe(r, m, s);
    const variant = modo === 'demo' ? d.resolvedVariant || m.sgbd || m.id : varianteLeida(d, sgbd);
    if (modo === 'fisico' && (!variant || (m.sgbd && variant !== sgbd)))
      refuse('No se pudo confirmar la variante de la DME en esta respuesta.', 502);
    const binding =
      modo === 'fisico' && typeof d.deviceId === 'string' && d.deviceId ? d.deviceId : null;
    if (s.variante !== variant || s.binding !== binding) {
      s.copia = null;
      s.samples = null;
      s.times = [];
    }
    s.identidad = id;
    s.variante = variant;
    s.binding = binding;
    const result = {
      ...answer,
      variante: variant,
      identidad: Object.entries(id).map(([clave, valor]) => ({
        clave,
        etiqueta: gl.campos[clave] || clave,
        valor,
      })),
      origenVariante:
        d.variantSource === 'grupo-simulado'
          ? 'resolución por grupo simulada'
          : modo === 'demo'
            ? 'simulación'
            : d.variantSource === 'grupo-ediabas'
              ? 'resolución por grupo EDIABAS'
              : s.sgbd
                ? 'número de hardware de la DME'
                : 'SGBD fijado; resolución por grupo pendiente',
      ...(modo === 'fisico' && s.sgbd ? { dme: s.sgbd.slice(0, 4) } : {}),
      ...(porGrupo(d) ? { grupo: d.grupo } : {}),
    };
    if (
      // Las averías de la LSZ se leen aparte: exigen contrastar sus ocho contadores.
      !(modo === 'fisico' && m.id === 'luces') &&
      Object.hasOwn(list, 'leer-averias') &&
      ((permiso === copiaFrescaSimulada && modo === 'demo') ||
        !s.copia ||
        !store.verificarCopia({ ...provenance(r, m, s), ref: s.copia }))
    ) {
      s.copia = null;
      const f = await execute(m, list['leer-averias'], r, s),
        parsed = faults(f, porGrupo(f));
      if (porGrupo(f)) {
        const meta = metaAveriasGrupo(f);
        if (meta) result.metaAverias = meta;
      }
      const datos = {
        identificacion: d.rows,
        averias: f.rows,
        ...sinContenido,
      };
      for (const [role, id] of [
        ['codificacion', 'leer-codificacion'],
        ['memoria', 'leer-memoria'],
      ]) {
        if (modo === 'fisico' && Object.hasOwn(list, id))
          datos[role] = (await execute(m, list[id], r, s)).rows;
      }
      s.copia = copiarLectura(r, m, variant, datos);
      result.averias = parsed;
    }
    return { ...result, copia: s.copia };
  }

  async function leerAverias({ r, modo, m, list, a, s, answer }) {
    const datos = await execute(m, a, r, s);
    const deGrupo = porGrupo(datos);
    const meta = deGrupo ? metaAveriasGrupo(datos) : null;
    const averias = faults(datos, deGrupo);
    let copia = s.copia;
    if (!copia && modo === 'fisico')
      copia =
        s.diagnostico?.copia ??
        copiarLectura(r, m, datos.resolvedVariant ?? sgbdDe(r, m, s), {
          identificacion: 'sin identificar en esta lectura',
          averias: datos.rows,
          ...sinContenido,
        });
    if (m.id === 'luces' && modo === 'demo') {
      const id = await execute(m, list.identificar, r, s);
      if (id.resolvedVariant !== datos.resolvedVariant)
        refuse('La variante de Luces cambió durante la lectura.', 502);
      copia = copiarLectura(r, m, datos.resolvedVariant, {
        identificacion: id.rows,
        averias: datos.rows,
        ...sinContenido,
      });
      s.copia = copia;
      s.identidad = identity(id);
      s.variante = id.resolvedVariant;
    }
    return {
      ...answer,
      variante: datos.resolvedVariant ?? s.variante ?? sgbdDe(r, m, s),
      averias,
      ...(m.id === 'luces' && modo === 'demo'
        ? { estadoLectura: 'sin confirmar en el coche' }
        : {}),
      ...(deGrupo
        ? {
            origenVariante:
              modo === 'demo' ? 'resolución por grupo simulada' : 'resolución por grupo EDIABAS',
            grupo: datos.grupo,
          }
        : {}),
      ...(meta ? { metaAverias: meta } : {}),
      copia,
    };
  }

  function iniciarCsv({ s, answer }) {
    if (s.samples) refuse('Ya hay una grabación abierta.');
    s.samples = [];
    return { ...answer, grabando: true };
  }

  function guardarCsv({ modo, modulo, m, s, answer }) {
    if (s.samples?.length === 0) {
      s.samples = null;
      return { ...answer, grabando: false, sinMuestras: true };
    }
    if (!s.samples) refuse('La grabación no tiene muestras.');
    const saved = store.guardarCSV({ modo, modulo: m.id, muestras: s.samples });
    s.samples = null;
    store.registrar({
      fecha: stamp(),
      modo,
      modulo,
      variante: s.variante,
      trabajo: 'guardar CSV',
      resultado: 'guardado',
      archivo: saved.archivo,
    });
    return { ...answer, grabando: false, archivo: saved.archivo, sha256: saved.sha256 };
  }

  async function leerDatosVivo({ r, modo, accion, m, list, a, s, answer }) {
    if (s.samples?.length >= 3600)
      refuse('Límite de 3600 muestras. Guarda el CSV antes de continuar.');
    const series =
      modo === 'fisico' && accion === 'datos-vivo'
        ? [
            a,
            ...Object.values(list).filter(
              (x) =>
                x.id.startsWith('senal-') &&
                x.id !== volt.accionTensionDme &&
                x.tipo === 'datos en vivo',
            ),
          ]
        : [a];
    const sample = [];
    const instantes = [];
    const inicio = clock();
    for (const job of series) {
      const datos = await execute(m, job, r, s);
      const leido = clock();
      for (const lec of readings(datos, modo === 'demo' ? demoFields[m.id] : job.campos)) {
        sample.push(lec);
        instantes.push(new Date(leido).toISOString());
      }
    }
    const time = clock();
    const lapsoMs = time - inicio;
    /* Un solo puerto serie: los canales se leen en serie, no a la vez. Se sella cada canal con su
       hora real (instantes) y se declara el lapso del barrido; nunca se presentan como simultáneos. */
    const barrido = {
      inicio: new Date(inicio).toISOString(),
      fin: new Date(time).toISOString(),
      lapsoMs,
      secuencial: series.length > 1,
    };
    s.times = [...s.times, time].slice(-12);
    const dt = time - s.times[0],
      hz = dt > 0 ? Number((((s.times.length - 1) * 1000) / dt).toFixed(2)) : null;
    if (s.samples)
      s.samples.push({ fecha: new Date(time).toISOString(), lectura: sample, instantes, lapsoMs });
    return {
      ...answer,
      variante: s.variante ?? sgbdDe(r, m, s),
      lectura: sample,
      instantes,
      barrido,
      hz,
      grabando: s.samples !== null,
      copia: s.copia,
    };
  }

  /* Averías justo antes o justo después de borrar, con la misma lectura que usa el botón de leer. */
  async function averiasAhora(t) {
    if (t.modo === 'fisico' && t.m.id === 'luces') return consultarLsz(t);
    const d = await execute(t.m, t.list['leer-averias'], t.r, t.s);
    return { rows: d.rows, averias: faults(d, porGrupo(d)) };
  }

  /* Sin identificar, el propio botón identifica y guarda la copia. Con copia, se comprueba que
     sigue siendo el mismo módulo. */
  async function prepararEscritura(t) {
    const { r, modo, m, list, s, answer } = t;
    const fisico = modo === 'fisico';
    if (!s.identidad) {
      if (!fisico) refuse('Identifica primero el módulo para guardar su copia antes de escribir.');
      await identificar({ ...t, a: list.identificar, answer });
    } else if (fisico) {
      const actual = await execute(m, list.identificar, r, s),
        ahora = identity(actual);
      if (
        varianteLeida(actual, sgbdDe(r, m, s)) !== s.variante ||
        (s.binding && actual.deviceId !== s.binding) ||
        Object.keys(s.identidad).some((k) => ahora[k] !== s.identidad[k])
      )
        refuse('Este módulo no es el que se leyó antes. Vuelve a leerlo.');
    }
    if (fisico) comprobarDme(m, t.accion, s);
    if (fisico && m.id === 'luces' && !s.copia) await leerAveriasLsz(t);
    if (!s.copia || !store.verificarCopia({ ...provenance(r, m, s), ref: s.copia }))
      refuse('Falta una copia íntegra de este módulo, variante y sesión.');
  }

  async function escribir(t) {
    const { r, modo, modulo, accion, destino, m, a, s, writing, answer } = t;
    if (!writing) refuse('El panel no ejecuta este trabajo directamente.', 400);
    await prepararEscritura(t);
    const p = provenance(r, m, s);
    let antes, despues, saved, despuesArchivo;
    if (accion === 'borrar-averias') {
      const before = await averiasAhora(t);
      antes = before.averias;
      saved = store.guardarAverias({ ...p, datos: before.rows });
      if (!saved || !store.verificarAverias(saved, p))
        refuse('No se guardó un archivo de averías íntegro. No se ha borrado nada.');
    }
    const written = await execute(m, a, r, s);
    if (accion === 'borrar-averias') {
      try {
        const after = await averiasAhora(t);
        despues = after.averias;
        if (modo === 'fisico') {
          const artifact = store.guardarAverias({ ...p, datos: after.rows });
          if (!store.verificarAverias(artifact, p)) refuse('La captura posterior no está íntegra.');
          despuesArchivo = artifact.archivo;
        }
      } catch (e) {
        refuse(
          'El borrado se ejecutó, pero no se pudo comprobar y guardar el después. Se conserva el antes en ' +
            saved.archivo +
            '.',
          502,
          e.original,
        );
      }
    }
    if (
      modo === 'fisico' &&
      destino === 'banco' &&
      (accion === 'borrar-averias'
        ? antes?.length > 0 && despues?.length === 0
        : written.verificadoEfecto === true)
    )
      store.registrarBanco?.({
        ...p,
        accion,
        prueba: { exito: true, archivo: saved?.archivo ?? s.copia.archivo, despuesArchivo },
      });
    store.registrar({
      fecha: stamp(),
      modo,
      modulo,
      variante: s.variante,
      trabajo: modo === 'demo' ? demoJob(a.id) : a.trabajo,
      resultado:
        modo === 'demo'
          ? 'simulado'
          : accion === 'borrar-averias'
            ? 'releído'
            : 'sin comprobar efecto',
      archivo: saved?.archivo ?? null,
    });
    return {
      ...answer,
      variante: s.variante,
      antes,
      despues,
      archivo: saved?.archivo,
      despuesArchivo,
      copia: s.copia,
      mensaje:
        modo === 'demo'
          ? 'Cambio simulado; no se ha escrito ningún módulo.'
          : accion === 'borrar-averias' && !antes?.length
            ? 'No había averías guardadas.'
            : accion === 'borrar-averias'
              ? despues.length
                ? 'Memoria borrada. Siguen apareciendo ' +
                  despues.length +
                  ': el fallo está presente y hay que repararlo.'
                : 'Memoria borrada y comprobada: ya no hay averías.'
              : 'Adaptación borrada. La centralita la aprenderá de nuevo al conducir.',
    };
  }

  function elegirTrabajo({ accion, modo, a, lecturaLsz }) {
    if (lecturaLsz) return leerAveriasLsz;
    if (accion === 'identificar') return identificar;
    if (accion === 'leer-averias') return leerAverias;
    if (accion === 'iniciar-csv') return iniciarCsv;
    if (accion === 'guardar-csv') return guardarCsv;
    if (accion === 'datos-vivo' || (modo === 'fisico' && a?.tipo === 'datos en vivo'))
      return leerDatosVivo;
    return escribir;
  }
  return {
    verificarCopiaAgente({ modulo, sha256 } = {}) {
      if (
        typeof modulo !== 'string' ||
        !Object.hasOwn(catalog, modulo) ||
        typeof sha256 !== 'string'
      )
        return false;
      const r = { modo: 'demo', destino: 'banco' },
        m = catalog[modulo],
        s = states.get('demo:' + modulo + ':banco');
      return (
        !!s?.copia &&
        s.copia.sha256 === sha256 &&
        store.verificarCopia({ ...provenance(r, m, s), ref: s.copia })
      );
    },
    estadoCopias({ modo, destino }) {
      return Object.fromEntries(
        Object.keys(catalog).map((id) => {
          const s = states.get([modo, id, destino].join(':')),
            d = s?.diagnostico;
          const integra = !!d && store.verificarCopia({ ...d.procedencia, ref: d.copia });
          return [
            id,
            {
              leido: s?.leido === true,
              copia: integra ? { archivo: d.copia.archivo, sha256: d.copia.sha256 } : null,
              codificacion: integra && s.codificacion,
            },
          ];
        }),
      );
    },
    /* Fichero de la DME reconocida por su hardware, o undefined si aún no se sabe. */
    dmeLeida(destino) {
      return states.get('fisico:motor:' + destino)?.sgbd ?? undefined;
    },
    async refrescarCopiaAgente({ modulo } = {}) {
      return this.action(
        { modo: 'demo', destino: 'banco', modulo, accion: 'identificar' },
        copiaFrescaSimulada,
      );
    },
    async action(request, permiso) {
      const t = prepararTrabajo(request);
      if (busy) refuse('Hay otro trabajo en curso.');
      busy = true;
      try {
        const answer = { modo: t.modo, modulo: t.modulo, accion: t.accion };
        if (
          t.modo === 'fisico' &&
          t.modulo === 'motor' &&
          !t.s.dmeMirada &&
          (t.accion === 'leer-averias' || t.a?.tipo === 'datos en vivo')
        )
          await identificarDme(t.m, t.list.identificar, t.r, t.s);
        return await elegirTrabajo(t)({ ...t, permiso, answer });
      } finally {
        busy = false;
      }
    },
  };
}
module.exports = { makeWorkshop, WorkshopError, orientativa, scrub, payload };
