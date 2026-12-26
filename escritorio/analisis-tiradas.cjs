'use strict';
/* Qué dice un registro de conducción: busca las tiradas a fondo, mira si sirven y compara dos mapas.
   Es cálculo puro y repetible sobre lo grabado. No calcula caballos ni par: no los puede medir. */
const { MapaError } = require('./ms4x.cjs');

/* Todos los umbrales están aquí, cada uno con su origen. Los que ponen «prudencia de TITÁN, sin
   fuente» hay que contrastarlos con registros reales antes de fiarse de ellos. */
const LIMITES = Object.freeze({
  // --- Qué es una tirada ---
  pedalPorcentaje: 90, // % de pedal desde el que va a fondo. Criterio del revisor técnico, no es de BMW.
  pedalGrados: 75, // ° de pedal. Criterio del revisor técnico, no es de BMW. Falta medir el tope de cada coche.
  parcialPorcentaje: 70, // % por debajo del cual es medio gas. Criterio del revisor técnico, no es de BMW.
  parcialGrados: 60, // ° de lo mismo. Entre medio gas y fondo no cuenta para nada. Criterio del revisor técnico, no es de BMW.
  mariposaPorcentaje: 80, // % de mariposa, si no hay pedal. Prudencia de TITÁN, sin fuente.
  mariposaGrados: 65, // ° de mariposa, si no hay pedal. Prudencia de TITÁN, sin fuente.
  bajadaRpm: 40, // Caída de vueltas que no corta la tirada. Prudencia de TITÁN, sin fuente.
  parada: 0.8, // s sin subir de vueltas: ahí acaba. Prudencia de TITÁN, sin fuente.
  subidaMinima: 500, // rpm: menos que esto ni se mira. Prudencia de TITÁN, sin fuente.
  // --- Cuándo sirve ---
  tramoMinimo: 2000, // rpm seguidas. Prudencia de TITÁN, sin fuente.
  muestrasMinimas: 15, // por tirada. Prudencia de TITÁN, sin fuente.
  frecuenciaMinima: 3, // muestras por segundo. Prudencia de TITÁN, sin fuente.
  huecoMaximo: 0.7, // s entre dos muestras. Prudencia de TITÁN, sin fuente.
  refrigeranteMinimo: 85, // °C para que valga. Criterio del revisor técnico, no es de BMW.
  refrigeranteMaximo: 100, // °C para que valga. Criterio del revisor técnico, no es de BMW.
  refrigeranteParar: 105, // °C: se para. Criterio del revisor técnico, no es de BMW.
  aceiteMinimo: 80, // °C, solo si está medido. Criterio del revisor técnico, no es de BMW.
  admisionMaxima: 45, // °C de aire de admisión. Prudencia de TITÁN, sin fuente.
  admisionSubir: 40, // °C como mucho en las tiradas con las que se sube avance. Criterio del revisor técnico, no es de BMW.
  admisionCalor: 35, // °C: desde aquí cuenta como prueba con calor. Prudencia de TITÁN, sin fuente.
  patinaje: 0.06, // Variación de rpm por km/h en una tirada. Prudencia de TITÁN, sin fuente.
  cobertura: 0.8, // Parte de las franjas con picado o lambda reales. Prudencia de TITÁN, sin fuente.
  canalLento: 0.5, // Con menos parte de las muestras, el canal va por turnos. Elección de TITÁN.
  // Validez de una lectura leída por turnos, por canal: lo que cambia más deprisa vale menos tiempo.
  admisionValido: 5, // s que vale una lectura de admisión. Criterio del revisor técnico, no es de BMW.
  refrigeranteValido: 10, // s que valen refrigerante y aceite. Criterio del revisor técnico, no es de BMW.
  adaptacionValido: 30, // s que valen las adaptaciones. Criterio del revisor técnico, no es de BMW.
  franja: 500, // rpm de cada franja del resumen. Elección de TITÁN.
  // --- Picado ---
  picadoGrados: 1.5, // ° de retraso por cilindro con los que se retira avance. Criterio del revisor técnico, no es de BMW.
  picadoSubir: 0.75, // ° de retraso con los que ya no se sube avance ahí. Criterio del revisor técnico, no es de BMW.
  picadoFuerte: 3, // ° con los que se vuelve atrás sin más. Criterio del revisor técnico, no es de BMW.
  picadoMuestras: 2, // mismo cilindro y franja, para darlo por real. Criterio del revisor técnico.
  picadoMargen: 0.75, // ° más que la referencia: puede haber picado leve de serie. Criterio del revisor técnico, no es de BMW.
  // --- Mezcla ---
  lambdaObjetivo: 0.86, // a fondo. Criterio del revisor técnico, no es de BMW.
  lambdaMaxima: 0.9, // a fondo; si pasa, se para. Criterio del revisor técnico, no es de BMW.
  lambdaMinima: 0.8, // a fondo; por debajo sobra gasolina. Criterio del revisor técnico, no es de BMW.
  mezclaFactor: 0.97, // Factor más bajo por vuelta a fondo: quitar un 3 %. Criterio del revisor técnico, no es de BMW.
  correccionObjetivo: 5, // % de corrección a medio gas. MS4X.
  correccionParar: 10, // % seguido: hay avería, no mapa. Criterio del revisor técnico.
  bancadas: 5, // Puntos entre bancadas: hay avería, no mapa. Criterio del revisor técnico, no es de BMW.
  adaptacionCero: 3, // % de adaptación que ya es «cerca de cero». Prudencia de TITÁN, sin fuente.
  inyeccionPaso: 0.04, // Máximo por vuelta (3-5 %). Criterio del revisor técnico.
  inyeccionMaxima: 0.08, // Máximo en total sobre el original, arriba o abajo. Criterio del revisor técnico, no es de BMW.
  inyectorMaximo: 85, // % de ciclo de inyector. Criterio del revisor técnico, no es de BMW.
  inyectorImposible: 110, // %: por encima la unidad no es la que parece. Criterio del revisor técnico, no es de BMW.
  celdaMuestras: 10, // para dar una celda por estable. Prudencia de TITÁN, sin fuente.
  celdaDispersion: 2, // % de desviación en la celda. Prudencia de TITÁN, sin fuente.
  celdaCarga: 50, // mg por carrera de cada celda. Elección de TITÁN.
  rpmEstables: 200, // rpm/s como mucho a medio gas. Prudencia de TITÁN, sin fuente.
  mejoraMezcla: 2, // Puntos de corrección que hay que ganar. Prudencia de TITÁN, sin fuente.
  // --- Comparar ---
  tiradasReferencia: 4, // buenas con el mapa de partida (4 o 5). Criterio del revisor técnico.
  tiradasMinimas: 3, // buenas con cada mapa nuevo. Prudencia de TITÁN: con menos no hay ruido.
  franjasComunes: 4, // seguidas, en todas las tiradas. Prudencia de TITÁN, sin fuente.
  diferenciaMinima: 0.03, // Menos de un 3 % no es un cambio. Prudencia de TITÁN, sin fuente.
  factorRuido: 2.78, // t de Student al 95 % con 3 + 3 tiradas (4 grados de libertad).
  ruidoMaximo: 0.05, // Con más ruido no se compara. Criterio del revisor técnico, no es de BMW.
  temperaturaVentana: 5, // °C entre las tiradas que se comparan. Criterio del revisor técnico, no es de BMW.
  aireGrado: 0.0034, // Parte de aire que se pierde por °C: gas ideal cerca de 20 °C (1/293).
  desarrollo: 0.04, // Diferencia de rpm por km/h en la misma marcha. Prudencia de TITÁN, sin fuente.
  // --- Tamaño del siguiente paso de encendido ---
  subirAvance: 0.75, // ° por vuelta (0,75-1). Criterio del revisor técnico.
  avanceTolerancia: 1, // ° entre el avance medido y el de la tabla para darlo por verde. Criterio propio de TITÁN, sin fuente.
  subirMaximo: 1.5, // ° en total sobre el mapa original. El tope que ya usa TITÁN.
  margenOptimo: 0.75, // ° por debajo del óptimo de BMW. El margen que ya usa TITÁN.
  retirarAvance: 2.5, // ° donde pica (2-3). HP Academy, según el revisor técnico.
  retirarMaximo: 4, // ° bajo el original; si aún pica, no es el mapa. Criterio del revisor técnico, no es de BMW.
  gasolinaMinima: 98, // octanos para subir avance: el mapa que se toca es el de 98.
  // --- Tamaño de lo guardado ---
  muestrasMaximas: 14400, // por registro. Elección de TITÁN.
  canalesMaximos: 64, // por muestra. Elección de TITÁN.
});

