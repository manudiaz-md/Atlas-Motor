'use strict';
/* Probar componentes: lo que en INPA son las «Ansteuerungen», en castellano.
   Cada prueba mueve una sola cosa unos segundos y después devuelve el control al módulo. */
const { trabajosDe, ficherosDe, comprobar, TrabajoError } = require('./trabajos-prg.cjs');
const { motivoSinDatos } = require('./lsz-lectura.cjs');

const SEGUNDOS = 4;
const PARADO = 'Con el contacto puesto y el motor parado.';
const MARCHA = 'Con el motor en marcha, el coche en punto muerto y el freno de mano puesto.';
const DEDOS = 'Aparta las manos: se mueve de verdad.';
const encender = (args) => [{ id: 'si', nombre: 'Activar', args }];
const porcentajes = (valores, cola = '') =>
  valores.map((v) => ({ id: String(v), nombre: v + ' %', args: v + cola }));
const grados = [20, 50, 80].map((v) => ({ id: String(v), nombre: v + '° de aguja', valor: v }));

const cilindro = (n) => [
  {
    id: 'inyector-' + n,
    grupo: 'Inyectores',
    titulo: 'Inyector ' + n + ': que suene',
    aviso: PARADO + ' Se oye un chasquido si funciona.',
    trabajo: 'STEUERN_EV_' + n,
  },
  {
    id: 'cilindro-' + n,
    grupo: 'Cortar un cilindro',
    titulo: 'Cortar el cilindro ' + n,
    aviso: MARCHA + ' Si al cortarlo el motor no cambia, ese cilindro no trabajaba.',
    trabajo: 'STEUERN_EV_' + n + '_AUS',
  },
];
const seis = [1, 2, 3, 4, 5, 6].map(cilindro);
const motor = [
  {
    id: 'electroventilador',
    grupo: 'Refrigeración',
    titulo: 'Ventilador eléctrico',
    aviso: PARADO + ' ' + DEDOS,
    trabajo: 'STEUERN_E_LUEFTER',
    opciones: porcentajes([30, 60, 90]),
  },
  {
    id: 'compresor',
    grupo: 'Refrigeración',
    titulo: 'Compresor del aire',
    aviso: PARADO + ' Se oye el clic del embrague.',
    trabajo: 'STEUERN_KO',
    opciones: encender('255'),
  },
  {
    id: 'bomba-gasolina',
    grupo: 'Combustible',
    titulo: 'Bomba de gasolina',
    aviso: PARADO + ' Escucha bajo el asiento trasero.',
    trabajo: 'STEUERN_EKP',
    opciones: encender('255'),
  },
  {
    id: 'purga-deposito',
    grupo: 'Combustible',
    titulo: 'Válvula de vapores del depósito',
    aviso: PARADO,
    trabajo: 'STEUERN_TEV',
    opciones: porcentajes([50]),
  },
  {
    id: 'disa',
    grupo: 'Admisión y escape',
    titulo: 'Mariposa DISA de admisión',
    aviso: PARADO,
    trabajo: 'STEUERN_DISA',
    opciones: encender('255'),
  },
  {
    id: 'ralenti',
    grupo: 'Admisión y escape',
    titulo: 'Válvula de ralentí',
    aviso: PARADO + ' Se oye y se nota al tacto.',
    trabajo: 'STEUERN_LL_STELLER',
    opciones: porcentajes([20, 80]),
  },
  {
    id: 'valvula-escape',
    grupo: 'Admisión y escape',
    titulo: 'Mariposa del escape',
    aviso: PARADO,
    trabajo: 'STEUERN_ABGASKLAPPE',
    opciones: encender('255'),
  },
  {
    id: 'aire-secundario',
    grupo: 'Admisión y escape',
    titulo: 'Bomba de aire secundario',
    aviso: PARADO,
    trabajo: 'STEUERN_SEK_PUMPE',
    opciones: encender('255'),
  },
  {
    id: 'testigo-motor',
    grupo: 'Cuadro',
    titulo: 'Testigo de avería del motor',
    aviso: PARADO,
    trabajo: 'STEUERN_MIL',
    opciones: encender('255'),
  },
  ...seis.map((x) => x[0]),
  ...seis.map((x) => x[1]),
];

