'use strict';
// Gemelo de consulta: acepta únicamente capturas tipadas en memoria, sin leer archivos ni hardware.
const FORMATO = 'titan-virtual/1';
const MODULOS = Object.freeze(['motor', 'cuadro', 'dsc', 'clima', 'luces', 'confort', 'airbag']);
const VARIANTES = Object.freeze({
  motor: ['MS430DS0', 'MS420DS0', 'MS43', 'MS42'],
  cuadro: ['KOMBI46', 'KOMBI46R', 'AKMB', 'KOMBI'],
  dsc: ['DSC_MK60', 'DSCMK60', 'DSC_E46', 'MK60'],
  clima: ['IHKA46', 'IHKA46_2', 'IHKA46_3', 'IHKA'],
  luces: ['LSZ', 'ALSZ', 'LCM'],
  confort: ['GM5', 'ZKE5', 'ZKE'],
  airbag: ['MRS3', 'MRS4', 'MRSZ3', 'MRS'],
});
const CANALES = Object.freeze({
  rpm: ['rpm', 0, 10000, ['motor', 'cuadro']],
  refrigerante: ['°C', -65, 160, ['motor', 'cuadro']],
  velocidad: ['km/h', 0, 350, ['motor', 'cuadro', 'dsc']],
  voltaje: ['V', 0, 30, MODULOS],
  vanosAdmisionConsigna: ['° cigüeñal', -400, 400, ['motor']],
  vanosAdmisionReal: ['° cigüeñal', -400, 400, ['motor']],
  vanosEscapeConsigna: ['° cigüeñal', -400, 400, ['motor']],
  vanosEscapeReal: ['° cigüeñal', -400, 400, ['motor']],
  mezclaB1: ['%', -100, 100, ['motor']],
  mezclaB2: ['%', -100, 100, ['motor']],
  carga: ['%', 0, 100, ['motor']],
  aire: ['°C', -65, 140, ['motor', 'clima']],
  caudal: ['g/s', 0, 1000, ['motor']],
  lambdaB1: ['lambda', 0, 5, ['motor']],
  lambdaB2: ['lambda', 0, 5, ['motor']],
  mariposa: ['%', 0, 100, ['motor']],
  tiempoInyeccion: ['ms', 0, 200, ['motor']],
  avance: ['° cigüeñal', -120, 120, ['motor']],
  retardoPicado: ['° cigüeñal', 0, 90, ['motor']],
  octanaje: ['RON', 70, 130, ['motor']],
});
const CASOS = Object.freeze({
  vanos: {
    titulo: 'VANOS · desviación frente a la consigna',
    criterio:
      'El caso ficticio debe señalar una diferencia sostenida de admisión con pares de tiempo exactos, sin atribuir una avería concreta.',
    series: {
      rpm: [1900, 2050, 2180, 2250],
      vanosAdmisionConsigna: [35, 36, 37, 37],
      vanosAdmisionReal: [24, 24, 24, 25],
      vanosEscapeConsigna: [18, 18, 19, 19],
      vanosEscapeReal: [18, 18, 18, 19],
      refrigerante: [88, 89, 89, 89],
    },
    tiempos: [0, 1, 2, 3],
    indicador: 'vanos-admision',
  },
  'toma-aire': {
    titulo: 'Mezcla · toma de aire como hipótesis',
    criterio:
      'El caso ficticio debe señalar corrección positiva en ambos bancos al ralentí que baja a régimen superior. No confirma una fuga ni fija su origen.',
    series: {
      rpm: [720, 740, 760, 2200, 2400, 2450],
      velocidad: [0, 0, 0, 0, 0, 0],
      mezclaB1: [17, 18, 17, 4, 4, 3],
      mezclaB2: [16, 16, 15, 4, 3, 4],
    },
    tiempos: [0, 1, 2, 10, 11, 12],
    indicador: 'mezcla-ralenti',
  },
  termostato: {
    titulo: 'Refrigerante · temperatura baja sostenida',
    criterio:
      'El caso ficticio debe señalar temperatura baja pese a muestras en marcha durante varios minutos. No certifica que el termostato sea la causa.',
    series: {
      rpm: [1700, 1750, 1830, 1770, 1740],
      velocidad: [40, 45, 48, 47, 44],
      refrigerante: [65, 68, 72, 73, 74],
    },
    tiempos: [0, 60, 120, 180, 240],
    indicador: 'temperatura',
  },
});
const MAX_MUESTRAS = 1000,
  MAX_TOTAL = 12000;