/* Nombre propio de cada canal y con qué claves llega. Las STAT_ salen de MS420DS0.PRG y
   MS430DS0.PRG; las cortas son para registros de otros programas ya convertidos. */
const mwb = (n) => 'STAT_' + n + '_MWB_WERT';
const wert = (...n) => n.flatMap((x) => ['STAT_' + x + '_WERT', 'STATUS_' + x + '_WERT']);
const CILINDROS = [1, 2, 3, 4, 5, 6];
const CANALES = Object.freeze({
  rpm: ['Vueltas', [...wert('MOTORDREHZAHL'), mwb('MOTORDREHZAHL')]],
  velocidad: ['Velocidad', [...wert('GESCHWINDIGKEIT'), mwb('GESCHWINDIGKEIT')]],
  pedal: ['Pedal', [...wert('PWG_WINKEL'), mwb('PWG_WINKEL')]],
  mariposa: ['Mariposa', [...wert('DKP_WINKEL'), mwb('DKP_WINKEL')]],
  caudal: ['Caudal de aire', [...wert('LMM_MASSE'), mwb('LMM_MASSE')]],
  carga: ['Carga', [...wert('LAST'), mwb('LAST')]],
  avance: ['Avance', [...wert('ZUENDWINKEL'), mwb('ZUENDWINKEL')]],
  inyeccion: ['Tiempo de inyección', [...wert('EINSPRITZZEIT'), mwb('EINSPRITZZEIT')]],
  refrigerante: [
    'Temperatura del motor',
    [...wert('MOTORTEMPERATUR', 'MOTORTEMPERATUR_MWB'), mwb('MOTORTEMP')],
  ],
  aceite: [
    'Temperatura del aceite',
    [...wert('OEL_TEMPERATUR', 'OEL_TEMPERATUR_MWB'), mwb('OEL_TEMP')],
  ],
  admision: [
    'Temperatura de admisión',
    [...wert('AN_LUFTTEMPERATUR', 'AN_LUFTTEMPERATUR_MWB'), mwb('AN_LUFTTEMP')],
  ],
  correccion1: [
    'Corrección lambda, bancada 1',
    [...wert('LAMBDA_INTEGRATOR_1'), mwb('LAMBDA_INTEGRATOR_1')],
  ],
  correccion2: [
    'Corrección lambda, bancada 2',
    [...wert('LAMBDA_INTEGRATOR_2'), mwb('LAMBDA_INTEGRATOR_2')],
  ],
  adaptacion1: ['Adaptación de mezcla, bancada 1', wert('LAMBDA_MUL_1', 'MUL')],
  adaptacion2: ['Adaptación de mezcla, bancada 2', wert('LAMBDA_MUL_2', 'MUL_2')],
  lambda: ['Lambda de banda ancha', []],
  ...Object.fromEntries(
    CILINDROS.map((n) => ['picado_' + n, ['Retraso por picado, cilindro ' + n, []]]),
  ),
});
const POR_CLAVE = new Map(
  Object.entries(CANALES).flatMap(([id, [, claves]]) =>
    [id, ...claves].map((c, orden) => [c, { id, orden }]),
  ),
);
/* Lo que TITÁN lee con «datos-vivo» en las dos centralitas, lo que su fichero de BMW puede dar y lo
   que no da ninguno. */
const CANALES_DME = Object.freeze({
  graba: ['rpm', 'refrigerante', 'velocidad', 'caudal', 'mariposa'],
  disponibles: [
    'pedal',
    'carga',
    'avance',
    'inyeccion',
    'aceite',
    'admision',
    'correccion1',
    'correccion2',
    'adaptacion1',
    'adaptacion2',
  ],
  faltan: ['lambda', ...CILINDROS.map((n) => 'picado_' + n)],
  notas: [
    'El fichero de BMW da la tensión de los sensores de picado, no los grados que retrasa cada cilindro.',
    'Las sondas de serie solo distinguen rica o pobre: a fondo hace falta una de banda ancha.',
    'La MS43 puede dar casi todo en una petición (STATUS_MESSWERTEBLOCK). La MS42 va canal a canal.',
  ],
});