const aguja = (ort, titulo) => ({
  id: 'aguja-' + ort.toLowerCase(),
  grupo: 'Agujas',
  titulo,
  aviso: PARADO,
  trabajo: 'STEUERN_ANZEIGE',
  opciones: grados.map((g) => ({ ...g, args: ort + ';' + g.valor })),
});
const cuadro = [
  {
    id: 'autotest',
    grupo: 'Cuadro completo',
    titulo: 'Autocomprobación del cuadro',
    aviso: PARADO,
    trabajo: 'STEUERN_SELBSTTEST',
  },
  {
    id: 'gong',
    grupo: 'Cuadro completo',
    titulo: 'Gong de aviso',
    aviso: PARADO,
    trabajo: 'STEUERN_GONG3',
  },
  aguja('TACHO', 'Velocímetro'),
  aguja('DREHZAHL', 'Cuentarrevoluciones'),
  aguja('TANKINHALT', 'Nivel de gasolina'),
  aguja('KUEHLMITTELTEMPERATUR', 'Temperatura del agua'),
  aguja('VERBRAUCH', 'Consumo'),
  {
    id: 'servicio',
    grupo: 'Servicio',
    titulo: 'Poner a cero el aviso de servicio',
    aviso:
      'Hazlo después de cambiar el aceite o de la revisión. El cuadro no guarda el valor anterior.',
    trabajo: 'SIA_RESET',
    opciones: [
      { id: 'aceite', nombre: 'Aceite', args: 'Oel_Reset' },
      { id: 'kilometros', nombre: 'Revisión por kilómetros', args: 'Weg_Reset' },
      { id: 'tiempo', nombre: 'Revisión por tiempo', args: 'Zeit_Reset' },
    ],
  },
];

const luz = (id, titulo, args) => ({
  id,
  grupo: 'Luces',
  titulo,
  aviso: PARADO,
  trabajo: 'STEUERN_IO',
  opciones: encender(args),
});
const luces = [
  luz('posicion', 'Luces de posición', 'SL_LV;SL_RV;SL_LH;SL_RH'),
  luz('cruce-izquierda', 'Cruce izquierda', 'AL_L'),
  luz('cruce-derecha', 'Cruce derecha', 'AL_R'),
  luz('largas', 'Largas', 'FL_L;FL_R'),
  luz('antiniebla', 'Antinieblas delanteras', 'REL_NSW'),
  luz('niebla-trasera', 'Niebla trasera', 'NSL'),
  luz('freno', 'Luces de freno', 'BL_L;BL_R;BL_M'),
  luz('intermitente-izquierdo', 'Intermitentes izquierdos', 'BLK_LV;BLK_LH'),
  luz('intermitente-derecho', 'Intermitentes derechos', 'BLK_RV;BLK_RH'),
  luz('matricula', 'Luz de matrícula', 'KZL'),
];

const salida = (grupo, id, titulo, ort, aviso = PARADO, segundos = undefined) => ({
  id,
  grupo,
  titulo,
  aviso,
  trabajo: 'STEUERN_DIGITAL',
  opciones: encender(ort + ';1'),
  segundos,
});
const VENTANA = PARADO + ' ' + DEDOS + ' Sin protección contra atrapamiento.';
const confort = [
  salida('Ventanillas', 'ventanilla-conductor-baja', 'Bajar la del conductor', 'MFFA', VENTANA, 1),
  salida('Ventanillas', 'ventanilla-conductor-sube', 'Subir la del conductor', 'MFFZ', VENTANA, 1),
  salida('Ventanillas', 'ventanilla-pasajero-baja', 'Bajar la del pasajero', 'MFBA', VENTANA, 1),
  salida('Ventanillas', 'ventanilla-pasajero-sube', 'Subir la del pasajero', 'MFBZ', VENTANA, 1),
  salida('Cierre', 'abrir', 'Abrir el cierre', 'MER', PARADO, 1),
  salida(
    'Cierre',
    'cerrar',
    'Cerrar el cierre',
    'MVR',
    PARADO + ' Ten la llave en la mano y una ventanilla bajada.',
    1,
  ),
  salida('Cierre', 'maletero', 'Abrir el maletero', 'MERHK', PARADO, 1),
  salida(
    'Limpiaparabrisas',
    'limpia',
    'Limpiaparabrisas',
    'WI1',
    PARADO + ' Moja antes el cristal.',
  ),
  salida('Limpiaparabrisas', 'lavaparabrisas', 'Bomba del limpiaparabrisas', 'WP', PARADO, 2),
  salida('Interior y alarma', 'luz-interior', 'Luz interior', 'IB'),
  salida('Interior y alarma', 'led-alarma', 'Luz de la alarma', 'DWAL'),
  salida('Interior y alarma', 'sirena', 'Sirena', 'SIRENE', PARADO + ' Suena fuerte.', 1),
];

