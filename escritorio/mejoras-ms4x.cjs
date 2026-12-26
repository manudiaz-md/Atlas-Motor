'use strict';
/* Mejoras que MS4X explica en su página (ms4x.net, GPL-3), llevadas a las tablas del mapa abierto.
   Solo cambian datos de calibración sobre una copia. Lo que quita anticontaminación, inmovilizador
   o protecciones del motor no está aquí a propósito. */
const { MapaError } = require('./ms4x.cjs');

/* Cada motor lleva sus propios puntos de vueltas en la tabla de la DISA. Comprobado contra los 34
   mapas de serie que publica MS4X. */
const HUELLAS = Object.freeze({
  '800,1200,1600,2400,3200,4000,4050,5940': ['M54B30', '3.0 M54'],
  '800,1100,1650,2150,2400,4120,5500,6100': ['M54B25', '2.5 M54'],
  '800,1600,2400,3000,3800,4100,5000,6100': ['20-22', '2.0 o 2.2'],
  '800,1200,1600,2400,3200,3900,4200,5940': ['M52TUB28', '2.8 M52TU'],
  '800,1100,1650,2150,2400,4010,5500,6100': ['M52TUB25', '2.5 M52TU'],
});
const DISA = 'id_vim_fl__n_vim';
function motorDe(vista) {
  const eje = vista.linea(DISA)?.eje;
  const h = eje && HUELLAS[eje.map(Math.round).join(',')];
  return h ? { codigo: h[0], titulo: h[1] } : null;
}

const WIKI = 'https://www.ms4x.net/index.php?title=';
/* Cada familia tiene su página. Un «#» delante quiere decir «el mismo apartado en la de este mapa». */
const paginaDe = (o, familia) =>
  WIKI + (o.pagina[0] === '#' ? 'Siemens_' + familia : '') + o.pagina;
const mismas = (a, b) => a?.length === b?.length && !!a?.every((v, i) => v === b[i]);
const FRESCO = 95;
/* Escribe el mismo valor en todas las casillas de una tabla; si la tabla no existe, no hace nada. */
function poner(trabajo, nombre, valor) {
  const r = trabajo.vista.leer(nombre);
  let n = 0;
  r?.z.forEach((f, i) => f.forEach((_, j) => (n += trabajo.fijar(nombre, i, j, valor) ? 1 : 0)));
  return n;
}
/* «tablas»: sin ellas la mejora quedaría a medias y no se ofrece; una lista dentro quiere decir
   «al menos una de estas». «sueltas»: pueden faltar en alguna versión, y se avisa. */