const PRIVADO = /VIN|FAHRGESTELL|FG_?NR|FGSTNR|ISN|ZCS|EEPROM|SERIEN|SCHLUESSEL/i;
const redondear = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const media = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
const mediana = (l) => {
  const o = [...l].sort((a, b) => a - b);
  return o.length ? (o[(o.length - 1) >> 1] + o[o.length >> 1]) / 2 : NaN;
};
const desviacion = (l) => {
  const m = media(l);
  return l.length > 1 ? Math.sqrt(l.reduce((s, x) => s + (x - m) ** 2, 0) / (l.length - 1)) : 0;
};
const numero = (v, d = 1) => String(redondear(v, d)).replace('.', ',');

/* ---------- Leer las muestras ---------- */
const VALIDO = {
  rpm: (v) => v >= 0 && v < 9000,
  refrigerante: (v) => v > -50 && v < 160,
  admision: (v) => v > -50 && v < 160,
  aceite: (v) => v > -50 && v < 200,
  lambda: (v) => v > 0.4 && v < 2,
};
/* La unidad puede faltar o venir en alemán. Solo se descarta lo que seguro no es ese dato. */
function convertir(id, valor, unidad) {
  const u = String(unidad ?? '').trim();
  if (/^(refrigerante|admision|aceite)$/.test(id) && /^m?V$|F$/i.test(u)) return null;
  if (id === 'carga' && u && !/^mg/i.test(u)) return null;
  if (id === 'caudal' && /^g\/s$/i.test(u)) return valor * 3.6;
  if (id === 'lambda' && (/afr/i.test(u) || valor > 5)) return valor / 14.7;
  return valor;
}
/* Cuántas vueltas del motor cubre cada tiempo de inyección. BMW lo da por vuelta. Otros programas
   no lo dicen: sin una unidad explícita no se calcula. */
function vueltasDe(clave, unidad = '') {
  if (/^STAT(?:US)?_/.test(clave ?? '')) return /^ms/i.test(unidad) ? 1 : null;
  if (/^ms ?\/ ?(?:rev|vuelta)$/i.test(unidad)) return 1;
  return /^ms ?\/ ?(?:ciclo|cycle)$/i.test(unidad) ? 2 : null;
}
function leerMuestras(muestras) {
  if (!Array.isArray(muestras) || !muestras.length)
    throw new MapaError('El registro no tiene muestras.');
  if (muestras.length > LIMITES.muestrasMaximas)
    throw new MapaError('El registro es demasiado largo. Graba solo las tiradas.');
  const elegida = {},
    unidades = {},
    otros = new Set();
  let simulado = false;
  for (const m of muestras) {
    if (
      typeof m?.fecha !== 'string' ||
      !Number.isFinite(Date.parse(m.fecha)) ||
      !Array.isArray(m.lectura) ||
      m.lectura.length > LIMITES.canalesMaximos
    )
      throw new MapaError('Hay una muestra sin fecha o sin lectura.');
    for (const c of m.lectura) {
      if (typeof c?.clave !== 'string' || !/^[\w.-]{1,64}$/.test(c.clave))
        throw new MapaError('Hay un canal con un nombre no válido.');
      if (/^SIM_/i.test(c.clave)) simulado = true;
      const k = POR_CLAVE.get(c.clave);
      if (!k) {
        if (!PRIVADO.test(c.clave) && otros.size < LIMITES.canalesMaximos) otros.add(c.clave);
        continue;
      }
      if (!Number.isFinite(c.valor) || convertir(k.id, c.valor, c.unidad) === null) continue;
      if (elegida[k.id] === undefined || k.orden < POR_CLAVE.get(elegida[k.id]).orden) {
        elegida[k.id] = c.clave;
        unidades[k.id] = String(c.unidad ?? '')
          .replace(/[^\p{L}\p{N}°%/ .-]/gu, '')
          .slice(0, 20);
      }
    }
  }
  const filas = muestras
    .map((m) => {
      const v = {};
      for (const c of m.lectura) {
        const id = POR_CLAVE.get(c.clave)?.id;
        if (!id || elegida[id] !== c.clave || !Number.isFinite(c.valor)) continue;
        const x = convertir(id, c.valor, c.unidad);
        if (x !== null && (VALIDO[id]?.(x) ?? true)) v[id] = x;
      }
      return { t: Date.parse(m.fecha), v };
    })
    .sort((a, b) => a.t - b.t)
    .filter((f, i, l) => !i || f.t > l[i - 1].t);
  const vueltas = vueltasDe(elegida.inyeccion, unidades.inyeccion);
  return { filas, unidades, otros: [...otros], simulado, vueltas };
}
/* mg de aire por cilindro y carrera, con el caudal: seis cilindros llenan tres veces por vuelta. */
const cargaDe = ({ carga, caudal, rpm }) =>
  carga ?? (caudal > 0 && rpm > 300 ? (caudal * 1e6) / (rpm * 180) : null);
const cargas = (filas) => filas.map((f) => cargaDe(f.v)).filter((x) => x !== null);

/* ---------- Buscar tiradas ---------- */
function mandoDe(unidades) {
  const mira = ['pedal', 'mariposa'].find((c) => unidades[c] !== undefined);
  if (!mira) return { mira: null };
  const u = /%/.test(unidades[mira]) ? 'Porcentaje' : 'Grados';
  return { mira, tope: LIMITES[mira + u], medio: LIMITES['parcial' + u] };
}
function buscarTiradas(filas, { mira, tope }) {
  const tramos = [];
  let actual = [],
    cima = 0;
  const cerrar = () => {
    const t = actual.slice(0, cima + 1);
    if (t.length > 2 && t.at(-1).v.rpm - t[0].v.rpm >= LIMITES.subidaMinima) tramos.push(t);
    actual = [];
  };
  for (const f of mira ? filas : []) {
    const { rpm } = f.v;
    // Un canal que falta en una muestra no corta la tirada; soltar el pedal, sí.
    if (rpm === undefined) continue;
    const pisado = f.v[mira] === undefined ? actual.length > 0 : f.v[mira] >= tope;
    if (actual.length) {
      const alto = actual[cima];
      if (
        !pisado ||
        rpm < alto.v.rpm - LIMITES.bajadaRpm ||
        (rpm <= alto.v.rpm && f.t - alto.t > LIMITES.parada * 1000)
      )
        cerrar();
    }
    if (!pisado) continue;
    actual.push(f);
    if (actual.length === 1 || rpm > actual[cima].v.rpm) cima = actual.length - 1;
  }
  cerrar();
  return tramos;
}
function cruce(tramo, rpm) {
  if (tramo[0].v.rpm === rpm) return tramo[0].t;
  for (let i = 1; i < tramo.length; i++) {
    const a = tramo[i - 1],
      b = tramo[i];
    if (a.v.rpm < rpm && b.v.rpm >= rpm)
      return a.t + ((rpm - a.v.rpm) / (b.v.rpm - a.v.rpm)) * (b.t - a.t);
  }
  return null;
}
const de = (filas, canal) => filas.map((f) => f.v[canal]).filter((v) => v !== undefined);
/* Cuánto tiempo vale una lectura leída por turnos, según lo deprisa que cambie ese canal. */
const validez = (canal) =>
  canal === 'admision'
    ? LIMITES.admisionValido
    : /^(?:refrigerante|aceite)$/.test(canal)
      ? LIMITES.refrigeranteValido
      : LIMITES.adaptacionValido;