/* El clima automático pide un argumento más, para que la prueba no se corte sola. */
const clima = [
  {
    id: 'soplador',
    grupo: 'Aire',
    titulo: 'Ventilador interior',
    aviso: PARADO,
    trabajo: 'STEUERN_GEBLAESE',
    opciones: porcentajes([30, 60, 100]),
  },
  {
    id: 'trampillas',
    grupo: 'Aire',
    titulo: 'Recorrido de las trampillas',
    aviso: PARADO + ' Se oyen moverse detrás del salpicadero.',
    trabajo: 'STEUERN_EICHLAUF',
    segundos: 20,
  },
  {
    id: 'valvula-calefaccion',
    grupo: 'Calefacción',
    titulo: 'Válvula de la calefacción',
    aviso: PARADO,
    trabajo: 'STEUERN_WASSERVENTIL',
    opciones: porcentajes([0, 100]),
  },
  {
    id: 'bomba-agua',
    grupo: 'Calefacción',
    titulo: 'Bomba de agua auxiliar',
    aviso: PARADO,
    trabajo: 'STEUERN_ZUSATZWASSERPUMPE',
    opciones: encender('EIN'),
  },
  {
    id: 'luneta',
    grupo: 'Calefacción',
    titulo: 'Luneta térmica',
    aviso: PARADO,
    trabajo: 'STEUERN_RELAIS_HECKSCHEIBE',
    opciones: encender('EIN'),
  },
];

const VOLANTE =
  'Coche en llano, ruedas rectas y volante centrado, con el contacto puesto y sin moverlo.';
const dsc = [
  {
    id: 'angulo-volante',
    grupo: 'Calibrar tras una reparación',
    titulo: 'Sensor de ángulo del volante',
    aviso: VOLANTE,
    trabajo: ['LENKWINKEL_DSC_ABGLEICHEN', 'ABGLEICH_DSC_SENSOREN'],
  },
  {
    id: 'presion-freno',
    grupo: 'Calibrar tras una reparación',
    titulo: 'Sensor de presión de freno',
    aviso: 'Coche parado, contacto puesto y sin pisar el freno.',
    trabajo: 'DRUCKSENSOR_DSC_ABGLEICHEN',
  },
  {
    id: 'aceleracion-lateral',
    grupo: 'Calibrar tras una reparación',
    titulo: 'Sensor de aceleración lateral',
    aviso: VOLANTE,
    trabajo: ['QUERBESCHLEUNIGUNG_DSC_ABGLEICHEN', 'QUERBESCHLEUNIGUNGSSENSOR_DSC_ABGLEICHEN'],
  },
  {
    id: 'aviso-presion-ruedas',
    grupo: 'Neumáticos',
    titulo: 'Reiniciar el aviso de presión',
    aviso: 'Con las ruedas ya infladas a su presión.',
    trabajo: ['RPA_RESET', 'DDS_RESET'],
  },
];

const CATALOGO = Object.freeze({ luces, confort, cuadro, clima, motor, dsc });
const AJUSTES = new Set(['Servicio', 'Calibrar tras una reparación', 'Neumáticos']);

