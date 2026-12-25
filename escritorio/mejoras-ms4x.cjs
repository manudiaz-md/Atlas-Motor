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
const FRESCO = 95;
/* Escribe el mismo valor en todas las casillas de una tabla; si la tabla no existe, no hace nada. */
function poner(trabajo, nombre, valor) {
  const r = trabajo.vista.leer(nombre);
  let n = 0;
  r?.z.forEach((f, i) => f.forEach((_, j) => (n += trabajo.fijar(nombre, i, j, valor) ? 1 : 0)));
  return n;
}
const MEJORAS = Object.freeze({
  disa: {
    titulo: 'Más arriba con la DISA',
    resumen:
      'De serie, la válvula DISA se cierra a fondo cerca de las 6.000 rpm y, según MS4X, le quita aire al motor. Así se queda abierta, como BMW hizo después en el M54.',
    uso: 'calle',
    motores: ['M52TUB25', 'M52TUB28'],
    para: 'el 2.5 y el 2.8 M52TU',
    recomendada: () => true,
    fuente: WIKI + 'M52TUB25_Tuning',
    avisos: [
      'La DISA solo cambia a fondo y arriba del todo. MS4X no publica cuántos caballos da: graba una tirada antes y otra después.',
    ],
    aplicar(trabajo) {
      const r = trabajo.vista.linea(DISA);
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
    resumen:
      'La centralita frena a propósito lo rápido que abre y cierra la mariposa. Esto quita ese filtro: el motor sigue al pie y cae antes al pisar el embrague.',
    uso: 'calle',
    familias: ['MS43'],
    para: 'la MS43, que lleva acelerador electrónico',
    recomendada: (motor) => motor?.codigo === 'M54B30',
    fuente: WIKI + 'Siemens_MS43#Drivers_Wish_Input_Correction',
    avisos: ['Sin ese filtro el coche es más brusco en ciudad y a punta de gas.'],
    aplicar: (t) =>
      poner(t, 'c_pvs_cor_max_rpl', 0) +
      poner(t, 'id_tps_req_ltc_gear_mt__gear', 0) +
      poner(t, 'id_tps_req_ltc_gear_at__gear', 0) +
      poner(t, 'lc_dhp_ltc', 1),
  },
  'corte-agil': {
    titulo: 'Corte de gasolina más ágil',
    resumen:
      'Al soltar el pedal usa el modo rápido para cortar y volver a dar gasolina. El 3.0 ya lo trae de serie.',
    uso: 'calle',
    familias: ['MS43'],
    para: 'la MS43',
    fuente: WIKI + 'Siemens_MS43#Switches',
    aplicar: (t) => poner(t, 'c_conf_n_hys_puc', 1) + poner(t, 'c_conf_n_hys_puc_dri', 1),
  },
  'sin-suavizado': {
    titulo: 'Encendido sin suavizar',
    resumen:
      'Al dar gas de golpe, la centralita retrasa el encendido un momento para que no dé tirones. Esto lo desactiva.',
    uso: 'calle',
    fuente: WIKI + 'Siemens_MS43#Anti-Jerk',
    avisos: ['Sin el suavizado del encendido notarás más tirones al pisar y soltar.'],
    aplicar: (t) => poner(t, 'c_tco_min_aj', 142.5),
  },
  'motor-fresco': {
    titulo: 'Motor más fresco en ciudad',
    resumen:
      'De serie busca 102 °C circulando tranquilo. Lo baja a ' +
      FRESCO +
      ' °C con el termostato electrónico. A fondo ya va más frío y no cambia.',
    uso: 'calle',
    fuente: WIKI + 'Siemens_MS43#Engine_Coolant_Temperature_Control',
    avisos: [
      'Los ' +
        FRESCO +
        ' °C los elige TITÁN. MS4X avisa de que el 3.0 puede perder fuerza si se baja demasiado.',
      'Si el termostato está agarrotado, el mapa no lo arregla.',
    ],
    aplicar(trabajo) {
      let n = 0;
      for (const nombre of [
        'id_tco_sp_ect__n__maf_sub',
        'id_tco_sp_ect_acin__n__maf_sub',
        'c_tco_sp_toil_min',
      ])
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
    resumen: 'El limitador entra y sale más rápido. Las vueltas máximas no cambian.',
    uso: 'circuito',
    fuente: WIKI + 'Siemens_MS43#Engine_Speed_Limiter',
    avisos: ['El corte seco castiga más la transmisión. Solo para circuito.'],
    aplicar: (t) => poner(t, 'c_n_max_hys', 0) + poner(t, 'c_n_max_hys_max', 32),
  },
  'sin-limite-velocidad': {
    titulo: 'Sin límite de velocidad',
    resumen: 'Quita el tope de velocidad de la centralita. El de aceite caliente se queda.',
    uso: 'circuito',
    fuente: WIKI + 'Siemens_MS43#Vehicle_Speed_Limiter',
    avisos: ['Sin límite de velocidad: solo en circuito y con neumáticos para esa velocidad.'],
    aplicar: (t) => poner(t, 'c_n_min_vs_max', 8160),
  },
});

const vale = (o, familia, motor) =>
  (!o.familias || o.familias.includes(familia)) &&
  (!o.motores || o.motores.includes(motor?.codigo));
function aplicarMejora(m, trabajo, id) {
  const o = Object.hasOwn(MEJORAS, id) && MEJORAS[id];
  if (!o) throw new MapaError('Mejoras de MS4X: ' + Object.keys(MEJORAS).join(', ') + '.');
  if (!vale(o, m.familia, motorDe(trabajo.vista)))
    throw new MapaError('«' + o.titulo + '» es solo para ' + o.para + '.');
  const casillas = o.aplicar(trabajo);
  return {
    opcion: id,
    titulo: o.titulo,
    casillas,
    texto: casillas ? o.resumen : 'Tu mapa ya lo lleva.',
    avisos: casillas ? (o.avisos ?? []) : [],
  };
}

/* Opciones de programa que ayudan a afinar cualquier motor, aunque sea de serie. */
const PARA_MEDIR = ['aviso-picado', 'registro', 'registro-rapido'];
const RECOMENDADA = { MS43: '430069', MS42: '0110C6' };
/* Mira el mapa abierto y dice, una a una, qué mejoras de MS4X le sirven, cuáles ya lleva y cuáles no. */
function proponerMejoras({ m, crearTrabajo, opciones, vanos }) {
  const motor = motorDe(crearTrabajo().vista);
  const lista = Object.entries(MEJORAS).map(([id, o]) => {
    const base = {
      id,
      titulo: o.titulo,
      resumen: o.resumen,
      uso: o.uso,
      fuente: o.fuente,
      avisos: o.avisos ?? [],
      pedir: { mejoras: [id] },
    };
    if (!vale(o, m.familia, motor))
      return { ...base, estado: 'no', motivo: 'Es para ' + o.para + '.' };
    if (!o.aplicar(crearTrabajo())) return { ...base, estado: 'puesta' };
    return { ...base, estado: o.recomendada?.(motor) ? 'recomendada' : 'opcional' };
  });
  // El ajuste de VANOS de MS4X ya es un objetivo de rendimiento: aquí se propone el mismo.
  const v = {
    id: 'vanos',
    titulo: 'Medios con VANOS',
    resumen: 'Mueve los dos árboles a medio gas para ganar algo sobre las 4.000 rpm.',
    uso: 'calle',
    fuente: WIKI + 'Siemens_MS43#VANOS_Tweak_for_little_extra_midrange_power',
    avisos: ['MS4X lo hizo para el 3.0 con admisión y escape de serie.'],
    pedir: { rendimiento: ['vanos'] },
  };
  if (motor?.codigo !== 'M54B30') lista.push({ ...v, estado: 'no', motivo: 'Es para el 3.0 M54.' });
  else if (vanos === null)
    lista.push({ ...v, estado: 'no', motivo: 'Falta traerlo de MS4X. Conéctate a internet.' });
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
      avisos: [],
      pedir: { opciones: [id] },
      estado: o.puesta ? 'puesta' : o.disponible ? 'recomendada' : 'no',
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
    fuera:
      'MS4X también explica cómo anular el catalizador, el aire secundario, el inmovilizador y las protecciones del motor. TITÁN no lo propone.',
  };
}

module.exports = { MEJORAS, aplicarMejora, proponerMejoras, motorDe };