/* Lo que cambia despacio se puede leer por turnos: si no cayó dentro de la tirada, valen todas las
   lecturas reales dentro de su ventana de validez. Así el máximo usa la más alta y el mínimo la más
   baja. Nunca se interpola. */
function lento(filas, tramo, canal) {
  const suyas = de(tramo, canal);
  if (suyas.length) return suyas;
  const lejos = (f) => Math.max(tramo[0].t - f.t, f.t - tramo.at(-1).t);
  return filas
    .filter((f) => f.v[canal] !== undefined && lejos(f) <= validez(canal) * 1000)
    .map((f) => f.v[canal]);
}
/* Lo mismo para cada fila de un registro, con la validez de ese canal. */
function sostener(filas, canal) {
  const r = Array(filas.length).fill(null);
  const ventana = validez(canal) * 1000;
  const pasar = (orden) => {
    let u = null;
    for (const i of orden) {
      const f = filas[i];
      if (f.v[canal] !== undefined) u = f;
      if (r[i] === null && u && Math.abs(f.t - u.t) <= ventana) r[i] = u.v[canal];
    }
  };
  const orden = filas.map((_, i) => i);
  pasar(orden);
  pasar(orden.reverse());
  return r;
}

function motivosDe(tramo, segundos, filas) {
  const n = tramo.length,
    subida = tramo.at(-1).v.rpm - tramo[0].v.rpm,
    hz = (n - 1) / segundos,
    hueco = Math.max(...tramo.slice(1).map((f, i) => f.t - tramo[i].t)) / 1000,
    refri = lento(filas, tramo, 'refrigerante'),
    aceite = lento(filas, tramo, 'aceite'),
    aire = media(lento(filas, tramo, 'admision')),
    motivos = [];
  const no = (codigo, texto) => motivos.push({ codigo, texto });
  if (subida < LIMITES.tramoMinimo)
    no(
      'tramo-corto',
      'Solo cubre ' + Math.round(subida) + ' rpm. Hacen falta ' + LIMITES.tramoMinimo + '.',
    );
  if (hz < LIMITES.frecuenciaMinima || n < LIMITES.muestrasMinimas)
    no(
      'lento',
      `Son ${n} muestras, ${numero(hz)} por segundo. Hacen falta ${LIMITES.muestrasMinimas} y ${LIMITES.frecuenciaMinima} por segundo.`,
    );
  if (hueco > LIMITES.huecoMaximo) no('hueco', 'Hay ' + numero(hueco) + ' s sin datos.');
  if (!refri.length) no('sin-temperatura', 'No se grabó la temperatura del motor.');
  else if (Math.min(...refri) < LIMITES.refrigeranteMinimo)
    no('frio', 'Motor frío: ' + numero(Math.min(...refri), 0) + ' °C.');
  else if (Math.max(...refri) > LIMITES.refrigeranteMaximo)
    no('caliente', 'Motor demasiado caliente: ' + numero(Math.max(...refri), 0) + ' °C.');
  if (aceite.length && Math.min(...aceite) < LIMITES.aceiteMinimo)
    no('aceite-frio', 'Aceite frío: ' + numero(Math.min(...aceite), 0) + ' °C.');
  if (aire > LIMITES.admisionMaxima)
    no('admision-caliente', 'Aire de admisión caliente: ' + numero(aire, 0) + ' °C.');
  const rel = tramo
    .filter((f) => f.v.velocidad > 15)
    .map((f) => f.v.rpm / f.v.velocidad)
    .sort((a, b) => a - b);
  const relacion = rel.length > 2 ? mediana(rel) : null;
  const punto = (x) => rel[Math.round(x * (rel.length - 1))];
  if (relacion && (punto(0.9) - punto(0.1)) / relacion > LIMITES.patinaje)
    no('patina', 'Las vueltas y la velocidad no van juntas: patina o hay un cambio de marcha.');
  return { motivos, relacion, hz };
}
function resumirTirada(tramo, { filas, mira, bandaAncha, vueltas }) {
  const segundos = (tramo.at(-1).t - tramo[0].t) / 1000,
    desde = tramo[0].v.rpm,
    hasta = tramo.at(-1).v.rpm,
    { motivos, relacion, hz } = motivosDe(tramo, segundos, filas),
    paso = LIMITES.franja,
    franjas = [];
  /* Con un canal rápido, una muestra suelta en la franja no dice nada. Con uno por turnos, es la
     que hay y vale por real. */
  const minimo = (c) => (de(tramo, c).length < tramo.length * LIMITES.canalLento ? 1 : 2);
  const minimos = { lambda: minimo('lambda'), inyeccion: minimo('inyeccion') };
  for (let r = Math.floor(desde / paso) * paso; r <= hasta; r += paso) {
    const f = tramo.filter((x) => x.v.rpm >= r && x.v.rpm < r + paso);
    const a = cruce(tramo, r),
      z = cruce(tramo, r + paso),
      seg = a !== null && z !== null ? (z - a) / 1000 : NaN;
    if (!f.length && !(seg > 0)) continue;
    const m = (c, d = 1) => redondear(media(de(f, c)), d);
    const picado = CILINDROS.map((c) => de(f, 'picado_' + c)).map((l) =>
      l.length ? redondear(Math.max(...l.map(Math.abs)), 1) : null,
    );
    // Un ciclo son dos vueltas: ms por vuelta × rpm / 600, o ms por ciclo × rpm / 1200.
    const ti = vueltas ? f.filter((x) => x.v.inyeccion >= 0) : [];
    const ciclo =
      ti.length >= minimos.inyeccion
        ? media(ti.map((x) => (x.v.inyeccion * x.v.rpm) / (600 * vueltas)))
        : NaN;
    const muestrasLambda = bandaAncha ? de(f, 'lambda').length : 0;
    franjas.push({
      desde: r,
      hasta: r + paso,
      muestras: f.length,
      segundos: redondear(seg, 4),
      rpmPorSegundo: redondear(paso / seg, 0),
      carga: redondear(media(cargas(f)), 0),
      avance: m('avance'),
      picado: picado.some((x) => x !== null) ? picado : null,
      admision: m('admision', 0),
      refrigerante: m('refrigerante', 0),
      lambda: muestrasLambda >= minimos.lambda ? m('lambda', 3) : null,
      muestrasLambda,
      cicloInyector: redondear(ciclo, 0),
    });
  }
  return {
    inicio: new Date(tramo[0].t).toISOString(),
    segundos: redondear(segundos),
    rpmDesde: Math.round(desde),
    rpmHasta: Math.round(hasta),
    muestras: tramo.length,
    porSegundo: redondear(hz, 1),
    segun: mira,
    valida: !motivos.length,
    motivos,
    relacion: redondear(relacion ?? NaN, 1),
    refrigerante: redondear(media(lento(filas, tramo, 'refrigerante')), 1),
    aceite: redondear(media(lento(filas, tramo, 'aceite')), 1),
    admision: redondear(media(lento(filas, tramo, 'admision')), 1),
    franjas,
  };
}
/* Un dato está medido si hay muestras reales suyas en cada tirada buena y, entre todas, en casi
   todas las franjas. Así también sirve un canal que se lee por turnos. */