/* Solo lo que ese fichero de BMW sabe hacer: lo demás no se enseña. */
function pruebasDe(modulo, sgbd) {
  if (!Object.hasOwn(CATALOGO, modulo))
    throw new TrabajoError('En ese módulo TITÁN no tiene pruebas de componentes.', 404);
  if (!ficherosDe(modulo).includes(sgbd))
    throw new TrabajoError('Ese fichero no es de este módulo.');
  const trabajos = new Map(trabajosDe(sgbd).map((t) => [t.trabajo, t]));
  return CATALOGO[modulo].flatMap((p) => {
    const trabajo = [p.trabajo].flat().find((t) => trabajos.has(t));
    if (!trabajo) return [];
    const sostener = trabajos.get(trabajo).argumentos.some((a) => a.nombre === 'DIAGNOSE_AUFRECHT');
    const opciones = (p.opciones ?? [{ id: 'si', nombre: 'Hacerlo', args: '' }]).map((o) => ({
      ...o,
      args: sostener ? (o.args === '' ? 'ja' : o.args + ';ja') : o.args,
    }));
    return [
      {
        ...p,
        trabajo,
        opciones,
        ajuste: AJUSTES.has(p.grupo),
        segundos: AJUSTES.has(p.grupo) ? 0 : (p.segundos ?? SEGUNDOS),
      },
    ];
  });
}
const visible = ({ id, grupo, titulo, aviso, ajuste, segundos, opciones }) => ({
  id,
  grupo,
  titulo,
  aviso,
  ajuste,
  segundos,
  opciones: opciones.map((o) => ({ id: o.id, nombre: o.nombre })),
});

function crearComponentes({
  run = (p) => require('./ediabas-rev6.cjs').runTrabajo(p),
  esperar = (ms) => new Promise((ok) => setTimeout(ok, ms)),
} = {}) {
  function buscar({ modulo, sgbd, prueba, opcion }) {
    const p = pruebasDe(modulo, sgbd).find((x) => x.id === prueba);
    const o = p?.opciones.find((x) => x.id === (opcion ?? p.opciones[0].id));
    if (!o) throw new TrabajoError('Esa prueba no existe en este módulo.', 404);
    const pedido = { modulo, sgbd, trabajo: p.trabajo, argumentos: o.args };
    comprobar(pedido);
    return { p, o, pedido };
  }
  async function lanzar(pedido) {
    const r = await run(pedido);
    const motivo = motivoSinDatos(r);
    if (motivo) throw new TrabajoError(motivo, 502);
    if (r?.exit !== 0 || r.complete !== true)
      throw new TrabajoError(
        'El módulo no aceptó la orden (' + (r?.error || (r?.exit ?? 'sin respuesta')) + ').',
        502,
      );
  }
  /* Pase lo que pase, se devuelve el control al módulo. Si no contesta, se dice cómo pararlo. */
  async function parar({ modulo, sgbd }) {
    for (let i = 0; i < 2; i++)
      try {
        await lanzar({ modulo, sgbd, trabajo: 'DIAGNOSE_ENDE', argumentos: '' });
        return true;
      } catch {
        /* Se intenta otra vez antes de avisar. */
      }
    return false;
  }
  async function probar({ confirmado, ...x }) {
    if (confirmado !== true) throw new TrabajoError('Falta tu permiso para mover el coche.', 403);
    const { p, o, pedido } = buscar(x);
    let fallo = null;
    try {
      await lanzar(pedido);
      await esperar(p.segundos * 1000);
    } catch (e) {
      fallo = e;
    }
    const parado = p.ajuste || (await parar(x));
    if (!parado)
      throw new TrabajoError(
        (fallo ? fallo.message + ' ' : '') +
          'No se ha podido confirmar la parada. Quita el contacto para que el módulo vuelva a su estado normal.',
        502,
      );
    if (fallo) throw fallo;
    return { prueba: p.id, titulo: p.titulo, opcion: o.nombre, ajuste: p.ajuste, parado };
  }
  return {
    lista: (modulo, sgbd) => ({ modulo, sgbd, pruebas: pruebasDe(modulo, sgbd).map(visible) }),
    buscar,
    probar,
  };
}

module.exports = { crearComponentes, pruebasDe, MODULOS: Object.keys(CATALOGO) };