const MEJORAS = Object.freeze({
  disa: {
    tablas: [DISA],
    titulo: 'Más arriba con la DISA',
    resumen:
      'De serie, la válvula DISA se cierra a fondo cerca de las 6.000 rpm y, según MS4X, le quita aire al motor. Así se queda abierta, como BMW hizo después en el M54.',
    uso: 'calle',
    motores: ['M52TUB25', 'M52TUB28'],
    para: 'el 2.5 y el 2.8 M52TU',
    recomendada: (motor) => motor?.codigo === 'M52TUB25',
    pagina: 'M52TUB25_Tuning',
    avisos: (motor) => [
      'La DISA solo cambia a fondo y arriba del todo. MS4X no publica cuántos caballos da: graba una tirada antes y otra después.',
      'TITÁN cambia solo la tabla a fondo. MS4X copia también la de medio gas.',
      ...(motor?.codigo === 'M52TUB28'
        ? ['Del 2.8, MS4X solo dice que le pasa lo mismo. El cambio lo deduce TITÁN.']
        : []),
    ],
    aplicar(trabajo) {
      const r = trabajo.vista.linea(DISA);
      if (!mismas(r?.eje, trabajo.original.linea(DISA)?.eje))
        throw new MapaError(
          'Has cambiado a mano las vueltas de la tabla de la DISA. Quita ese cambio o esta mejora.',
        );
      let n = 0;
      r?.eje?.forEach((rpm, k) => {
        if (rpm >= 5000)
          n += trabajo.fijar(DISA, r.t.filas > 1 ? k : 0, r.t.filas > 1 ? 0 : k, 0) ? 1 : 0;
      });
      return n;
    },
  },
  'pedal-directo': {
    titulo: 'Pedal sin retardo',
    tablas: ['c_pvs_cor_max_rpl', ['id_tps_req_ltc_gear_mt__gear', 'id_tps_req_ltc_gear_at__gear']],
    // La 430037 no la tiene.
    sueltas: {
      lc_dhp_ltc: 'Tu versión no trae el ajuste del embrague: esa parte se queda como está.',
    },
    resumen:
      'Quita el límite al abrir y al cerrar la mariposa, y el amortiguado con el embrague pisado. Al soltar gas sin pisar el embrague queda algo de suavizado.',
    uso: 'calle',
    familias: ['MS43'],
    para: 'la MS43, que lleva acelerador electrónico',
    recomendada: (motor) => motor?.codigo === 'M54B30',
    pagina: '#Drivers_Wish_Input_Correction',
    avisos: () => [
      'Con cambio automático puede dar golpes de transmisión.',
      'El coche es más brusco en ciudad y a punta de gas.',
    ],
    aplicar: (t) =>
      poner(t, 'c_pvs_cor_max_rpl', 0) +
      poner(t, 'id_tps_req_ltc_gear_mt__gear', 0) +
      poner(t, 'id_tps_req_ltc_gear_at__gear', 0) +
      poner(t, 'lc_dhp_ltc', 1),
  },
  'corte-agil': {
    titulo: 'Corte de gasolina más ágil',
    tablas: [['c_conf_n_hys_puc', 'c_conf_n_hys_puc_dri']],
    // Lo del 3.0, comprobado en los diez mapas de serie del M54B30 que publica MS4X.
    resumen:
      'Al soltar el pedal usa el modo rápido para cortar y volver a dar gasolina. Puede notarse más el corte y la vuelta de gasolina. El 3.0 ya lo trae de serie.',
    uso: 'calle',
    familias: ['MS43'],
    para: 'la MS43',
    pagina: '#Switches',
    aplicar: (t) => poner(t, 'c_conf_n_hys_puc', 1) + poner(t, 'c_conf_n_hys_puc_dri', 1),
  },
  'sin-suavizado': {
    titulo: 'Encendido sin suavizar',
    tablas: ['c_tco_min_aj'],
    resumen:
      'Al mover el gas de golpe, la centralita retrasa el encendido un momento para que no dé tirones. Esto lo desactiva.',
    uso: 'calle',
    pagina: '#Anti-Jerk',
    avisos: () => ['Sin el suavizado del encendido notarás más tirones al pisar y soltar.'],
    aplicar: (t) => poner(t, 'c_tco_min_aj', 142.5),
  },
  'motor-fresco': {
    titulo: 'Motor más fresco en ciudad',
    tablas: ['id_tco_sp_ect__n__maf_sub', 'id_tco_sp_ect_acin__n__maf_sub'],
    // La escala va de 0,75 en 0,75: se graba 94,5.
    resumen:
      'De serie busca 102 °C circulando tranquilo. Lo baja a unos ' +
      FRESCO +
      ' °C con el termostato electrónico. No cambia a fondo, que ya va más frío, ni mientras entra en calor.',
    uso: 'calle',
    pagina: '#Engine_Coolant_Temperature_Control',
    avisos: () => [
      'Los ' +
        FRESCO +
        ' °C los elige TITÁN. MS4X avisa de que el 3.0 puede perder fuerza si se baja demasiado.',
      'Si el termostato está agarrotado, el mapa no lo arregla.',
    ],
    aplicar(trabajo) {
      let n = 0;
      for (const nombre of this.tablas)
        trabajo.vista
          .leer(nombre)
          ?.z.forEach((f, i) =>
            f.forEach(
              (v, j) =>
                (n += v > FRESCO && trabajo.fijar(nombre, i, j, FRESCO, Math.floor) ? 1 : 0),
            ),
          );
      return n;
    },
  },
  'corte-seco': {
    titulo: 'Corte de vueltas seco',
    tablas: ['c_n_max_hys', 'c_n_max_hys_max'],
    resumen: 'Tras cortar, vuelve a dar gasolina casi al momento. Las vueltas máximas no cambian.',
    uso: 'circuito',
    pagina: '#Engine_Speed_Limiter',
    avisos: (_, familia) => [
      'El corte seco castiga más la transmisión. Solo para circuito.',
      ...(familia === 'MS42'
        ? ['MS4X solo publica esta receta para la MS43. En la MS42 la deduce TITÁN.']
        : []),
    ],
    aplicar: (t) => poner(t, 'c_n_max_hys', 0) + poner(t, 'c_n_max_hys_max', 32),
  },
  'sin-limite-velocidad': {
    titulo: 'Sin límite de velocidad',
    tablas: ['c_n_min_vs_max'],
    resumen: 'Quita el tope de velocidad de la centralita.',
    uso: 'circuito',
    pagina: '#Vehicle_Speed_Limiter',
    avisos: () => [
      'Sin límite de velocidad: solo en circuito y con neumáticos para esa velocidad.',
      'Puede anular también el límite por aceite caliente.',
    ],
    aplicar: (t) => poner(t, 'c_n_min_vs_max', 8160),
  },
});