const conPicado = (f) => f.picado?.every((x) => x !== null) ?? false;
function medidoEn(tiradas, tiene) {
  const buenas = tiradas.filter((t) => t.valida).map((t) => t.franjas.filter((f) => f.muestras));
  if (!buenas.length || !buenas.every((l) => l.some(tiene))) return false;
  const todas = new Set(buenas.flat().map((f) => f.desde)),
    con = new Set(
      buenas
        .flat()
        .filter(tiene)
        .map((f) => f.desde),
    );
  return con.size / todas.size >= LIMITES.cobertura;
}

/* ---------- Picado y mezcla ---------- */
/* El picado se busca en todo el registro, también fuera de las tiradas buenas: es un aviso. */
function zonasPicado(filas, minimo) {
  const zonas = new Map();
  for (const f of filas) {
    if (f.v.rpm === undefined) continue;
    const golpes = CILINDROS.map((c) => [c, Math.abs(f.v['picado_' + c] ?? 0)]).filter(
      ([, g]) => g >= minimo,
    );
    if (!golpes.length) continue;
    const desde = Math.floor(f.v.rpm / LIMITES.franja) * LIMITES.franja;
    const z = zonas.get(desde) ?? { maximo: 0, cil: {}, rpm: [], carga: [] };
    z.rpm.push(f.v.rpm);
    z.carga.push(...cargas([f]));
    for (const [c, g] of golpes) {
      z.cil[c] = (z.cil[c] ?? 0) + 1;
      z.maximo = Math.max(z.maximo, g);
    }
    zonas.set(desde, z);
  }
  const extremos = (l) => (l.length ? [Math.min(...l), Math.max(...l)].map(Math.round) : null);
  return [...zonas]
    .sort((a, b) => a[0] - b[0])
    .map(([desde, z]) => ({
      desde,
      hasta: desde + LIMITES.franja,
      rpm: extremos(z.rpm),
      carga: extremos(z.carga),
      cilindros: Object.keys(z.cil).map(Number),
      grados: redondear(z.maximo, 1),
      muestras: z.rpm.length,
      real:
        Object.values(z.cil).some((n) => n >= LIMITES.picadoMuestras) ||
        z.maximo >= LIMITES.picadoFuerte,
    }));
}
/* «zonas» manda retirar; «leves» solo impide subir avance ahí. */
function mirarPicado(filas, tiradas) {
  const zonas = zonasPicado(filas, LIMITES.picadoGrados);
  return {
    medido: medidoEn(tiradas, conPicado),
    real: zonas.some((z) => z.real),
    fuerte: zonas.some((z) => z.grados >= LIMITES.picadoFuerte),
    zonas,
    leves: zonasPicado(filas, LIMITES.picadoSubir),
  };
}
/* Lo que la centralita corrige a medio gas, por celdas de vueltas y carga. A fondo no corrige. */
function mirarParcial(filas, unidades, { mira, medio }) {
  // Sin la unidad no se sabe cuánto es mucho: solo se juzga lo que viene en %.
  const usa = (c) => /%/.test(unidades[c] ?? '');
  const centro = (c) => (mediana(de(filas, c)) > 50 ? 100 : 0);
  /* La corrección tiene que estar leída en esa misma muestra. La adaptación cambia despacio: vale
     la última lectura real. */
  const adaptadas = [1, 2].map((b) => {
    const c = 'adaptacion' + b;
    if (!usa(c)) return null;
    const k = centro(c);
    return sostener(filas, c).map((v) => (v === null ? null : v - k));
  });
  const bancadas = [1, 2].map((b, j) => {
    const c = 'correccion' + b,
      a = adaptadas[j],
      k = centro(c);
    if (!usa(c))
      return (i) => (filas[i].v['adaptacion' + b] === undefined ? null : (a?.[i] ?? null));
    return (i) => {
      const v = filas[i].v[c];
      if (v === undefined || (a && a[i] === null)) return null;
      return 100 * ((1 + (v - k) / 100) * (1 + (a?.[i] ?? 0) / 100) - 1);
    };
  });
  const motor = sostener(filas, 'refrigerante');
  const celdas = new Map(),
    todas = [[], []];
  filas.forEach((f, i) => {
    const antes = filas[i - 1],
      { rpm } = f.v,
      carga = cargaDe(f.v);
    if (!antes || !mira || !(f.v[mira] < medio) || carga === null || antes.v.rpm === undefined)
      return;
    const s = (f.t - antes.t) / 1000;
    if (motor[i] === null || s > 5) return;
    if (motor[i] < LIMITES.refrigeranteMinimo || motor[i] > LIMITES.refrigeranteMaximo) return;
    if (Math.abs(rpm - antes.v.rpm) / s > LIMITES.rpmEstables) return;
    const valores = bancadas.map((b) => b(i));
    if (valores.every((x) => x === null)) return;
    const k = [
      Math.floor(rpm / LIMITES.franja) * LIMITES.franja,
      Math.floor(carga / LIMITES.celdaCarga) * LIMITES.celdaCarga,
    ].join(';');
    const c = celdas.get(k) ?? { rpm: [], carga: [], b: [[], []] };
    c.rpm.push(rpm);
    c.carga.push(carga);
    valores.forEach((x, j) => {
      if (x === null) return;
      c.b[j].push(x);
      todas[j].push(x);
    });
    celdas.set(k, c);
  });
  const estable = (l) =>
    l.length >= LIMITES.celdaMuestras && desviacion(l) <= LIMITES.celdaDispersion;
  return {
    adaptacion: adaptadas.map((l) => redondear(l?.findLast((v) => v !== null) ?? NaN, 1)),
    media: todas.map((l) => (l.length >= LIMITES.celdaMuestras ? redondear(media(l), 1) : null)),
    celdas: [...celdas.values()]
      .filter((c) => c.b.some(estable))
      .slice(0, 200)
      .map((c) => ({
        rpm: Math.round(media(c.rpm)),
        carga: Math.round(media(c.carga)),
        muestras: c.rpm.length,
        correccion: c.b.map((l) => (estable(l) ? redondear(media(l), 1) : null)),
      })),
  };
}
function mirarMezcla(filas, unidades, mando, tiradas, bandaAncha) {
  const zonas = (cumple) =>
    tiradas.flatMap((t) =>
      t.franjas.filter(cumple).map(({ desde, hasta, lambda, cicloInyector }) => ({
        desde,
        hasta,
        lambda,
        cicloInyector,
      })),
    );
  const pobres = zonas((f) => f.lambda > LIMITES.lambdaMaxima),
    { adaptacion, ...parcial } = mirarParcial(filas, unidades, mando),
    dudoso = tiradas.some((t) =>
      t.franjas.some((f) => f.cicloInyector > LIMITES.inyectorImposible),
    ),
    juicios = [parcial.media, ...parcial.celdas.map((c) => c.correccion)],
    motivos = [];
  if (juicios.flat().some((v) => Math.abs(v ?? 0) > LIMITES.correccionParar))
    motivos.push(
      'A medio gas la centralita corrige más de un ' + LIMITES.correccionParar + ' % seguido.',
    );
  if (juicios.some(([a, b]) => a !== null && b !== null && Math.abs(a - b) > LIMITES.bancadas))
    motivos.push('Las dos bancadas se corrigen distinto: más de ' + LIMITES.bancadas + ' puntos.');
  return {
    // H1: la mezcla a fondo está medida donde la franja tiene una lambda válida calculada,
    // no por muestras sueltas. Una franja solo es «buena» con lambda ≤ máxima; si pasa, es pobre.
    medida: bandaAncha && medidoEn(tiradas, (f) => f.lambda !== null),
    pobre: pobres.length > 0,
    pobres,
    // H7: un ciclo imposible (>100 %) no apaga la alarma: la deja encendida y marca la unidad dudosa.
    inyectorLleno: zonas((f) => f.cicloInyector > LIMITES.inyectorMaximo),
    inyectorDudoso: dudoso,
    adaptacion,
    parcial,
    averia: motivos.length > 0,
    motivosAveria: motivos,
  };
}

