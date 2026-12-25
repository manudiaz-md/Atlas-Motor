'use strict';
/* Mapas de la DME Siemens MS42 y MS43: abrir, explicar, proponer y construir un archivo nuevo.
   Todo es cálculo sobre una copia en memoria. Este módulo no habla con el coche ni graba en él. */
const { createHash } = require('node:crypto');
const Checksums = require('../paginas/checksums-ms43.js');
const { MapaError } = require('./ms4x.cjs');
const { MEJORAS, aplicarMejora, motorDe } = require('./mejoras-ms4x.cjs');

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const CAL = Object.freeze({
  MS43: { completo: 0x80000, inicio: 0x70000, largo: 0x10000, crc: 0x3fe0 },
  MS42: { completo: 0x80000, inicio: 0x48000, largo: 0x8000, crc: 0x7ee0 },
});
const MOTORES = { MS43: 'BMW M54', MS42: 'BMW M52TU' };

/* ---------- Qué archivo es ---------- */
function firma(b, inicio) {
  const t = b.subarray(inicio + 0x42, inicio + 0x4c).toString('latin1');
  const m = /^(4300\d\d|01[0-9A-F]{4})\.DAT$/.exec(t);
  return m ? { familia: m[1].startsWith('43') ? 'MS43' : 'MS42', version: m[1] } : null;
}
function abrir(bytes) {
  const b = Buffer.from(bytes);
  for (const [familia, c] of Object.entries(CAL)) {
    const completo = b.length === c.completo;
    if (!completo && b.length !== c.largo) continue;
    const f = firma(b, completo ? c.inicio : 0);
    if (f?.familia === familia)
      return {
        ...f,
        completo,
        inicio: completo ? c.inicio : 0,
        largo: c.largo,
        motor: MOTORES[familia],
        sha256: sha256(b),
        bytes: b,
      };
  }
  throw new MapaError(
    'No reconozco este archivo. Tiene que ser una lectura de una MS42 o una MS43: entera (512 KB) o solo los mapas (32 o 64 KB).',
  );
}

/* ---------- Sumas ---------- */
const u32 = (b, at) => b.readUInt32LE(at);
function tramosCrc(m, b) {
  // El propio archivo dice qué tramos cubre: suma, cuántos tramos y principio y fin de cada uno.
  const at = m.inicio + CAL[m.familia].crc;
  const n = b.readUInt16LE(at + 2),
    base = CAL[m.familia].inicio;
  if (n < 1 || n > 4) return null;
  const tramos = [];
  for (let i = 0; i < n; i++) {
    const a = u32(b, at + 4 + 8 * i) - base,
      z = u32(b, at + 8 + 8 * i) - base + 1;
    if (a < 0 || z <= a || z > m.largo) return null;
    tramos.push([m.inicio + a, m.inicio + z]);
  }
  return { at, tramos };
}
function crcCalibracion(m, b) {
  const t = tramosCrc(m, b);
  if (!t) return null;
  const calculado = t.tramos.reduce(
    (v, [a, z]) => Checksums.crc(v, b.subarray(a, z)),
    b.readUInt16LE(m.inicio + 0xc),
  );
  return { at: t.at, almacenado: b.readUInt16LE(t.at), calculado };
}
const BLOQUES_SUMA = [
  [0x12c6, 0x1316],
  [0xeb94, 0xee16],
];
const DESTINO_SUMAS = [
  ['Suma de monitorización de calibración', 0x72ffc, 4],
  ['Suma de monitorización de programa', 0x6fdae, 4],
  ['CRC16 de calibración', 0x73fe0, 2],
  ['CRC16 de programa', 0x6fde0, 2],
];
const arrayBuffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
function verificar(m, b = m.bytes) {
  if (m.familia === 'MS43' && m.version === '430069' && m.completo) {
    try {
      const v = Checksums.verificar(arrayBuffer(b));
      return { correcta: v.coincide, alcance: 'mapas y programa' };
    } catch {}
  }
  const c = crcCalibracion(m, b);
  return c
    ? { correcta: c.almacenado === c.calculado, alcance: 'mapas' }
    : { correcta: false, alcance: 'desconocida' };
}
/* Deja las sumas del archivo nuevo como las espera la centralita. */
function cerrarSumas(m, b, tocaPrograma) {
  if (!verificar(m).correcta)
    return {
      correctas: false,
      texto:
        'La suma del archivo original no cuadra, así que TITÁN no puede asegurar la del nuevo. Vuelve a leer la centralita.',
    };
  if (m.familia === 'MS43' && m.version === '430069' && m.completo) {
    for (const [nombre, at, n] of DESTINO_SUMAS) {
      const c = Checksums.verificar(arrayBuffer(b)).comprobaciones.find((x) => x.nombre === nombre);
      b.writeUIntLE(Number(c.calculado), at, n);
    }
    const ok = Checksums.verificar(arrayBuffer(b)).coincide;
    return {
      correctas: ok,
      texto: ok ? 'Sumas de mapas y programa corregidas.' : 'No se pudieron cerrar las sumas.',
    };
  }
  if (m.familia === 'MS43') {
    // La suma de monitorización es aditiva: basta con sumar la diferencia, sin conocer su semilla.
    let d = 0;
    for (const [a, z] of BLOQUES_SUMA)
      for (let i = m.inicio + a; i < m.inicio + z; i += 2)
        d += b.readUInt16LE(i) - m.bytes.readUInt16LE(i);
    if (d && m.version !== '430069')
      return {
        correctas: false,
        texto:
          'El cambio toca una zona vigilada y su suma no está comprobada en la versión ' +
          m.version +
          '.',
      };
    const at = m.inicio + 0x2ffc;
    b.writeUInt32LE((((u32(m.bytes, at) + d) % 2 ** 32) + 2 ** 32) % 2 ** 32, at);
  }
  const c = crcCalibracion(m, b);
  b.writeUInt16LE(c.calculado, c.at);
  return {
    correctas: !tocaPrograma,
    texto: tocaPrograma
      ? 'La suma de los mapas está corregida. La del programa de la MS42 la tiene que corregir el grabador (MS4X Flasher lo hace solo).'
      : 'Suma de los mapas corregida.',
  };
}

/* ---------- Tablas ---------- */
const redondear = (v, d = 3) => Number(v.toFixed(d));
function direccion(m, def, t) {
  // Las definiciones cuentan desde el principio de los mapas; las opciones, desde el del archivo.
  const rel = t.dir + def.base - CAL[m.familia].inicio;
  const at = m.inicio + rel;
  if (rel < 0 || rel + t.filas * t.columnas * t.bytes > m.largo) return null;
  return at;
}
function crudo(b, t, at) {
  if (t.bytes === 1) return t.signo ? b.readInt8(at) : b.readUInt8(at);
  return t.signo ? b.readInt16LE(at) : b.readUInt16LE(at);
}
function escribir(b, t, at, v) {
  if (t.bytes === 1) return t.signo ? b.writeInt8(v, at) : b.writeUInt8(v, at);
  return t.signo ? b.writeInt16LE(v, at) : b.writeUInt16LE(v, at);
}
const limites = (t) => {
  const max = 2 ** (8 * t.bytes);
  return t.signo ? [-max / 2, max / 2 - 1] : [0, max - 1];
};
const aCrudo = (t, valor, modo = Math.round) => {
  const [a, z] = limites(t);
  return Math.min(z, Math.max(a, modo((valor - t.b) / t.a)));
};
const aReal = (t, v) => t.a * v + t.b;