const plain = (v) =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [null, Object.prototype].includes(Object.getPrototypeOf(v));
const has = (x, k) => Object.hasOwn(x, k);
const error = (code, m) => Object.assign(Error(m), { code });
const noValida = () =>
  error(
    'CAPTURA_NO_VALIDA',
    'La captura no coincide con los campos y valores permitidos de titan-virtual/1.',
  );
const exact = (x, allow) => {
  if (!plain(x) || Object.keys(x).some((k) => !allow.includes(k))) throw noValida();
};
const entero = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const acotado = (v, min, max) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const literal = (v, pattern) => typeof v === 'string' && v.match(pattern)?.[0] === v;
function congelar(x) {
  if (x && typeof x === 'object') {
    for (const v of Object.values(x)) congelar(v);
    Object.freeze(x);
  }
  return x;
}
function moduloValido(m) {
  if (typeof m !== 'string' || !MODULOS.includes(m))
    throw error('MODULO_NO_VALIDO', 'Módulo fuera del catálogo virtual.');
  return m;
}
function variante(v, m) {
  if (typeof v !== 'string' || !VARIANTES[m].includes(v)) throw noValida();
  return v;
}
function fechas(f) {
  if (!literal(f, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/)) throw noValida();
  const d = new Date(f);
  if (!Number.isFinite(+d) || d.toISOString() !== (f.length === 20 ? f.slice(0, -1) + '.000Z' : f))
    throw noValida();
  return d.toISOString();
}
function validarIdent(x, m) {
  exact(x, [
    'variante',
    'numeroBMW',
    'numeroHW',
    'numeroSW',
    'indiceCodificacion',
    'indiceDiagnostico',
  ]);
  const out = { variante: variante(x.variante, m) };
  if (has(x, 'numeroBMW')) {
    const s =
      typeof x.numeroBMW === 'number' && Number.isSafeInteger(x.numeroBMW)
        ? String(x.numeroBMW)
        : x.numeroBMW;
    if (!literal(s, /^\d{7,11}$/)) throw noValida();
    out.numeroBMW = s;
  }
  for (const k of ['numeroHW', 'numeroSW', 'indiceCodificacion', 'indiceDiagnostico'])
    if (has(x, k)) {
      const s = typeof x[k] === 'number' && Number.isSafeInteger(x[k]) ? String(x[k]) : x[k];
      if (!literal(s, /^(?:\d{1,10}|(?:0x)?[0-9A-Fa-f]{1,6})$/) || !/[0-9]/.test(s))
        throw noValida();
      out[k] = s;
    }
  return out;
}
function validarAverias(x) {
  if (!Array.isArray(x) || x.length > 150) throw noValida();
  const codigos = new Set();
  return Array.from(x, (f) => {
    exact(f, ['codigo', 'presente', 'frecuencia']);
    const c =
      typeof f.codigo === 'number' && entero(f.codigo, 0, 999999) ? String(f.codigo) : f.codigo;
    if (
      !literal(c, /^(?:\d{1,6}|[PBCU][0-9A-F]{4}|0x[0-9A-Fa-f]{1,6})$/) ||
      codigos.has(c.toUpperCase())
    )
      throw noValida();
    codigos.add(c.toUpperCase());
    if (
      (has(f, 'presente') && typeof f.presente !== 'boolean') ||
      (has(f, 'frecuencia') && !entero(f.frecuencia, 0, 9999))
    )
      throw noValida();
    const out = { codigo: c };
    if (has(f, 'presente')) out.presente = f.presente;
    if (has(f, 'frecuencia')) out.frecuencia = f.frecuencia;
    return out;
  });
}
function validarCanal(x, id, m) {
  if (!has(CANALES, id) || !CANALES[id][3].includes(m)) throw noValida();
  exact(x, ['unidad', 'muestras']);
  const [unidad, min, max] = CANALES[id];
  if (
    (has(x, 'unidad') && x.unidad !== unidad) ||
    !Array.isArray(x.muestras) ||
    !x.muestras.length ||
    x.muestras.length > MAX_MUESTRAS
  )
    throw noValida();
  let ultimo = -1;
  const muestras = Array.from(x.muestras, (s) => {
    exact(s, ['t', 'valor']);
    if (!acotado(s.t, 0, 86400) || s.t <= ultimo || !acotado(s.valor, min, max)) throw noValida();
    ultimo = s.t;
    return { t: s.t, valor: s.valor };
  });
  return { unidad, muestras };
}
function validarCopia(x, modulos) {
  exact(x, ['modulo', 'sha256', 'fecha', 'variante']);
  if (
    typeof x.modulo !== 'string' ||
    !has(modulos, x.modulo) ||
    !literal(x.sha256, /^[a-f0-9]{64}$/i)
  )
    throw noValida();
  const out = { modulo: x.modulo, sha256: x.sha256.toLowerCase(), integridadVerificada: false };
  if (has(x, 'fecha')) out.fecha = fechas(x.fecha);
  if (has(x, 'variante')) {
    out.variante = variante(x.variante, x.modulo);
  }
  return out;
}
function validar(snapshot) {
  exact(snapshot, ['formato', 'origen', 'modulos', 'copias']);
  if (snapshot.formato !== FORMATO || !['simulado', 'aportado'].includes(snapshot.origen))
    throw noValida();
  exact(snapshot.modulos, MODULOS);
  const modulos = {},
    activos = Object.keys(snapshot.modulos);
  if (!activos.length) throw noValida();
  let total = 0;
  for (const m of activos) {
    const v = snapshot.modulos[m];
    exact(v, ['ident', 'averias', 'canales']);
    if (!Object.keys(v).length) throw noValida();
    const out = {};
    if (has(v, 'ident')) out.ident = validarIdent(v.ident, m);
    if (has(v, 'averias')) out.averias = validarAverias(v.averias);
    if (has(v, 'canales')) {
      exact(v.canales, Object.keys(CANALES));
      out.canales = {};
      if (!Object.keys(v.canales).length) throw noValida();
      for (const [id, value] of Object.entries(v.canales)) {
        out.canales[id] = validarCanal(value, id, m);
        if ((total += out.canales[id].muestras.length) > MAX_TOTAL) throw noValida();
      }
    }
    modulos[m] = out;
  }
  const list = has(snapshot, 'copias') ? snapshot.copias : [];
  if (!Array.isArray(list) || list.length > 120) throw noValida();
  const copias = Array.from(list, (x) => validarCopia(x, modulos));
  return congelar({ formato: FORMATO, origen: snapshot.origen, modulos, copias });
}
const redondear = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
function mediana(xs) {
  const s = [...xs].sort((a, b) => a - b),
    i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}