/* ---------- Analizar un registro ---------- */
function analizarLeidas({ filas: leidas, unidades, otros, simulado, vueltas }, bandaAncha) {
  const cuantas = (c) => de(leidas, c).length;
  // Si la carga va por turnos y el caudal no, se usa siempre la del caudal: nunca una mezcla.
  const filas =
    cuantas('carga') < cuantas('caudal') * LIMITES.canalLento
      ? leidas.map((f) => ({ t: f.t, v: { ...f.v, carga: undefined } }))
      : leidas;
  const mando = mandoDe(unidades),
    { mira } = mando,
    tiradas = buscarTiradas(filas, mando).map((t) =>
      resumirTirada(t, { filas, mira, bandaAncha, vueltas }),
    ),
    picado = mirarPicado(filas, tiradas),
    mezcla = mirarMezcla(filas, unidades, mando, tiradas, bandaAncha),
    maxima = de(filas, 'refrigerante').reduce((a, b) => Math.max(a, b), -Infinity),
    validas = tiradas.filter((t) => t.valida).length;
  const presentes = Object.keys(CANALES).filter((c) => unidades[c] !== undefined),
    faltan = Object.keys(CANALES).filter((c) => unidades[c] === undefined),
    avisos = [];
  const falta = (c) => faltan.includes(c);
  if (falta('rpm')) avisos.push('Sin vueltas no se puede buscar ninguna tirada.');
  else if (!mira) avisos.push('Sin pedal ni mariposa no se sabe cuándo ibas a fondo.');
  else if (!tiradas.length) avisos.push('No hay ninguna tirada: pedal a fondo y vueltas subiendo.');
  if (mira === 'mariposa')
    avisos.push(
      'No hay pedal grabado: se mira la mariposa. Sirve para ver, no para pedir cambios.',
    );
  if (maxima > LIMITES.refrigeranteParar)
    avisos.push('El motor llegó a ' + numero(maxima, 0) + ' °C. Para y busca por qué.');
  if (falta('carga') && !falta('caudal'))
    avisos.push('La carga está calculada con el caudal de aire y las vueltas.');
  if (CILINDROS.some((c) => falta('picado_' + c)))
    avisos.push('No está el retraso por picado de los seis cilindros: no se sabe si pica.');
  else if (validas && !picado.medido)
    avisos.push(
      'Hay pocas muestras del retraso por picado: no se sabe si pica en todas las vueltas.',
    );
  if (falta('avance')) avisos.push('No está el avance real.');
  if (falta('admision')) avisos.push('No está la temperatura de admisión.');
  if (falta('velocidad')) avisos.push('Sin velocidad no se comprueba la marcha ni si patina.');
  if (falta('lambda')) avisos.push('No hay lambda de banda ancha: no se sabe la mezcla a fondo.');
  else if (!bandaAncha)
    avisos.push('Hay un canal lambda, pero la ficha dice que no llevas banda ancha: no se usa.');
  else if (validas && !mezcla.medida)
    avisos.push('Hay pocas muestras de lambda: no se da por medida la mezcla a fondo.');
  if (!falta('inyeccion') && !vueltas)
    avisos.push(
      'No se sabe si la inyección va por vuelta o por ciclo: no se calcula cuánto trabajan los inyectores.',
    );
  if (mezcla.inyectorDudoso)
    avisos.push(
      'Unidad dudosa: el tiempo de inyección pasa del ' +
        LIMITES.inyectorImposible +
        ' % de ciclo.',
    );
  return {
    simulado,
    muestras: filas.length,
    canales: { presentes, faltan, otros },
    tiradas,
    validas,
    mando: mira,
    demasiadoCaliente: maxima > LIMITES.refrigeranteParar,
    picado,
    mezcla,
    avisos,
  };
}
const analizarTirada = (muestras, { bandaAncha = false } = {}) =>
  analizarLeidas(leerMuestras(muestras), bandaAncha === true);