function crearVista(m, def, b = m.bytes) {
  const { xdf } = def;
  function datos(t) {
    const at = direccion(m, xdf, t);
    if (at === null) return null;
    return Array.from({ length: t.filas }, (_, i) =>
      Array.from({ length: t.columnas }, (_, j) =>
        aReal(t, crudo(b, t, at + (i * t.columnas + j) * t.bytes)),
      ),
    );
  }
  function eje(e, cuantos) {
    if (!e || cuantos < 2) return null;
    const enlazada = e.enlace && xdf.porId.get(e.enlace);
    if (enlazada) {
      const v = datos(enlazada)?.flat();
      if (v?.length === cuantos)
        return { nombre: enlazada.nombre, unidad: enlazada.unidad || e.unidad, valores: v };
    }
    if (e.etiquetas.length >= cuantos)
      return {
        nombre: '',
        unidad: e.unidad,
        valores: e.etiquetas
          .slice(0, cuantos)
          .map((x) => (x !== '' && Number.isFinite(Number(x)) ? Number(x) : x)),
      };
    return null;
  }
  return {
    definicion: (nombre) => xdf.tablas.get(nombre) || null,
    leer(nombre) {
      const t = xdf.tablas.get(nombre);
      const z = t && datos(t);
      return z ? { t, z, x: eje(t.x, t.columnas), y: eje(t.y, t.filas) } : null;
    },
    /* Una tabla de una dimensión puede venir tumbada o de pie: aquí da igual. */
    linea(nombre) {
      const r = this.leer(nombre);
      if (!r || (r.t.filas > 1 && r.t.columnas > 1)) return null;
      return { ...r, valores: r.z.flat(), eje: (r.t.filas > 1 ? r.y : r.x)?.valores ?? null };
    },
  };
}