function agregado(v) {
  const m = v.muestras,
    primera = m[0],
    ultima = m.at(-1),
    valores = m.map((x) => x.valor),
    duracion = ultima.t - primera.t;
  return {
    unidad: v.unidad,
    muestras: m.length,
    desde: primera.t,
    hasta: ultima.t,
    min: Math.min(...valores),
    max: Math.max(...valores),
    mediana: redondear(mediana(valores)),
    cambio: redondear(ultima.valor - primera.valor),
    hz: duracion > 0 ? redondear((m.length - 1) / duracion) : null,
  };
}
function aexacto(canales, ids) {
  if (!ids.every((id) => has(canales, id))) return [];
  const matrices = ids
    .slice(1)
    .map((id) => new Map(canales[id].muestras.map((x) => [x.t, x.valor])));
  return canales[ids[0]].muestras.flatMap((x) =>
    matrices.every((m) => m.has(x.t)) ? [[x.t, x.valor, ...matrices.map((m) => m.get(x.t))]] : [],
  );
}
const gaps = (r, max) => r.some((x, i) => i > 0 && x[0] - r[i - 1][0] > max);
const faltan = (id, canales, texto) => ({ id, estado: 'faltan-datos', canales, texto });
const indicio = (id, canales, pasa, texto, datos) => ({
  id,
  estado: pasa ? 'indicio' : 'sin-indicio',
  canales,
  texto,
  datos,
});
function vanos(c, tipo) {
  const id = 'vanos-' + tipo,
    pref = tipo === 'admision' ? 'vanosAdmision' : 'vanosEscape',
    ids = [pref + 'Consigna', pref + 'Real'];
  const r = aexacto(c, ids);
  if (r.length < 3 || r.at(-1)[0] - r[0][0] < 2 || gaps(r, 5))
    return faltan(
      id,
      ids,
      'Se necesitan tres pares exactos de consigna y posición, con un tramo de al menos dos segundos y sin huecos mayores de cinco segundos.',
    );
  const err = r.map((x) => Math.abs(x[1] - x[2])),
    altos = err.filter((x) => x >= 8).length,
    pasa = altos >= 3 && altos / r.length >= 2 / 3;
  return indicio(
    id,
    ids,
    pasa,
    pasa
      ? 'Se aprecia una desviación sostenida en esta captura. Contrastar mando, posición, presión y sincronización; la causa no está confirmada.'
      : 'La regla orientativa de desviación sostenida no se dispara en estos pares. No descarta averías.',
    {
      pares: r.length,
      paresDesviados: altos,
      medianaDiferencia: redondear(mediana(err)),
      unidad: CANALES[ids[0]][0],
    },
  );
}
function mezcla(c) {
  const id = 'mezcla-ralenti',
    ids = ['rpm', 'velocidad', 'mezclaB1', 'mezclaB2'],
    r = aexacto(c, ids);
  const baja = r.filter((x) => x[1] >= 550 && x[1] <= 1000 && x[2] === 0),
    alta = r.filter((x) => x[1] >= 2000 && x[1] <= 3200 && x[2] === 0);
  if (baja.length < 3 || alta.length < 3 || r.at(-1)[0] - r[0][0] > 120)
    return faltan(
      id,
      ids,
      'Hacen falta tres pares de ambos bancos al ralentí y tres a régimen más alto con velocidad cero, dentro del mismo tramo de dos minutos.',
    );
  const b1 = mediana(baja.map((x) => x[3])),
    b2 = mediana(baja.map((x) => x[4])),
    h1 = mediana(alta.map((x) => x[3])),
    h2 = mediana(alta.map((x) => x[4]));
  const pasa = b1 >= 12 && b2 >= 12 && h1 <= 6 && h2 <= 6 && b1 - h1 >= 6 && b2 - h2 >= 6;
  return indicio(
    id,
    ids,
    pasa,
    pasa
      ? 'Corrección positiva en ambos bancos al ralentí que disminuye a régimen más alto. Revisar tomas de aire y causas alternativas; no confirma una fuga.'
      : 'La comparación de ambos bancos no muestra el patrón orientativo en esta captura.',
    {
      paresRalentí: baja.length,
      paresRegimen: alta.length,
      ralentiB1: redondear(b1),
      ralentiB2: redondear(b2),
      regimenB1: redondear(h1),
      regimenB2: redondear(h2),
      unidad: '%',
    },
  );
}
function temperatura(c) {
  const id = 'temperatura',
    ids = ['rpm', 'velocidad', 'refrigerante'],
    r = aexacto(c, ids).filter((x) => x[1] >= 1100 && x[2] >= 20);
  const segundos = r.length > 1 ? r.at(-1)[0] - r[0][0] : 0;
  if (r.length < 4 || segundos < 180 || gaps(r, 120))
    return faltan(
      id,
      ids,
      'Hacen falta cuatro puntos alineados en marcha que cubran al menos tres minutos, sin huecos mayores de dos minutos.',
    );
  const max = Math.max(...r.map((x) => x[3])),
    pasa = max < 78;
  return indicio(
    id,
    ids,
    pasa,
    pasa
      ? 'Temperatura baja en el tramo disponible. Verificar calentamiento, lectura del sensor y circuito; no confirma un termostato defectuoso.'
      : 'No se activa el criterio orientativo de temperatura baja para este tramo. No sustituye una prueba de calentamiento.',
    { pares: r.length, duracion: redondear(segundos), temperaturaMaxima: max, unidad: '°C' },
  );
}
function fixture(id) {
  const c = CASOS[id],
    canales = Object.fromEntries(
      Object.entries(c.series).map(([k, v]) => [
        k,
        { muestras: v.map((valor, i) => ({ t: c.tiempos[i], valor })) },
      ]),
    );
  return {
    formato: FORMATO,
    origen: 'simulado',
    modulos: { motor: { ident: { variante: 'MS430DS0' }, averias: [], canales } },
    copias: [],
  };
}
function crearVirtual({ clock = Date.now } = {}) {
  if (typeof clock !== 'function') throw new TypeError('Reloj virtual no válido.');
  let state = null,
    fecha = null,
    caso = null;
  function marca() {
    const time = clock();
    if (!Number.isFinite(time)) throw new Error('Reloj virtual no disponible.');
    return new Date(time).toISOString();
  }
  function procedencia() {
    const origen = state?.origen ?? null;
    return {
      origen,
      verificada: false,
      procedencia:
        origen === 'simulado'
          ? 'Simulación ficticia; nunca evidencia de un vehículo.'
          : origen === 'aportado'
            ? 'Captura aportada sin verificación independiente.'
            : 'Sin captura cargada.',
    };
  }
  function cargar(snapshot) {
    const next = validar(snapshot),
      time = marca();
    state = next;
    fecha = time;
    caso = null;
    return resumen();
  }
  function quitar() {
    state = null;
    fecha = null;
    caso = null;
    return resumen();
  }
  function resumen() {
    return congelar({
      formato: FORMATO,
      disponible: state !== null,
      ...procedencia(),
      fechaCarga: fecha,
      caso,
      modulos: state
        ? Object.entries(state.modulos).map(([modulo, v]) => ({
            modulo,
            identificado: has(v, 'ident'),
            averias: v.averias?.length ?? null,
            canales: Object.keys(v.canales ?? {}),
            copias: state.copias.filter((x) => x.modulo === modulo).length,
          }))
        : [],
      copias: state?.copias.length ?? 0,
    });
  }
  function leer(tipo, modulo, { soloResumen = true } = {}) {
    if (
      !['ident', 'averias', 'canales', 'copias'].includes(tipo) ||
      typeof soloResumen !== 'boolean'
    )
      throw error(
        'CONSULTA_NO_VALIDA',
        'La consulta debe indicar un tipo permitido y si se solicita resumen.',
      );
    moduloValido(modulo);
    const m = state?.modulos[modulo];
    let datos = null;
    if (m) {
      if (tipo === 'ident') datos = m.ident ?? null;
      if (tipo === 'averias' && m.averias)
        datos = soloResumen
          ? {
              total: m.averias.length,
              presentes: m.averias.filter((x) => x.presente === true).length,
              noPresentesDeclarados: m.averias.filter((x) => x.presente === false).length,
              sinDatoPresencia: m.averias.filter((x) => x.presente === undefined).length,
            }
          : m.averias;
      if (tipo === 'canales' && m.canales)
        datos = Object.fromEntries(
          Object.entries(m.canales).map(([id, v]) => [
            id,
            soloResumen ? agregado(v) : { ...agregado(v), serie: v.muestras },
          ]),
        );
      if (tipo === 'copias') datos = state.copias.filter((x) => x.modulo === modulo);
    }
    return congelar({
      tipo,
      modulo,
      soloResumen,
      disponible: datos !== null,
      ...procedencia(),
      datos,
    });
  }
  function versiones() {
    return congelar({
      disponible: state !== null,
      ...procedencia(),
      copias: [...(state?.copias ?? [])],
      limite: 'Huellas declaradas de copias; no se han leído bytes ni comprobado su integridad.',
    });
  }
  function salud() {
    const c = state?.modulos.motor?.canales ?? {};
    const indicadores = [vanos(c, 'admision'), vanos(c, 'escape'), mezcla(c), temperatura(c)];
    const octanaje = has(c, 'octanaje') ? { estado: 'aportado', ...agregado(c.octanaje) } : null;
    return congelar({
      disponible: state !== null,
      ...procedencia(),
      indicadores,
      faltantes: indicadores.filter((x) => x.estado === 'faltan-datos').map((x) => x.id),
      octanaje,
      avisoOctanaje: octanaje
        ? 'Valor aportado por la captura; no se ha verificado.'
        : 'Octanaje no aportado; no se estima.',
      nota: 'Reglas orientativas sobre las muestras disponibles. No confirman averías reales ni sustituyen comprobaciones en taller.',
    });
  }
  function casos() {
    return congelar(
      Object.entries(CASOS).map(([id, x]) => ({
        id,
        titulo: x.titulo,
        criterio: x.criterio,
        origen: 'simulado',
      })),
    );
  }
  function ejecutarCaso(id) {
    if (typeof id !== 'string' || !has(CASOS, id))
      throw error('CASO_NO_VALIDO', 'Caso ficticio no disponible.');
    cargar(fixture(id));
    caso = id;
    return congelar({
      id,
      origen: 'simulado',
      verificada: false,
      criterio: CASOS[id].criterio,
      resumen: resumen(),
      salud: salud(),
    });
  }
  return Object.freeze({ cargar, quitar, resumen, leer, versiones, salud, casos, ejecutarCaso });
}
module.exports = { crearVirtual, FORMATO };