/* ---------- Comparar dos mapas ---------- */
/* Zonas donde pica de verdad y más que en la referencia. De serie puede haber un picado leve:
   se compara con él, no se exige cero. Sin referencia medida, cuenta todo lo real. */
function picadoNuevo(pruebas, referencia = []) {
  const ref = referencia.filter((p) => p.analisis.picado.medido);
  const antes = (z) =>
    Math.max(
      0,
      ...ref
        .flatMap((p) => p.analisis.picado.zonas)
        .filter((r) => Math.abs(r.desde - z.desde) <= LIMITES.franja)
        .map((r) => r.grados),
    );
  const todas = pruebas.flatMap((p) => p.analisis.picado.zonas);
  // Una muestra suelta no basta, pero si se repite en otra prueba y en el mismo cilindro, sí.
  const repite = (z) =>
    todas.some(
      (o) => o !== z && o.desde === z.desde && o.cilindros.some((c) => z.cilindros.includes(c)),
    );
  return todas.filter(
    (z) =>
      (z.real || repite(z)) &&
      (z.grados >= LIMITES.picadoFuerte ||
        !ref.length ||
        z.grados > antes(z) + LIMITES.picadoMargen),
  );
}
const avisa = (l) => l.some((p) => p.condiciones.avisoPicado === 'encendido');
const lista = (x) => (Array.isArray(x) ? x : [x]);
/* Tras cambiar la mezcla en el mapa, lo que la centralita aprendió con el de antes se suma otra vez.
   Hasta que se borra o se reaprende, lo medido no dice cómo va el mapa nuevo. */
const sinReaprender = (p) =>
  p.mapa.cambiaMezcla === true &&
  p.analisis.mezcla.adaptacion.some((v) => Math.abs(v ?? 0) > LIMITES.adaptacionCero);

/* Temperatura del aire: vale la de admisión; si no está, la de la calle. Nunca se mezclan. Se
   queda con el grupo de tiradas parecidas que más tenga de los dos mapas. */
function escoger(a, b) {
  const plano = (g) =>
    g.flatMap((p) =>
      p.analisis.tiradas
        .filter((t) => t.valida)
        .map((t) => ({
          t,
          marcha: p.condiciones.marcha,
          admision: t.admision,
          exterior: p.condiciones.temperaturaExterior,
        })),
    );
  const A = plano(a),
    B = plano(b);
  // Con la de admisión en los dos lados, la de la calle no puede tapar una diferencia.
  const tiene = (l) => l.filter((x) => x.admision !== null).length >= LIMITES.tiradasMinimas,
    canal = tiene(A) && tiene(B) ? 'admision' : 'exterior';
  let mejor = null;
  for (const marcha of new Set(A.map((x) => x.marcha).filter(Boolean)))
    for (const { [canal]: desde } of [...A, ...B]) {
      if (desde === null) continue;
      const vale = (x) =>
        x.marcha === marcha &&
        x[canal] !== null &&
        x[canal] >= desde &&
        x[canal] <= desde + LIMITES.temperaturaVentana;
      const c = { marcha, canal, a: A.filter(vale), b: B.filter(vale) };
      c.puntos = Math.min(c.a.length, c.b.length) * 1000 + c.a.length + c.b.length;
      if (!mejor || c.puntos > mejor.puntos) mejor = c;
    }
  return { A, B, mejor };
}
function tramoComun(tiradas) {
  const juntas = tiradas.map(
    (t) => new Set(t.franjas.filter((f) => f.segundos > 0).map((f) => f.desde)),
  );
  const comunes = [...juntas[0]].filter((r) => juntas.every((s) => s.has(r))).sort((x, y) => x - y);
  let mejor = [],
    actual = [];
  for (const r of comunes) {
    actual = actual.length && r === actual.at(-1) + LIMITES.franja ? [...actual, r] : [r];
    if (actual.length > mejor.length) mejor = actual;
  }
  return mejor;
}
const ritmo = (t, franjas) =>
  (franjas.length * LIMITES.franja) /
  t.franjas.filter((f) => franjas.includes(f.desde)).reduce((s, f) => s + f.segundos, 0);
/* Puntos de corrección a medio gas que se ganan (+) o se pierden (-) en las celdas comunes. */
function gananciaMezcla(a, b) {
  const celdas = (g) => {
    const m = new Map();
    for (const c of g.flatMap((p) => p.analisis.mezcla.parcial.celdas))
      c.correccion.forEach((v, j) => {
        if (v === null) return;
        const k = [
          j,
          Math.floor(c.rpm / LIMITES.franja),
          Math.floor(c.carga / LIMITES.celdaCarga),
        ].join(';');
        m.set(k, [...(m.get(k) ?? []), v]);
      });
    return m;
  };
  const A = celdas(a),
    B = celdas(b),
    comunes = [...A.keys()].filter((k) => B.has(k));
  return media(comunes.map((k) => Math.abs(media(A.get(k))) - Math.abs(media(B.get(k)))));
}