const vale = (o, familia, motor) =>
  (!o.familias || o.familias.includes(familia)) &&
  (!o.motores || o.motores.includes(motor?.codigo));
/* Por qué no se puede poner en este mapa, o null. El motor sale siempre del mapa original. */
function impedimento(o, m, motor, vista) {
  if (!vale(o, m.familia, motor))
    return o.motores && !motor
      ? 'TITÁN no reconoce el motor de este mapa. Es solo para ' + o.para + '.'
      : 'Es solo para ' + o.para + '.';
  const faltan = o.tablas.filter((t) => ![t].flat().some((n) => vista.leer(n)));
  return faltan.length
    ? 'A este mapa le falta lo que necesita: ' +
        faltan.map((t) => [t].flat().join(' o ')).join(', ') +
        '.'
    : null;
}
const avisosDe = (o, m, motor, vista) => [
  ...(o.avisos?.(motor, m.familia) ?? []),
  ...Object.entries(o.sueltas ?? {}).flatMap(([n, aviso]) => (vista.leer(n) ? [] : [aviso])),
];
function aplicarMejora(m, trabajo, id) {
  const o = Object.hasOwn(MEJORAS, id) && MEJORAS[id];
  if (!o) throw new MapaError('Mejoras de MS4X: ' + Object.keys(MEJORAS).join(', ') + '.');
  const motor = motorDe(trabajo.original);
  const no = impedimento(o, m, motor, trabajo.original);
  if (no) throw new MapaError('«' + o.titulo + '» no se puede poner. ' + no);
  const casillas = o.aplicar(trabajo);
  return {
    opcion: id,
    titulo: o.titulo,
    casillas,
    texto: casillas ? o.resumen : 'Tu mapa ya lo lleva.',
    avisos: casillas ? avisosDe(o, m, motor, trabajo.original) : [],
  };
}

/* ---------- Piezas cambiadas ---------- */
const PIEZAS = Object.freeze({
  admision: ['serie', 'm54b30'],
  caudalimetro: ['serie', 'm54b30', 'no se'],
  inyectores: ['serie', 'otros', 'no se'],
});
function leerPiezas(piezas) {
  const p = { admision: 'serie', caudalimetro: 'no se', inyectores: 'no se' };
  if (piezas === undefined || piezas === null) return p;
  if (typeof piezas !== 'object' || Array.isArray(piezas))
    throw new MapaError('Piezas no válidas.');
  for (const [k, v] of Object.entries(piezas)) {
    if (!Object.hasOwn(PIEZAS, k)) throw new MapaError('No conozco la pieza «' + k + '».');
    if (!PIEZAS[k].includes(v))
      throw new MapaError('Para «' + k + '» vale: ' + PIEZAS[k].join(', ') + '.');
    p[k] = v;
  }
  return p;
}
const llevaGuia = (m, motor) => m.familia === 'MS42' && motor?.codigo === 'M52TUB25';
const ANTES_DE_ALTOS =
  'Con la admisión del M54B30, antes de pedir «Más altos» hacen falta tiradas sin picado y la mezcla comprobada.';