/* ---------- Qué es cada tabla ---------- */
const GRUPOS = Object.freeze({
  encendido: 'Encendido',
  mezcla: 'Mezcla',
  vanos: 'VANOS',
  acelerador: 'Acelerador',
  par: 'Par y carga',
  retencion: 'Retención y petardeo',
  limites: 'Límites',
  temperatura: 'Temperatura',
  otras: 'Otras',
});
const FICHAS = [
  [
    /^ip_iga_ron_98_pl_ivvt__n__maf$/,
    'encendido',
    'Encendido con gasolina 98',
    'Cuánto antes salta la chispa según las vueltas y el aire que entra. Más avance da más par hasta el punto óptimo; pasado ese punto el motor pica.',
  ],
  [
    /^ip_iga_ron_91_pl_ivvt__n__maf$/,
    'encendido',
    'Encendido con gasolina mala',
    'El mapa de protección: la centralita se acerca a él cuando oye picado. TITÁN no lo toca en ninguna propuesta.',
  ],
  [
    /^ip_iga_optm_tco_2__n__maf$/,
    'encendido',
    'Encendido óptimo en caliente',
    'El avance que da el máximo par según BMW. Es la referencia: acercarse da par, pasarse no.',
  ],
  [
    /^ip_iga_optm_tco_1__n__maf$/,
    'encendido',
    'Encendido óptimo en frío',
    'Lo mismo, con el motor frío.',
  ],
  [
    /^ip_iga_dif_tqr__tqd_fac$/,
    'encendido',
    'Par que se pierde por retrasar el encendido',
    'La curva con la que la propia centralita calcula cuánto par quita cada grado de retraso.',
  ],
  [
    /^ip_iga_ad_ron__tia__tco$/,
    'encendido',
    'Encendido según temperaturas',
    'Corrección por aire y refrigerante calientes.',
  ],
  [/^ip_igab__n__maf$/, 'encendido', 'Encendido base', 'Mapa base de encendido de la centralita.'],
  [
    /^ip_iga_maf_n__n__maf$/,
    'encendido',
    'Encendido según aire y vueltas',
    'Otro mapa base de encendido, por aire y vueltas.',
  ],
  [
    /^ip_iga_max_turb__n__maf$/,
    'encendido',
    'Avance máximo permitido',
    'Techo de avance por vueltas y carga.',
  ],
  [
    /^ip_ti_tco_2_pl_ivvt_1__n__maf$/,
    'mezcla',
    'Inyección en caliente, bancada 1',
    'Tiempo de inyección de los cilindros 1 a 3.',
  ],
  [
    /^ip_ti_tco_2_pl_ivvt_2__n__maf$/,
    'mezcla',
    'Inyección en caliente, bancada 2',
    'Tiempo de inyección de los cilindros 4 a 6.',
  ],
  [
    /^ip_ti_fl__n$/,
    'mezcla',
    'Enriquecimiento a fondo',
    'Gasolina de más con el pedal a fondo. Refrigera y protege; solo se ajusta midiendo la mezcla.',
  ],
  [
    /^id_maf_tab/,
    'mezcla',
    'Curva del caudalímetro',
    'Convierte la tensión del caudalímetro en aire. Solo cambia si cambias el sensor.',
  ],
  [
    /^ip_cam_sp_tco_2_in_pl__n__maf_iv/,
    'vanos',
    'VANOS de admisión a medio gas',
    'Posición del árbol de admisión. Define el par en bajos y medios.',
  ],
  [
    /^ip_cam_sp_tco_2_ex_pl__n__maf_iv/,
    'vanos',
    'VANOS de escape a medio gas',
    'Posición del árbol de escape.',
  ],
  [
    /^ip_cam_sp_tco_2_in_fl__n$/,
    'vanos',
    'VANOS de admisión a fondo',
    'Posición del árbol de admisión a plena carga.',
  ],
  [
    /^ip_cam_sp_tco_2_ex_fl__n$/,
    'vanos',
    'VANOS de escape a fondo',
    'Posición del árbol de escape a plena carga.',
  ],
  [
    /^ip_tps_sp_pvs.*__pvs__n$/,
    'acelerador',
    'Respuesta del pedal',
    'Cuánto se abre la mariposa según el pedal. No da potencia: cambia el tacto.',
  ],
  [
    /^ip_tqi_maf__n__maf$/,
    'par',
    'Par del motor según el aire',
    'El par que calcula la centralita, en Nm.',
  ],
  [
    /^ip_n_min_puc__tco$/,
    'retencion',
    'Corte de gasolina al soltar',
    'Por encima de estas vueltas, al soltar el pedal, corta la gasolina.',
  ],
  [
    /^ip_n_min_accin_puc__tco$/,
    'retencion',
    'Corte de gasolina al soltar (con botón)',
    'El mismo corte con el aire acondicionado puesto, o con el control de velocidad si aplicas esa opción de MS4X.',
  ],
  [
    /^ip_iga_pu__n__tco$/,
    'retencion',
    'Encendido al soltar',
    'Avance mientras deja de acelerar y todavía hay gasolina. Muy retrasado, petardea.',
  ],
  [
    /^ip_iga_puc__n__tco$/,
    'retencion',
    'Encendido en retención',
    'Avance durante el corte de gasolina.',
  ],
  [
    /^ip_iga_accin_puc__n__tco$/,
    'retencion',
    'Encendido en retención (con botón)',
    'El mismo, con el aire o el control de velocidad puestos.',
  ],
  [
    /^ip_t_puc_deacc(_\d)?__n__maf_mmv$/,
    'retencion',
    'Espera antes de cortar la gasolina',
    'Segundos entre soltar el pedal y cortar la gasolina. Más tiempo, petardeo más largo.',
  ],
  [
    /^c_t_puc_deacc_vs$/,
    'retencion',
    'Espera antes de cortar, parado',
    'La misma espera con el coche quieto.',
  ],
  [
    /^id_n_max_mt__/,
    'limites',
    'Corte suave de vueltas (manual)',
    'Donde empieza a cortar, según la marcha.',
  ],
  [/^id_n_max_max_mt__/, 'limites', 'Corte duro de vueltas (manual)', 'El límite del que no pasa.'],
  [
    /^id_n_max_at__/,
    'limites',
    'Corte suave de vueltas (automático)',
    'Donde empieza a cortar con cambio automático.',
  ],
  [
    /^id_n_max_max_at__/,
    'limites',
    'Corte duro de vueltas (automático)',
    'El límite del que no pasa con cambio automático.',
  ],
  [/^c_vs_max_mt_1$/, 'limites', 'Velocidad máxima (manual)', 'Limitador de velocidad.'],
  [/^c_vs_max_at_1$/, 'limites', 'Velocidad máxima (automático)', 'Limitador de velocidad.'],
  [
    /^c_n_min_vs_max$/,
    'limites',
    'Desde qué vueltas limita la velocidad',
    'Por debajo de estas vueltas no actúa el límite de velocidad.',
  ],
  [
    /^c_n_max_hys$/,
    'limites',
    'Margen del corte suave',
    'Cuánto tienen que bajar las vueltas para volver a dar gasolina.',
  ],
  [/^c_n_max_hys_max$/, 'limites', 'Margen del corte duro', 'Lo mismo, en el límite duro.'],
  [
    /^id_vim_fl__n_vim$/,
    'par',
    'DISA a fondo',
    'Posición de la válvula del colector de admisión con el pedal a fondo. 1 es conducto largo, 0 es corto.',
  ],
  [
    /^id_vim_pl__n_vim__maf$/,
    'par',
    'DISA a medio gas',
    'La misma válvula, según las vueltas y el aire.',
  ],
  [
    /^c_pvs_cor_max_rpl$/,
    'acelerador',
    'Filtro del pedal',
    'Por debajo de este recorrido, la centralita frena lo rápido que sube el pedal. A cero, no filtra.',
  ],
  [
    /^id_tps_req_ltc_gear_mt__gear$/,
    'acelerador',
    'Cierre suave de la mariposa (manual)',
    'En qué marchas cierra la mariposa despacio al soltar. A cero, cierra al momento.',
  ],
  [
    /^id_tps_req_ltc_gear_at__gear$/,
    'acelerador',
    'Cierre suave de la mariposa (automático)',
    'Lo mismo con cambio automático.',
  ],
  [
    /^lc_dhp_ltc$/,
    'acelerador',
    'Soltar gas al pisar el embrague',
    'A 1, las vueltas caen antes al pisar el embrague.',
  ],
  [
    /^c_tco_min_aj$/,
    'encendido',
    'Suavizado del encendido al dar gas',
    'Temperatura del motor desde la que suaviza los tirones. Muy alta, no actúa.',
  ],
  [
    /^c_conf_n_hys_puc(_dri)?$/,
    'retencion',
    'Modo del corte al soltar',
    'A 0, corte tranquilo; a 1, corte rápido.',
  ],
  [
    /^id_tco_sp_ect(_acin)?__n__maf_sub$/,
    'temperatura',
    'Temperatura que busca el termostato',
    'A cuántos grados quiere la centralita el motor según las vueltas y el aire.',
  ],
  [
    /^c_tco_sp_toil_min$/,
    'temperatura',
    'Temperatura con el aceite frío',
    'Lo que busca el termostato hasta que el aceite se calienta.',
  ],
];
const ORDEN_MARCHA = /_deacc_(\d)__/;
/* Traducción orientativa de las abreviaturas de Siemens, para buscar en español entre todas. */
const SIGLAS = {
  iga: 'encendido',
  igab: 'encendido base',
  ti: 'inyección',
  maf: 'aire',
  n: 'vueltas',
  tco: 'temperatura del motor',
  tia: 'temperatura del aire',
  pvs: 'pedal',
  tps: 'mariposa',
  puc: 'corte en retención',
  pu: 'retención',
  knk: 'picado',
  is: 'ralentí',
  ls: 'sonda lambda',
  lam: 'mezcla',
  cat: 'catalizador',
  vs: 'velocidad',
  ast: 'tras arrancar',
  st: 'arranque',
  cru: 'control de velocidad',
  acc: 'aire acondicionado',
  accin: 'aire acondicionado',
  accout: 'aire acondicionado',
  ecf: 'ventilador',
  tqi: 'par',
  tq: 'par',
  cam: 'VANOS',
  ivvt: 'VANOS',
  fl: 'plena carga',
  pl: 'carga parcial',
  max: 'máximo',
  min: 'mínimo',
  sp: 'consigna',
  ad: 'adaptación',
  gear: 'marcha',
  amt: 'cambio SMG',
  at: 'cambio automático',
  mt: 'cambio manual',
  isa: 'válvula de ralentí',
  cp: 'purga del cánister',
  sap: 'aire secundario',
  ect: 'termostato',
  toil: 'temperatura del aceite',
  vb: 'batería',
  conf: 'configuración',
  t: 'tiempo',
  mis: 'fallo de encendido',
  abc: 'contador de avería',
  dtc: 'código de avería',
  vls: 'tensión de sonda',
  in: 'admisión',
  ex: 'escape',
  ron: 'octanaje',
};
const enCristiano = (nombre) =>
  [...new Set(nombre.split('_').flatMap((p) => SIGLAS[p] ?? []))].slice(0, 6).join(', ');
function ficha(nombre) {
  const f = FICHAS.find(([re]) => re.test(nombre));
  if (!f)
    return { grupo: 'otras', titulo: nombre, explicacion: enCristiano(nombre), destacada: false };
  const marcha = ORDEN_MARCHA.exec(nombre)?.[1];
  return {
    grupo: f[1],
    titulo:
      f[2] + (marcha ? ', ' + marcha + '.ª marcha' : /tco_1__pvs/.test(nombre) ? ' en frío' : ''),
    explicacion: f[3],
    destacada: true,
  };
}
const normal = (s) => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