/* «a» es lo de antes y «b» lo de después. Cada uno es una prueba o varias del mismo mapa. */
function comparar(a, b) {
  const pa = lista(a),
    pb = lista(b),
    min = LIMITES.tiradasMinimas;
  const fin = (resultado, porque, mas = {}) => ({ resultado, porque, avisos: [], ...mas });
  const nada = (porque, mas) => fin('no comparable', porque, mas);
  if (!pa.length || !pb.length) return nada('Falta una de las dos pruebas.');
  const todas = [...pa, ...pb];
  if (todas.some((p) => p.origen !== 'REAL' || !p.cuenta))
    return nada('Hay pruebas simuladas o sin registro completo: no demuestran nada.');
  if (new Set(todas.map((p) => p.configuracion.huella)).size > 1)
    return nada('El coche no llevaba las mismas piezas o gasolina. Haz una referencia nueva.');
  if (picadoNuevo(pb, pa).length || (avisa(pb) && !avisa(pa)))
    return fin('peor', 'Con el segundo mapa el motor pica más que con el primero.');
  const pobre = (l) => l.some((p) => p.analisis.mezcla.pobre);
  if (pobre(pb) && !pobre(pa))
    return fin('peor', 'Con el segundo mapa la mezcla se queda pobre a fondo.');
  const faltaUnaBancada = (p) => {
    const [a, b] = p.analisis.mezcla.adaptacion;
    return p.mapa.cambiaMezcla && (a === null) !== (b === null);
  };
  if (todas.some(faltaUnaBancada))
    return nada(
      'Un mapa cambia la mezcla y falta la adaptación de una bancada: sin las dos no se compara.',
    );
  if (todas.some(sinReaprender))
    return nada('Tras cambiar la mezcla, la centralita aún lleva las adaptaciones de antes.');
  const { A, B, mejor } = escoger(pa, pb);
  if (A.length < min || B.length < min)
    return nada(
      `Hacen falta ${min} tiradas buenas de cada mapa. Hay ${A.length} y ${B.length}. Una sola no demuestra nada.`,
      { tiradas: [A.length, B.length] },
    );
  if (!mejor)
    return nada('Falta anotar la marcha o la temperatura exterior: no sé si son comparables.');
  const tiradas = [mejor.a.length, mejor.b.length];
  if (Math.min(...tiradas) < min)
    return nada(
      `No hay ${min} tiradas de cada mapa en la misma marcha y con menos de ${LIMITES.temperaturaVentana} °C de diferencia.`,
      { tiradas },
    );
  const ta = mejor.a.map((x) => x.t),
    tb = mejor.b.map((x) => x.t);
  const rel = [ta, tb].map((l) => mediana(l.map((t) => t.relacion).filter((x) => x !== null)));
  if (Math.abs(rel[1] / rel[0] - 1) > LIMITES.desarrollo)
    return nada('Las rpm por km/h no coinciden: no era la misma marcha o cambiaron las ruedas.', {
      tiradas,
    });
  const franjas = tramoComun([...ta, ...tb]);
  if (franjas.length < LIMITES.franjasComunes)
    return nada('Las tiradas no comparten bastantes vueltas. Empieza y acaba siempre igual.', {
      tiradas,
    });
  const ra = ta.map((t) => ritmo(t, franjas)),
    rb = tb.map((t) => ritmo(t, franjas)),
    ma = media(ra),
    cambio = media(rb) / ma - 1,
    ruido =
      (LIMITES.factorRuido *
        Math.sqrt(desviacion(ra) ** 2 / ra.length + desviacion(rb) ** 2 / rb.length)) /
      ma;
  const grados = (l) => media(l.map((x) => x[mejor.canal])),
    salto = Math.abs(grados(mejor.b) - grados(mejor.a)),
    umbral = Math.max(LIMITES.diferenciaMinima, ruido) + salto * LIMITES.aireGrado,
    pct = (v) => redondear(v * 100, 1),
    tramo = [franjas[0], franjas.at(-1) + LIMITES.franja];
  const porFranja = franjas.map((r) => {
    const m = (l) => media(l.map((t) => ritmo(t, [r])));
    return { desde: r, hasta: r + LIMITES.franja, cambio: pct(m(tb) / m(ta) - 1) };
  });
  const datos = {
    cambio: pct(cambio),
    umbral: pct(umbral),
    ruido: pct(ruido),
    marcha: mejor.marcha,
    tiradas,
    tramo,
    franjas: porFranja,
    avisos: [
      ...(porFranja.some((f) => f.cambio * Math.sign(cambio) < -100 * umbral)
        ? ['No es igual en todas las vueltas: mira las franjas.']
        : []),
      'Mide cuánto tarda en subir de vueltas, no caballos. Pendiente, viento y peso cuentan: usa la misma carretera y el mismo sentido.',
    ],
  };
  if (ruido > LIMITES.ruidoMaximo)
    return nada(
      'Las tiradas se parecen poco entre sí (±' + numero(ruido * 100) + ' %). Repítelas igual.',
      datos,
    );
  const como = `Sube de vueltas un ${numero(Math.abs(cambio) * 100)} % ${cambio < 0 ? 'más despacio' : 'más rápido'} de ${tramo[0]} a ${tramo[1]} rpm`;
  if (Math.abs(cambio) > umbral)
    return fin(cambio > 0 ? 'mejor' : 'peor', como + ': más que el ruido de las tiradas.', datos);
  const puntos = gananciaMezcla(pa, pb);
  if (picadoNuevo(pa, pb).length && pb.every((p) => p.analisis.picado.medido))
    return fin('mejor', 'Corre igual y pica menos.', datos);
  if (puntos >= LIMITES.mejoraMezcla)
    return fin(
      'mejor',
      'Corre igual y a medio gas la centralita corrige ' + numero(puntos) + ' puntos menos.',
      datos,
    );
  if (puntos <= -LIMITES.mejoraMezcla)
    return fin(
      'peor',
      'Corre igual, pero a medio gas la centralita corrige ' + numero(-puntos) + ' puntos más.',
      datos,
    );
  return fin(
    'igual',
    como + ': menos de lo que se puede asegurar (' + numero(umbral * 100) + ' %).',
    datos,
  );
}

module.exports = {
  LIMITES,
  CANALES,
  CANALES_DME,
  leerMuestras,
  analizarLeidas,
  analizarTirada,
  comparar,
  picadoNuevo,
  sinReaprender,
  conPicado,
  avisa,
  media,
  numero,
  redondear,
};