/* Por qué hay que parar con estas piezas. Vacío si se puede seguir. */
const paradas = (p) => [
  ...(p.caudalimetro === 'm54b30'
    ? [
        'Con el caudalímetro del 330 hay que copiar su curva completa a id_maf_tab. La tabla id_maf_tab__v_maf_1__v_maf_2 es la misma, vista de otra forma. Hasta entonces no prepares nada más.',
      ]
    : []),
  ...(p.inyectores === 'otros'
    ? [
        'Con otros inyectores, para aquí: sin sus datos de caudal y de tiempo muerto no se puede ajustar la mezcla.',
      ]
    : []),
];
/* Cómo adaptar el mapa a la admisión del M54B30. Es una guía: no cambia ni promete nada. */
function guiaAdmision(m, motor, p) {
  if (p.admision !== 'm54b30' || !llevaGuia(m, motor)) return null;
  const parar = paradas(p);
  const pasos = [
    [
      'Salud del motor',
      'Sin averías, sin fugas de aire en la admisión nueva y con las sondas lambda trabajando bien.',
      ['Lectura de averías', 'Prueba de fugas de aire', 'Gasolina 98'],
    ],
    [
      'Más arriba con la DISA',
      'Es lo único que se puede poner sin medir. MS4X publica el cambio con la admisión del M54B25; para la del B30 se deduce.',
      ['La mejora «Más arriba con la DISA»'],
      { mejoras: ['disa'] },
    ],
    [
      'Registro ampliado y rápido',
      'Hacen falta para ver el encendido de cada cilindro, el aire y las sondas en las tiradas.',
      [
        'Lectura entera de la centralita (512 KB)',
        'MS4X Flasher, que corrige la suma del programa',
      ],
      { opciones: ['registro', 'registro-rapido'] },
    ],
    [
      'Tiradas de referencia',
      'Haz 4 o 5 tiradas iguales, en la misma marcha y con el motor caliente. Con ellas se compara todo lo demás.',
      ['Circuito cerrado o banco', 'Registro guardado de cada tirada'],
    ],
    [
      'DISA fija, larga y corta',
      'Repite las tiradas con la DISA siempre en conducto largo y después siempre en corto. Donde se cruzan las dos curvas, ahí debe cambiar.',
      ['Dos mapas de prueba con id_vim_fl__n_vim fija', 'Tiradas de cada uno'],
    ],
    [
      'Mezcla a medio gas',
      'Corrige ip_ti_tco_2_pl_ivvt_1__n__maf y ip_ti_tco_2_pl_ivvt_2__n__maf con lo que añaden o quitan los integradores de las sondas.',
      ['Registro con los integradores lambda de las dos bancadas'],
    ],
    [
      'Mezcla a plena carga',
      'Toca ip_ti_fl__n solo si mides la mezcla con banda ancha. Las sondas de serie no sirven para esto.',
      ['Sonda de banda ancha'],
    ],
    [
      'VANOS',
      'Mueve los árboles de 2 en 2 o de 3 en 3 grados y quédate con lo que dé más par.',
      ['Mejor en banco', 'Mezcla ya comprobada'],
    ],
    [
      'Encendido',
      'Sube de 0,75 en 0,75 o de 1 en 1 grado. Si aparece picado, vuelve atrás.',
      ['Vigilar el picado', 'Gasolina 98', 'Mezcla ya comprobada'],
    ],
  ].map(([titulo, texto, haceFalta, pedir], i) => ({
    paso: i + 1,
    titulo,
    texto,
    haceFalta,
    // Con una parada pendiente solo queda mirar cómo está el motor.
    bloqueado: i > 0 && parar.length > 0,
    ...(pedir ? { pedir } : {}),
  }));
  return {
    id: 'admision-m54b30',
    titulo: 'Admisión M54B30 en el 2.5 M52TU',
    resumen: 'Es una guía. TITÁN no añade nada a tu propuesta.',
    ganancia:
      'En la única prueba parecida, 6-8 CV por encima de 4.000 rpm, sin más par. No es una promesa.',
    parar,
    pasos,
    avisos: [
      ...(p.caudalimetro === 'no se'
        ? ['Mira qué caudalímetro llevas antes de empezar: si es el del 330, cambia todo lo demás.']
        : []),
      ...(p.inyectores === 'no se'
        ? ['Mira qué inyectores llevas antes de empezar: si no son los de serie, hay que parar.']
        : []),
      'Mantén la mariposa con cable del M52TU, con placa adaptadora.',
      'Usa la DISA del B30.',
      'No copies mapas de una MS43 ni el ajuste «Medios con VANOS»: son de otra centralita y otro motor.',
      'En España es una reforma (códigos 2.1 y 2.9). Consulta antes con tu ITV.',
    ],
    avisosObjetivos: { altos: ANTES_DE_ALTOS },
    fuentes: [WIKI + 'M52TUB25_Tuning', WIKI + 'Siemens_MS42'],
  };
}
/* Lo que hay que saber de un pedido concreto con esas piezas. */
function avisosPiezas(m, original, piezas, pedido) {
  const p = leerPiezas(piezas);
  if (p.admision !== 'm54b30' || !llevaGuia(m, motorDe(original))) return [];
  return [...paradas(p), ...(pedido?.rendimiento?.includes('altos') ? [ANTES_DE_ALTOS] : [])];
}