function listar(m, def, { buscar = '', todas = false } = {}) {
  const terminos = normal(buscar).split(/\s+/).filter(Boolean);
  const salida = [];
  for (const t of def.xdf.tablas.values()) {
    if (/^(ldpm?|sstm?)_|\(MAF Hack/i.test(t.nombre) || direccion(m, def.xdf, t) === null) continue;
    const f = ficha(t.nombre);
    if (!todas && !terminos.length && !f.destacada) continue;
    if (terminos.length) {
      const en = normal(
        [
          t.nombre,
          t.descripcion,
          f.titulo,
          f.explicacion,
          enCristiano(t.nombre),
          GRUPOS[f.grupo],
        ].join(' '),
      );
      if (!terminos.every((x) => en.includes(x))) continue;
    }
    salida.push({
      tabla: t.nombre,
      titulo: f.titulo,
      grupo: f.grupo,
      explicacion: f.explicacion,
      destacada: f.destacada,
      filas: t.filas,
      columnas: t.columnas,
      unidad: t.unidad,
    });
  }
  const orden = Object.keys(GRUPOS);
  const puesto = (n) => FICHAS.findIndex(([re]) => re.test(n));
  salida.sort(
    (a, b) =>
      b.destacada - a.destacada ||
      orden.indexOf(a.grupo) - orden.indexOf(b.grupo) ||
      puesto(a.tabla) - puesto(b.tabla),
  );
  return { total: salida.length, tablas: salida.slice(0, 300) };
}

const UNIDAD = {
  '°CRK': '° de avance',
  '1/min': 'rpm',
  'mg/stk': 'mg de aire',
  'mg/strk': 'mg de aire',
  '°PVS': '° de pedal',
  '°TPS': '° de mariposa',
  s: 's',
};
function mostrar(m, def, nombre, b = m.bytes) {
  const r = crearVista(m, def, b).leer(nombre);
  if (!r) throw new MapaError('Esa tabla no está en este archivo.', 404);
  const f = ficha(nombre);
  const eje = (e) =>
    e && {
      unidad: UNIDAD[e.unidad] ?? e.unidad,
      valores: e.valores.map((v) => (typeof v === 'number' ? redondear(v, 2) : v)),
    };
  const partes = nombre.split('__').slice(1);
  const nombreEje = (x) => (x ? (SIGLAS[x.split('_')[0]] ?? x) : '');
  const de2 = r.t.filas > 1 && r.t.columnas > 1;
  return {
    tabla: nombre,
    titulo: f.titulo,
    grupo: f.grupo,
    explicacion: f.explicacion,
    original: r.t.descripcion,
    unidad: UNIDAD[r.t.unidad] ?? r.t.unidad,
    paso: Math.abs(r.t.a),
    minimo: redondear(Math.min(...limites(r.t).map((v) => aReal(r.t, v)))),
    maximo: redondear(Math.max(...limites(r.t).map((v) => aReal(r.t, v)))),
    filas: { nombre: nombreEje(de2 ? partes[0] : r.t.filas > 1 ? partes[0] : ''), ...eje(r.y) },
    columnas: {
      nombre: nombreEje(de2 ? partes[1] : r.t.columnas > 1 ? partes[0] : ''),
      ...eje(r.x),
    },
    valores: r.z.map((fila) => fila.map((v) => redondear(v))),
  };
}

/* ---------- Propuestas ---------- */
const lerp = (a, b, t) => a + (b - a) * t;
function sitio(eje, v) {
  if (v <= eje[0]) return [0, 0];
  for (let i = 1; i < eje.length; i++)
    if (v <= eje[i]) return [i - 1, (v - eje[i - 1]) / (eje[i] - eje[i - 1] || 1)];
  return [eje.length - 2, 1];
}
function interpolar1(eje, vals, v) {
  const [i, t] = sitio(eje, v);
  return lerp(vals[i], vals[i + 1], t);
}
function interpolar2(r, fila, col) {
  const [i, t] = sitio(r.y.valores, fila),
    [j, u] = sitio(r.x.valores, col);
  return lerp(lerp(r.z[i][j], r.z[i][j + 1], u), lerp(r.z[i + 1][j], r.z[i + 1][j + 1], u), t);
}
/* 0 fuera de la zona, 1 dentro y una rampa en los bordes para no dejar escalones. */
const zona = (v, a, b, c, d) =>
  v <= a || v >= d ? 0 : v < b ? (v - a) / (b - a) : v > c ? (d - v) / (d - c) : 1;
const OBJETIVOS = Object.freeze({
  bajos: {
    titulo: 'Más bajos',
    resumen: 'De 1.200 a 2.800 rpm con carga',
    rpm: [900, 1200, 2800, 3400],
    aire: [200, 300, 9998, 9999],
    tope: 1.5,
    margen: 0.75,
  },
  medios: {
    titulo: 'Más medios',
    resumen: 'De 2.800 a 4.500 rpm con carga',
    rpm: [2300, 2800, 4500, 5100],
    aire: [200, 300, 9998, 9999],
    tope: 1.5,
    margen: 0.75,
  },
  altos: {
    titulo: 'Más altos',
    resumen: 'De 4.500 rpm al corte',
    rpm: [3900, 4500, 9998, 9999],
    aire: [200, 300, 9998, 9999],
    tope: 1.5,
    margen: 0.75,
  },
  consumo: {
    titulo: 'Menos consumo',
    resumen: 'De 1.200 a 3.300 rpm a punta de gas',
    rpm: [1000, 1300, 3300, 3900],
    aire: [75, 125, 250, 330],
    tope: 3,
    margen: 0,
  },
  vanos: {
    titulo: 'Medios con VANOS',
    resumen: 'Ajuste de MS4X para el M54B30 de serie, sobre las 4.000 rpm',
  },
  respuesta: { titulo: 'Pedal más vivo', resumen: 'Mariposa más abierta con el mismo pedal' },
});
const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  OPTIMO = 'ip_iga_optm_tco_2__n__maf';

function crearTrabajo(m, def) {
  const b = Buffer.from(m.bytes);
  const cambios = new Map();
  const vista = crearVista(m, def, b);
  function fijar(nombre, fila, columna, valor, modo) {
    const t = def.xdf.tablas.get(nombre),
      base = t && direccion(m, def.xdf, t);
    if (t === undefined || base === null)
      throw new MapaError('Esa tabla no está en este archivo.', 404);
    if (
      !Number.isInteger(fila) ||
      !Number.isInteger(columna) ||
      fila < 0 ||
      columna < 0 ||
      fila >= t.filas ||
      columna >= t.columnas ||
      !Number.isFinite(valor)
    )
      throw new MapaError('Casilla o valor no válido en ' + nombre + '.');
    const at = base + (fila * t.columnas + columna) * t.bytes;
    const v = aCrudo(t, valor, modo);
    if (v === crudo(b, t, at)) return false;
    escribir(b, t, at, v);
    if (!cambios.has(nombre)) cambios.set(nombre, new Set());
    cambios.get(nombre).add(fila * t.columnas + columna);
    return true;
  }
  return { b, vista, fijar, cambios };
}

function ajusteVanos(m, trabajo, ajuste) {
  if (m.familia !== 'MS43')
    throw new MapaError('El ajuste de VANOS de MS4X es solo para el M54B30 con MS43.');
  const motor = motorDe(trabajo.vista);
  if (motor && motor.codigo !== 'M54B30')
    throw new MapaError(
      'Este mapa es de un ' +
        motor.titulo +
        '. El ajuste de VANOS de MS4X es solo para el 3.0 M54.',
    );
  if (!ajuste) throw new MapaError('Falta traer el ajuste de VANOS de MS4X.', 503);
  let casillas = 0;
  for (const [nombre, tabla] of [
    ['ip_cam_sp_tco_2_ex_pl__n__maf_iv', ajuste.escape],
    ['ip_cam_sp_tco_2_in_pl__n__maf_iv', ajuste.admision],
  ])
    tabla.forEach((f, i) =>
      f.forEach((v, j) => (casillas += trabajo.fijar(nombre, i, j, v) ? 1 : 0)),
    );
  return {
    opcion: 'vanos',
    titulo: OBJETIVOS.vanos.titulo,
    casillas,
    gananciaMedia: null,
    gananciaMaxima: null,
    texto: casillas
      ? 'Cambia la posición de los dos árboles a medio gas. MS4X lo recomienda para ganar algo en medios; TITÁN no puede calcular cuánto.'
      : 'Tu mapa ya lleva este ajuste.',
    avisos: [
      'El ajuste de VANOS es solo para el M54B30 (330Ci). No lo pongas en un 2.2 o un 2.5.',
      'Mide antes y después: graba una tirada en 3.ª y compara la curva.',
    ],
  };
}
function rendimiento(m, def, trabajo, objetivo, extras) {
  const o = OBJETIVOS[objetivo];
  if (objetivo === 'respuesta') return respuestaPedal(def, trabajo);
  if (objetivo === 'vanos') return ajusteVanos(m, trabajo, extras.vanos);
  const actual = trabajo.vista.leer(IGA98),
    optimo = trabajo.vista.leer(OPTIMO),
    curva = trabajo.vista.leer('ip_iga_dif_tqr__tqd_fac'),
    ejeCurva = trabajo.vista.leer('ldp_tqd_fac__iga_dif_tqr'),
    par = trabajo.vista.leer('ip_tqi_maf__n__maf');
  if (!actual?.x || !actual.y || !optimo?.x || !optimo.y)
    throw new MapaError(
      'A este archivo le faltan las tablas de encendido. No puedo proponer nada.',
    );
  // Curva de la propia centralita: grados de retraso contra parte del par que queda.
  const pares =
    curva && ejeCurva
      ? curva.z
          .flat()
          .map((g, i) => [-g, ejeCurva.z.flat()[i]])
          .sort((a, z) => a[0] - z[0])
      : null;
  const queda = (g) =>
    pares
      ? interpolar1(
          pares.map((p) => p[0]),
          pares.map((p) => p[1]),
          Math.abs(g),
        )
      : null;
  let casillas = 0,
    mayor = 0,
    suma = 0,
    peso = 0,
    mejor = null,
    avance = 0;
  actual.y.valores.forEach((rpm, i) =>
    actual.x.valores.forEach((aire, j) => {
      const w = zona(rpm, ...o.rpm) * zona(aire, ...o.aire);
      if (!w) return;
      const antes = actual.z[i][j],
        opt = interpolar2(optimo, rpm, aire),
        sube = w * Math.min(Math.max(opt - o.margen - antes, 0), o.tope);
      peso++;
      if (trabajo.fijar(IGA98, i, j, antes + sube, Math.floor)) casillas++;
      const despues = trabajo.vista.leer(IGA98).z[i][j];
      avance = Math.max(avance, despues - antes);
      if (!pares) return;
      const g = queda(opt - despues) / queda(opt - antes) - 1;
      suma += g;
      if (g > mayor) {
        mayor = g;
        mejor = {
          rpm: Math.round(rpm),
          nm: par?.x && par.y ? interpolar2(par, rpm, aire) * g : null,
        };
      }
    }),
  );
  let extra = '';
  if (objetivo === 'consumo') {
    // Cortar antes la gasolina al soltar el pedal ahorra sin tocar la fuerza del motor.
    let tocadas = 0;
    for (const n of def.xdf.tablas.keys())
      if (/^ip_t_puc_deacc(_\d)?__n__maf_mmv$/.test(n)) {
        const r = trabajo.vista.leer(n);
        r?.z.forEach((f, i) =>
          f.forEach(
            (v, j) =>
              (tocadas += trabajo.fijar(n, i, j, Math.max(v * 0.6, Math.min(v, 0.3))) ? 1 : 0),
          ),
        );
      }
    if (tocadas) extra = ' Al soltar el pedal corta la gasolina un 40 % antes.';
  }
  const pct = (v) => (v * 100).toFixed(1).replace('.', ',') + ' %';
  const nm =
    mejor?.nm && mejor.nm >= 0.5
      ? ' (unos ' + Math.round(mejor.nm) + ' Nm a ' + mejor.rpm + ' rpm)'
      : '';
  return {
    opcion: objetivo,
    titulo: o.titulo,
    casillas,
    avanceMaximo: redondear(avance, 1),
    gananciaMedia: pares && peso ? redondear((suma / peso) * 100, 2) : null,
    gananciaMaxima: pares ? redondear(mayor * 100, 2) : null,
    texto:
      (!casillas
        ? 'Tu mapa ya está en el punto óptimo en esta zona: aquí el encendido no da más.'
        : objetivo === 'consumo'
          ? 'Rendimiento calculado: +' +
            pct(suma / peso) +
            ' de media a punta de gas, con ' +
            redondear(avance, 1).toString().replace('.', ',') +
            '° más de avance como mucho.'
          : 'Par calculado: hasta +' +
            pct(mayor) +
            nm +
            ', con ' +
            redondear(avance, 1).toString().replace('.', ',') +
            '° más de avance como mucho.') + extra,
    ...(!casillas || (objetivo === 'consumo' ? suma / peso : mayor) < 0.01
      ? {
          consejo:
            objetivo === 'consumo'
              ? 'El encendido de serie es bueno a punta de gas. Bujías, sondas lambda, termostato y presión de ruedas ahorran más.'
              : (casillas ? 'Es muy poco para notarlo. ' : '') +
                'Aquí el margen está en el VANOS, la mezcla y el escape, y eso se ajusta midiendo.',
        }
      : {}),
  };
}
function respuestaPedal(def, trabajo) {
  let casillas = 0;
  for (const n of def.xdf.tablas.keys()) {
    if (!/^ip_tps_sp_pvs.*__pvs__n$/.test(n)) continue;
    const r = trabajo.vista.leer(n);
    const pedal = r?.y?.valores;
    if (!pedal || pedal.some((v) => typeof v !== 'number')) continue;
    const fin = pedal.at(-1);
    const original = r.z.map((f) => [...f]);
    pedal.forEach((p, i) => {
      const w = zona(p / fin, 0.08, 0.25, 0.7, 1);
      if (!w) return;
      original[i].forEach((v, j) => {
        const nuevo = interpolar1(
          pedal,
          original.map((f) => f[j]),
          Math.min(fin, p * (1 + 0.2 * w)),
        );
        if (nuevo > v && trabajo.fijar(n, i, j, nuevo)) casillas++;
      });
    });
  }
  return {
    opcion: 'respuesta',
    titulo: OBJETIVOS.respuesta.titulo,
    casillas,
    gananciaMedia: 0,
    gananciaMaxima: 0,
    texto: casillas
      ? 'El motor responde antes con el mismo pedal. No da más potencia. El primer tramo queda igual para maniobrar.'
      : 'Este archivo no tiene una tabla de pedal que TITÁN sepa ajustar.',
  };
}

/* ---------- Petardeo ---------- */
const NIVELES = Object.freeze([
  { nivel: 1, titulo: 'Suave', grados: -6, segundos: 1, resumen: 'Un ronroneo al soltar' },
  { nivel: 2, titulo: 'Medio', grados: -12, segundos: 1.4, resumen: 'El ejemplo de MS4X' },
  { nivel: 3, titulo: 'Fuerte', grados: -16, segundos: 1.8, resumen: 'Petardazos claros' },
  {
    nivel: 4,
    titulo: 'Muy fuerte',
    grados: -20,
    segundos: 2.4,
    resumen: 'Se oye en toda la calle',
  },
  {
    nivel: 5,
    titulo: 'Llamas',
    grados: -23.6,
    segundos: 3,
    resumen: 'El máximo que admite la centralita',
  },
]);
const BOTONES = Object.freeze({
  siempre: 'Siempre, al soltar el pedal',
  aire: 'Botón del aire acondicionado',
  volante: 'Control de velocidad del volante',
});
const PARCHE_VOLANTE = /Fuel Cut Table Switch Over Cruise|Deceleration Maps Over Cruise/i;
const PARCHE_SALIDA = /Launch Control & Rolling Anti Lag/i;
const DATOS_SALIDA = /LC & RAL Default Values/i;

function petardeo(m, def, trabajo, { nivel, boton = 'siempre' }) {
  const n = NIVELES.find((x) => x.nivel === nivel);
  if (!n || !Object.hasOwn(BOTONES, boton))
    throw new MapaError('Elige un nivel de petardeo del 1 al 5 y cómo se activa.');
  const retrasar = (nombre) => {
    const r = trabajo.vista.leer(nombre);
    if (!r?.x || !r.y) throw new MapaError('A este archivo le falta la tabla ' + nombre + '.');
    r.y.valores.forEach((rpm, i) =>
      r.x.valores.forEach((t, j) => {
        // En frío y a pocas vueltas se queda de serie: el coche se conduce igual.
        if (rpm >= 2000 && t >= 50 && r.z[i][j] > n.grados) trabajo.fijar(nombre, i, j, n.grados);
      }),
    );
  };
  retrasar('ip_iga_pu__n__tco');
  if (boton === 'siempre') {
    retrasar('ip_iga_puc__n__tco');
    for (const nombre of def.xdf.tablas.keys()) {
      if (!/^ip_t_puc_deacc(_\d)?__n__maf_mmv$/.test(nombre)) continue;
      const r = trabajo.vista.leer(nombre);
      r?.y?.valores.forEach((rpm, i) => {
        if (rpm >= 1200)
          r.z[i].forEach((v, j) => v < n.segundos && trabajo.fijar(nombre, i, j, n.segundos));
      });
    }
    const quieto = trabajo.vista.leer('c_t_puc_deacc_vs');
    if (quieto && quieto.z[0][0] < n.segundos) trabajo.fijar('c_t_puc_deacc_vs', 0, 0, n.segundos);
  } else {
    retrasar('ip_iga_accin_puc__n__tco');
    const nombre = 'ip_n_min_accin_puc__tco',
      r = trabajo.vista.linea(nombre);
    if (!r?.eje) throw new MapaError('A este archivo le falta la tabla ' + nombre + '.');
    r.eje.forEach((t, k) => {
      if (t >= 50) trabajo.fijar(nombre, r.t.filas > 1 ? k : 0, r.t.filas > 1 ? 0 : k, 7008);
    });
  }
  return {
    opcion: 'petardeo',
    titulo: 'Petardeo: ' + n.titulo.toLowerCase(),
    texto:
      n.resumen +
      ', con ' +
      String(Math.abs(n.grados)).replace('.', ',') +
      '° de retraso. ' +
      (boton === 'siempre'
        ? 'Dura ' +
          String(n.segundos).replace('.', ',') +
          ' s cada vez que sueltas el pedal, con el motor caliente.'
        : 'Se activa con: ' +
          BOTONES[boton].toLowerCase() +
          '. Mientras está puesto, petardea todo el rato que sueltas el pedal. Apagado, queda solo un toque corto.'),
    avisos: [
      'El petardeo quema gasolina en el escape. Con catalizador puesto lo recalienta y puede fundirlo, sobre todo desde el nivel 3.',
      ...(nivel >= 4
        ? ['Las llamas no están garantizadas: dependen del escape. Solo para circuito.']
        : []),
      ...(boton !== 'siempre'
        ? ['Con el petardeo activo el motor retiene menos al soltar. Tenlo en cuenta al frenar.']
        : []),
    ],
  };
}

/* ---------- Opciones de MS4X (parches de programa) ---------- */
const NO_SE_OFRECE = /immobili[sz]er|checksum bypass|remove deprecated|daniel_f/i;
const OPCIONES_ES = [
  [
    PARCHE_VOLANTE,
    'volante',
    'Petardeo con el control de velocidad',
    'Las tablas de retención cambian con el botón de control de velocidad del volante, en vez de con el aire.',
    true,
  ],
  [
    PARCHE_SALIDA,
    'salida',
    'Salida lanzada y anti-lag',
    'Limitador de vueltas para salir con el embrague pisado, y anti-lag manteniendo «–» en el volante.',
    true,
  ],
  [DATOS_SALIDA, 'salida-datos', 'Valores de la salida lanzada', '', true],
  [
    /^\[PATCH\] M Cluster LED Support/i,
    'cuadro-m',
    'Luces del cuadro M3',
    'Las luces del cuentavueltas del cuadro M suben con la temperatura del aceite y avisan para cambiar de marcha.',
  ],
  [
    /^\[DATA\] M3 Cluster Default|^\[PATCH\] M3 Cluster LED Mod Default/i,
    'cuadro-m3-datos',
    'Valores del cuadro M3',
    '',
    true,
  ],
  [/M5 Cluster LED Mod Default/i, 'cuadro-m5-datos', 'Valores del cuadro M5', '', true],
  [
    /^\[PATCH\] Ignition Cut Limiter/i,
    'corte-encendido',
    'Corte por encendido',
    'El limitador de vueltas corta chispa en vez de gasolina. Suena más y castiga el catalizador.',
  ],
  [
    /^\[DATA\] Ignition Cut Limiter/i,
    'corte-encendido-datos',
    'Valores del corte por encendido',
    '',
    true,
  ],
  [
    /^\[PATCH\] MIL Knock Indicator/i,
    'aviso-picado',
    'Aviso de picado en el cuadro',
    'La luz de avería parpadea si el motor pica. Muy útil al afinar.',
  ],
  [/^\[DATA\] MIL Knock Indicator/i, 'aviso-picado-datos', 'Valores del aviso de picado', '', true],
  [
    /DS2 Logging Feature/i,
    'registro',
    'Registro ampliado',
    'La centralita entrega más datos al grabar: encendido por cilindro, presión calculada, par y sondas.',
  ],
  [
    /DS2 Speed Increase/i,
    'registro-rapido',
    'Registro más rápido',
    'Atiende más peticiones por segundo al grabar.',
  ],
  [
    /DS2 Baudrate Switch/i,
    'registro-marcha',
    'Registro rápido con el motor en marcha',
    'Permite subir la velocidad de comunicación sin parar el motor.',
  ],
  [
    /MAF Sensor Hack 2048/i,
    'maf-2048',
    'Caudalímetro hasta 2.048 kg/h',
    'Para sobrealimentados. Hay que reescalar la curva del caudalímetro.',
  ],
  [
    /MAF Sensor Hack 4096/i,
    'maf-4096',
    'Caudalímetro hasta 4.096 kg/h',
    'Para sobrealimentados. Hay que reescalar la curva del caudalímetro.',
  ],
  [
    /^\[PATCH\] Boost Control/i,
    'soplado',
    'Control de soplado',
    'Gobierna una electroválvula de turbo por la salida del cánister. Experimental.',
  ],
  [
    /Map Reduction/i,
    'mapa-unico',
    'Un solo juego de mapas',
    'Usa siempre los mapas de motor frío. Simplifica la puesta a punto en banco.',
  ],
  [
    /Alpha\/N/i,
    'alpha-n',
    'Sin caudalímetro (alpha-N)',
    'Calcula el aire por mariposa y vueltas. Obliga a calibrar el motor entero.',
  ],
  [
    /E3x Vehicle Speed/i,
    'velocidad-e3x',
    'Sensor de velocidad de E30 y E36',
    'Solo para motores montados en un E3x.',
  ],
  [
    /^\[PATCH\] MAF Based Full Load/i,
    'plena-carga-aire',
    'Plena carga según el aire',
    'Decide la mezcla de plena carga por el aire real y no por el pedal.',
  ],
  [/^\[DATA\] MAF Based FL/i, 'plena-carga-datos', 'Valores de plena carga', '', true],
  [
    /OLM Boost Gauge/i,
    'can-presion',
    'Presión de admisión por CAN',
    'Envía la presión calculada a un cuadro con pantalla OLM.',
  ],
  [
    /Force Bank 1/i,
    'una-bancada',
    'Misma inyección en las dos bancadas',
    'Las dos bancadas usan la tabla de la primera.',
  ],
];
const PAREJA = {
  salida: 'salida-datos',
  'cuadro-m': 'cuadro-m3-datos',
  'corte-encendido': 'corte-encendido-datos',
  'aviso-picado': 'aviso-picado-datos',
  'plena-carga-aire': 'plena-carga-datos',
};
const REQUIERE = { 'can-presion': 'cuadro-m' };

function encaja(m, b, parche) {
  const ini = CAL[m.familia].inicio,
    fin = ini + CAL[m.familia].largo;
  return (
    parche.trozos.length > 0 &&
    parche.trozos.every((t) => {
      // Por debajo está el arranque, con los datos del inmovilizador: ahí no se escribe nunca.
      if (!(t.dir >= 0x10000) || t.dir + t.largo > b.length) return false;
      const ahora = b.subarray(t.dir, t.dir + t.largo);
      if (t.antes) return ahora.equals(t.antes) || ahora.equals(t.despues);
      return t.dir >= ini && t.dir + t.largo <= fin;
    })
  );
}
function catalogo(m, opciones) {
  if (!opciones) return [];
  return opciones.xdf.parches
    .filter((p) => !NO_SE_OFRECE.test(p.nombre))
    .map((p) => {
      const f = OPCIONES_ES.find(([re]) => re.test(p.nombre));
      return {
        id:
          f?.[1] ??
          normal(p.nombre)
            .replace(/\[\w+\]\s*/, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, ''),
        titulo: f?.[2] ?? p.nombre.replace(/^\[\w+\]\s*/, ''),
        explicacion: f?.[3] || p.descripcion.slice(0, 300),
        interna: f?.[4] === true,
        traducida: !!f,
        original: p.nombre,
        parche: p,
      };
    });
}
const NECESITA_COMPLETO =
  'Necesita la lectura entera de la centralita (512 KB): cambia el programa, no solo los mapas.';
function opciones(m, ops) {
  const lista = catalogo(m, ops);
  return lista
    .filter((o) => !o.interna || o.id === 'volante' || o.id === 'salida')
    .map(({ parche, interna, ...o }) => {
      const disponible = m.completo && encaja(m, m.bytes, parche);
      const puesta =
        m.completo &&
        parche.trozos.length > 0 &&
        parche.trozos.every(
          (t) => t.antes && m.bytes.subarray(t.dir, t.dir + t.largo).equals(t.despues),
        );
      return {
        ...o,
        disponible,
        puesta,
        ...(disponible
          ? {}
          : {
              motivo: m.completo ? 'No encaja con el programa de este archivo.' : NECESITA_COMPLETO,
            }),
      };
    });
}
function aplicarParche(m, trabajo, lista, id, puestos) {
  if (puestos.has(id)) return;
  if (REQUIERE[id]) aplicarParche(m, trabajo, lista, REQUIERE[id], puestos);
  const o = lista.find((x) => x.id === id);
  if (!o) throw new MapaError('MS4X no tiene la opción «' + id + '» para esta centralita.', 404);
  if (!m.completo) throw new MapaError(o.titulo + ': ' + NECESITA_COMPLETO);
  if (!encaja(m, trabajo.b, o.parche))
    throw new MapaError(
      '«' + o.titulo + '» no encaja con el programa de este archivo. No la aplico.',
    );
  for (const t of o.parche.trozos) t.despues.copy(trabajo.b, t.dir);
  puestos.set(id, o.titulo);
  if (PAREJA[id] && lista.some((x) => x.id === PAREJA[id]))
    aplicarParche(m, trabajo, lista, PAREJA[id], puestos);
}

function salida(
  m,
  trabajo,
  lista,
  ops,
  puestos,
  { rpm = 3500, boton = 'embrague', antilag = false, velocidad = 20 },
) {
  if (!(rpm >= 2000 && rpm <= 5000))
    throw new MapaError('Elige entre 2.000 y 5.000 rpm para la salida lanzada.');
  if (!(velocidad >= 5 && velocidad <= 60))
    throw new MapaError('La salida lanzada se apaga entre 5 y 60 km/h.');
  if (!['embrague', 'volante'].includes(boton))
    throw new MapaError('Elige cómo se activa la salida lanzada.');
  aplicarParche(m, trabajo, lista, 'salida', puestos);
  const fijar = (nombre, valor) => {
    const t = ops.xdf.tablas.get(nombre);
    const ini = CAL[m.familia].inicio;
    if (!t || t.bytes !== 1 || t.dir < ini || t.dir >= ini + CAL[m.familia].largo)
      throw new MapaError(
        'La lista de opciones de MS4X no trae ' + nombre + '. Búscale una versión nueva.',
      );
    escribir(trabajo.b, t, t.dir, aCrudo(t, valor));
  };
  fijar('c_conf_lc', boton === 'volante' ? 2 : 1);
  fijar('c_n_max_lc', rpm);
  fijar('c_vs_max_lc', velocidad);
  fijar('c_conf_ral', antilag ? 1 : 0);
  return {
    opcion: 'salida',
    titulo: 'Salida lanzada a ' + Math.round(rpm / 32) * 32 + ' rpm',
    texto:
      'Con el embrague pisado y el pedal a fondo, el motor se queda en esas vueltas. ' +
      (boton === 'volante' ? 'Solo funciona con el control de velocidad encendido. ' : '') +
      'Se apaga al pasar de ' +
      velocidad +
      ' km/h.' +
      (antilag ? ' Anti-lag: mantén «–» en el volante con el pedal pisado.' : ''),
    avisos: [
      'Solo con cambio manual y en circuito. Embrague, transmisión y catalizador sufren mucho.',
      ...(antilag
        ? ['El anti-lag solo sirve con turbo. En un motor atmosférico solo calienta el escape.']
        : []),
    ],
  };
}

/* ---------- Construir el archivo ---------- */
function construir(m, def, ops, pedido = {}, extras = {}) {
  if (!pedido || typeof pedido !== 'object' || Array.isArray(pedido))
    throw new MapaError('Pedido no válido.');
  const sobra = Object.keys(pedido).find(
    (k) => !['rendimiento', 'mejoras', 'petardeo', 'salida', 'opciones', 'casillas'].includes(k),
  );
  if (sobra) throw new MapaError('No entiendo «' + sobra + '» en el pedido.');
  const lista = catalogo(m, ops);
  const trabajo = crearTrabajo(m, def);
  const partes = [],
    puestos = new Map();
  const objetivos = pedido.rendimiento ?? [];
  if (
    !Array.isArray(objetivos) ||
    objetivos.some((o) => !Object.hasOwn(OBJETIVOS, o)) ||
    new Set(objetivos).size !== objetivos.length
  )
    throw new MapaError('Objetivos de rendimiento: ' + Object.keys(OBJETIVOS).join(', ') + '.');
  // Casillas a mano o de la IA: van primero y con tope, para que el resto las tenga en cuenta.
  if (pedido.casillas !== undefined) {
    if (!Array.isArray(pedido.casillas) || !pedido.casillas.length || pedido.casillas.length > 600)
      throw new MapaError('Indica de 1 a 600 casillas.');
    for (const c of pedido.casillas) trabajo.fijar(String(c?.tabla), c?.fila, c?.columna, c?.valor);
    partes.push({
      opcion: 'casillas',
      titulo: 'Cambios a mano',
      texto:
        pedido.casillas.length === 1
          ? 'Una casilla.'
          : pedido.casillas.length + ' casillas, una a una.',
      avisos: avisosCasillas(m, def, trabajo),
    });
  }
  for (const o of Object.keys(OBJETIVOS))
    if (objetivos.includes(o)) partes.push(rendimiento(m, def, trabajo, o, extras));
  const mejoras = pedido.mejoras ?? [];
  if (!Array.isArray(mejoras) || new Set(mejoras).size !== mejoras.length)
    throw new MapaError('Lista de mejoras de MS4X no válida.');
  for (const id of mejoras) partes.push(aplicarMejora(m, trabajo, String(id)));
  if (pedido.petardeo) {
    if (pedido.petardeo.boton === 'volante') aplicarParche(m, trabajo, lista, 'volante', puestos);
    partes.push(petardeo(m, def, trabajo, pedido.petardeo));
  }
  if (pedido.salida) partes.push(salida(m, trabajo, lista, ops, puestos, pedido.salida));
  if (pedido.opciones !== undefined) {
    if (!Array.isArray(pedido.opciones)) throw new MapaError('Lista de opciones no válida.');
    for (const id of pedido.opciones) {
      const o = lista.find((x) => x.id === id && !x.interna);
      if (!o) throw new MapaError('No hay una opción «' + id + '» para esta centralita.', 404);
      aplicarParche(m, trabajo, lista, id, puestos);
      partes.push({ opcion: id, titulo: o.titulo, texto: o.explicacion, avisos: [] });
    }
  }
  if (!partes.length) throw new MapaError('Elige al menos una cosa.');
  const ini = m.inicio,
    fin = m.inicio + m.largo;
  const tocaPrograma =
    m.completo &&
    !(
      trabajo.b.subarray(0, ini).equals(m.bytes.subarray(0, ini)) &&
      trabajo.b.subarray(fin).equals(m.bytes.subarray(fin))
    );
  const iguales = trabajo.b.equals(m.bytes);
  const sumas = iguales
    ? { correctas: verificar(m).correcta, texto: 'No hay cambios.' }
    : cerrarSumas(m, trabajo.b, tocaPrograma);
  const conAvance = partes.some((p) => p.avanceMaximo > 0);
  let distintos = 0;
  for (let i = 0; i < trabajo.b.length; i++) if (trabajo.b[i] !== m.bytes[i]) distintos++;
  return {
    bytes: trabajo.b,
    iguales,
    partes,
    sumas,
    tocaPrograma,
    bytesDistintos: distintos,
    tablas: [...trabajo.cambios].map(([tabla, s]) => ({
      tabla,
      titulo: ficha(tabla).titulo,
      casillas: s.size,
    })),
    avisos: [
      ...new Set([
        ...(conAvance
          ? ['Usa siempre gasolina 98. El mapa de protección contra el picado queda de serie.']
          : []),
        ...partes.flatMap((p) => p.avisos ?? []),
        ...(conAvance
          ? ['Las cifras son un cálculo con las tablas de tu centralita, no una medida.']
          : []),
      ]),
    ],
  };
}
function avisosCasillas(m, def, trabajo) {
  const avisos = [];
  const actual = trabajo.vista.leer(IGA98),
    optimo = trabajo.vista.leer(OPTIMO);
  if (trabajo.cambios.has(IGA98) && actual?.y && optimo?.y)
    for (const k of trabajo.cambios.get(IGA98)) {
      const i = Math.floor(k / actual.t.columnas),
        j = k % actual.t.columnas;
      if (actual.z[i][j] > interpolar2(optimo, actual.y.valores[i], actual.x.valores[j]) + 0.4) {
        avisos.push(
          'Hay casillas con más avance que el óptimo de BMW: no dan más par y acercan el picado.',
        );
        break;
      }
    }
  if ([...trabajo.cambios.keys()].some((n) => ficha(n).grupo === 'mezcla'))
    avisos.push('Has cambiado la mezcla. No aceleres a fondo sin una sonda de banda ancha.');
  if ([...trabajo.cambios.keys()].some((n) => ficha(n).grupo === 'limites'))
    avisos.push(
      'Has cambiado un límite. Muelles y bielas de serie no están hechos para más vueltas.',
    );
  return avisos;
}
function comparar(m, def, b, nombre) {
  const antes = mostrar(m, def, nombre),
    despues = mostrar(m, def, nombre, b);
  return { ...antes, propuesta: despues.valores };
}
function resumen(m) {
  const { bytes, inicio, largo, ...r } = m;
  return { ...r, suma: verificar(m) };
}

module.exports = {
  abrir,
  resumen,
  listar,
  mostrar,
  comparar,
  construir,
  crearTrabajo,
  opciones,
  verificar,
  OBJETIVOS,
  MEJORAS,
  NIVELES,
  BOTONES,
  GRUPOS,
  CAL,
  MapaError,
};