/* Opciones de programa que ayudan a afinar cualquier motor, aunque sea de serie. */
const PARA_MEDIR = ['aviso-picado', 'registro', 'registro-rapido'];
const AVISOS_MEDIR = {
  MS42: [
    'Cambia el programa de la centralita, no solo los mapas.',
    'La suma del programa la corrige MS4X Flasher al grabar, no TITÁN.',
  ],
  MS43: ['Cambia el programa de la centralita, no solo los mapas. TITÁN corrige sus sumas.'],
};
const RECOMENDADA = { MS43: '430069', MS42: '0110C6' };
/* Mira el mapa abierto y dice, una a una, qué mejoras de MS4X le sirven, cuáles ya lleva y cuáles no.
   «vanos»: true si el ajuste cambiaría algo, false si ya está o el motivo por el que no se puede. */
function proponerMejoras({ m, crearTrabajo, opciones, vanos, piezas }) {
  const elegidas = leerPiezas(piezas);
  const { original } = crearTrabajo();
  const motor = motorDe(original);
  const lista = Object.entries(MEJORAS).map(([id, o]) => {
    const base = {
      id,
      titulo: o.titulo,
      resumen: o.resumen,
      uso: o.uso,
      fuente: paginaDe(o, m.familia),
      avisos: avisosDe(o, m, motor, original),
      pedir: { mejoras: [id] },
    };
    const motivo = impedimento(o, m, motor, original);
    if (motivo) return { ...base, avisos: [], estado: 'no', motivo };
    if (!o.aplicar(crearTrabajo())) return { ...base, estado: 'puesta' };
    return { ...base, estado: o.recomendada?.(motor) ? 'recomendada' : 'opcional' };
  });
  // El ajuste de VANOS de MS4X ya es un objetivo de rendimiento: aquí se propone el mismo.
  const v = {
    id: 'vanos',
    titulo: 'Medios con VANOS',
    resumen: 'Mueve los dos árboles a medio gas para ganar algo de fuerza en medios.',
    uso: 'calle',
    fuente: WIKI + 'Siemens_MS43#VANOS_Tweak_for_little_extra_midrange_power',
    avisos: ['Solo si admisión y escape son de serie.'],
    pedir: { rendimiento: ['vanos'] },
  };
  const sinVanos = !motor
    ? 'TITÁN no reconoce el motor de este mapa. Es solo para el 3.0 M54.'
    : motor.codigo !== 'M54B30'
      ? 'Es solo para el 3.0 M54.'
      : typeof vanos === 'boolean'
        ? null
        : vanos || 'No se ha podido comprobar el ajuste de MS4X.';
  if (sinVanos) lista.push({ ...v, estado: 'no', motivo: sinVanos });
  else lista.unshift({ ...v, estado: vanos ? 'recomendada' : 'puesta' });
  for (const id of PARA_MEDIR) {
    const o = opciones.find((x) => x.id === id);
    if (!o) continue;
    lista.push({
      id,
      titulo: o.titulo,
      resumen: o.explicacion,
      uso: 'medir',
      fuente: WIKI + 'TunerPro_' + m.familia + '_Community_Patchlist',
      avisos: AVISOS_MEDIR[m.familia],
      pedir: { opciones: [id] },
      // En la MS42 TITÁN no puede cerrar la suma del programa: que las elija quien sepa grabarlas.
      estado: o.puesta
        ? 'puesta'
        : !o.disponible
          ? 'no'
          : m.familia === 'MS42'
            ? 'opcional'
            : 'recomendada',
      ...(o.motivo && !o.puesta ? { motivo: o.motivo } : {}),
    });
  }
  const buena = RECOMENDADA[m.familia];
  return {
    motor,
    version: {
      actual: m.version,
      recomendada: buena,
      alDia: m.version === buena,
      texto:
        m.version === buena
          ? 'Tu centralita lleva la versión con la que trabaja MS4X.'
          : 'MS4X trabaja sobre la ' +
            buena +
            ' y la tuya es la ' +
            m.version +
            '. Las mejoras de mapa sirven igual; para sus opciones de programa hay que actualizarla antes con MS4X Flasher.',
    },
    mejoras: lista,
    // Si se puede contestar «qué lleva tu motor» en este mapa, y la guía que sale de la respuesta.
    admitePiezas: llevaGuia(m, motor),
    piezas: elegidas,
    guia: guiaAdmision(m, motor, elegidas),
    fuera:
      'MS4X también explica cómo anular el catalizador, el aire secundario, el inmovilizador y las protecciones del motor. TITÁN no lo propone.',
  };
}

module.exports = {
  MEJORAS,
  PIEZAS,
  aplicarMejora,
  proponerMejoras,
  avisosPiezas,
  leerPiezas,
  motorDe,
};
