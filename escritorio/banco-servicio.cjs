'use strict';
/* Banco virtual: une el motor de cálculo (banco-virtual.cjs) con los mapas abiertos como sesión y
   la memoria de aprendizaje de cada coche. No graba nada en el vehículo: evalúa, calibra, simula,
   busca variantes y cierra predicciones que contrasta con pruebas reales. El modelo vigente, las
   predicciones congeladas y los contrastes se guardan por coche en archivos de SOLO AÑADIR, con
   integridad por huella, igual que el resto de Aprendizaje. Los topes de rendimiento son avisos con
   gravedad: elige el propietario. Nada de lo que aprende mueve los límites de seguridad. */
const V = require('./banco-virtual.cjs');
const M = require('./mapas-dme.cjs');
const { MapaError } = require('./ms4x.cjs');

function crearServicioBanco({ aprendizaje, mapas, clock = Date.now }) {
  if (!aprendizaje?.memoria || !mapas) throw new Error('El banco necesita aprendizaje y mapas.');
  const memoria = aprendizaje.memoria;
  const datos = (coche) => memoria.bancoDatos({ coche });
  const registro = (coche) => memoria.registroBanco({ coche });
  const ahora = () => new Date(clock()).toISOString();

  /* Si hay una calibración de fricción medida en banco para este coche, se enchufa en la física del
     modelo para que el par absoluto la use. No cambia la versión del modelo (es el mismo ajuste). */
  const calibracionDe = (d) => d.calibraciones?.at(-1)?.calibracionFriccion ?? null;
  const modeloCal = (d) => {
    const cal = calibracionDe(d);
    if (!d.modelo?.fisica || !cal) return d.modelo;
    return { ...d.modelo, fisica: { ...d.modelo.fisica, calibracionFriccion: cal } };
  };

  /* La sesión que se usa: la indicada o, si no, el mapa que el propietario marcó como puesto. */
  function resolverSesion({ coche, sesion, propuesta }, d) {
    if (sesion) return { sesion, propuesta: propuesta ?? null };
    const info = d ?? (coche ? datos(coche) : null);
    if (info?.puesto) return { sesion: info.puesto.sesion, propuesta: info.puesto.propuesta };
    throw new MapaError(
      'No hay mapa de referencia: indica una sesión o marca en Mapas › Aprendizaje cuál lleva puesto el coche.',
      409,
    );
  }
  const contexto = ({ sesion, propuesta = null }) => {
    if (typeof sesion !== 'string' || !sesion) throw new MapaError('Indica una sesión de mapas.');
    return mapas.obtenerMapa({ sesion, propuesta });
  };
  /* Solo se guarda un modelo nuevo si de verdad ha cambiado algo: así el archivo no engorda en vano. */
  const guardarModelo = (coche, modelo, anterior) => {
    if (modelo.estado !== 'calibrado') return false;
    if (anterior && JSON.stringify(anterior) === JSON.stringify(modelo)) return false;
    registro(coche).guardar('modelo', modelo);
    return true;
  };

  const AVISO_FISICA =
    'El par y los CV absolutos son una estimación, no una medida de banco: una masa mal puesta arrastra un error PROPORCIONAL al par (por encima del ±5% que ya se avisa), y el rozamiento del seis cilindros es una aproximación que puede quedarse alta a altas vueltas. Valídalos en banco real antes de darlos por buenos.';

  async function get({ coche }) {
    const d = datos(coche);
    return {
      formato: 'titan-banco/1',
      coche,
      ficha: d.ficha,
      mapaPuesto: d.puesto,
      calibrado: d.modelo?.estado === 'calibrado',
      modelo: d.modelo,
      calibracionAbsoluta: calibracionDe(d),
      prediccionesCongeladas: d.predicciones.map((p) => ({
        huella: p.huella,
        fecha: p.fecha,
        revision: p.revision ?? 1,
        anterior: p.anterior ?? null,
        mapaA: p.mapaA,
        mapaB: p.mapaB,
        tipo: p.tipo,
        franjas: p.franjas.length,
        condiciones: p.condiciones ?? null,
        aceptacion: p.aceptacion ?? null,
        curvaEncendido: p.curvaEncendido ?? null,
      })),
      contrastes: d.historial.map((c) => ({
        prediccion: c.prediccion,
        resultado: c.resultado,
        porque: c.porque,
        tipo: c.tipo,
        medida: c.medida,
      })),
      banco: (d.dyno ?? []).map((m) => ({
        banco: m.banco,
        lugar: m.lugar,
        dudaRelativa: m.dudaRelativa,
        puntos: m.puntos.length,
        mapa: m.mapa,
      })),
      contrastesBanco: (d.dynoContrastes ?? []).map((c) => ({
        banco: c.banco,
        lado: c.lado,
        lugar: c.lugar,
        aceptado: c.aceptado,
        revisar: c.revisar,
        cobertura: c.cobertura,
        fueraDeBanda: c.fueraDeBanda?.length ?? 0,
      })),
      loAprendido: V.resumenHistorial(d.historial, d.modelo?.configuracion ?? null),
      pruebasVigentes: d.vigentes.length,
      danados: d.danados,
      autorizaEscritura: false,
      avisos: [
        AVISO_FISICA,
        'El banco no graba en el coche: sus propuestas las decide el propietario y grabar exige copia, permiso y registro.',
        ...(d.modelo ? [] : ['Todavía no hay un modelo calibrado de este coche.']),
        ...(calibracionDe(d)
          ? ['El par absoluto usa una calibración de fricción medida en banco para este coche.']
          : []),
      ],
    };
  }

  async function evaluar({ coche, sesion, propuesta, punto, tirada }) {
    const d = coche ? datos(coche) : null;
    const { m, def } = await contexto(resolverSesion({ coche, sesion, propuesta }, d));
    return V.evaluarMapa({ mapa: m, def, punto, tirada });
  }

  async function calibrar({ coche, sesion, propuesta, vehiculo, guardar = true }) {
    const d = datos(coche);
    const { m, def } = await contexto(resolverSesion({ coche, sesion, propuesta }, d));
    const modelo = V.calibrarModelo({
      ficha: d.ficha,
      vehiculo,
      pruebas: d.pruebas,
      mapa: m,
      def,
      historial: d.historial,
    });
    const guardado = guardar ? guardarModelo(coche, modelo, d.modelo) : false;
    return { modelo, guardado, autorizaEscritura: false };
  }

  async function actualizar({ coche, sesion, propuesta, vehiculo, guardar = true }) {
    const d = datos(coche);
    const { m, def } = await contexto(resolverSesion({ coche, sesion, propuesta }, d));
    const r = V.actualizarModelo({
      anterior: d.modelo,
      ficha: d.ficha,
      vehiculo,
      pruebas: d.pruebas,
      mapa: m,
      def,
      historial: d.historial,
    });
    const guardado = guardar ? guardarModelo(coche, r.modelo, d.modelo) : false;
    return { ...r, guardado, autorizaEscritura: false };
  }

  async function simular({ coche, sesion, propuesta, sesionB, propuestaB, pedido, puntos }) {
    const d = coche ? datos(coche) : null;
    const a = await contexto(resolverSesion({ coche, sesion, propuesta }, d));
    let b;
    if (sesionB) b = await contexto({ sesion: sesionB, propuesta: propuestaB ?? null });
    else if (pedido) b = { m: M.abrir(M.construir(a.m, a.def, null, pedido).bytes), def: a.def };
    else throw new MapaError('Indica el segundo mapa (sesionB) o un pedido que lo construya.');
    // Es cálculo, no escritura; aun así devuelve autorizaEscritura:false de primer nivel por simetría.
    return {
      ...V.simular({
        modelo: d ? modeloCal(d) : null,
        mapaA: a.m,
        mapaB: b.m,
        def: a.def,
        puntos,
      }),
      autorizaEscritura: false,
    };
  }

  async function buscarVariantes({ coche, sesion, propuesta, pedidos, limite }) {
    const d = datos(coche);
    const ref = resolverSesion({ coche, sesion, propuesta }, d);
    const { m, def } = await contexto(ref);
    const original = ref.propuesta ? (await contexto({ sesion: ref.sesion })).m : m;
    return V.buscarVariantes({
      mapa: m,
      original,
      def,
      modelo: modeloCal(d),
      ficha: d.ficha,
      pruebas: d.pruebas,
      historial: d.historial,
      ...(pedidos ? { pedidos } : {}),
      ...(limite ? { limite } : {}),
    });
  }

  async function congelar({ coche, simulacion, condiciones = null, aceptacion = null }) {
    const d = datos(coche);
    if (!d.modelo)
      throw new MapaError('Calibra y guarda un modelo antes de congelar una predicción.', 409);
    /* La fecha la sella el reloj del servicio en UTC, nunca el cliente: así una predicción no se
       puede antedatar para "acertar" al instante contra tiradas ya grabadas, ni posdatar para
       dejarla incontrastable. Cada congelación es una REVISIÓN nueva, enlazada con la huella de la
       anterior: no se reescribe. El reloj sigue siendo inyectable para las pruebas. */
    const prediccion = V.congelarPrediccion({
      simulacion,
      modelo: modeloCal(d),
      fecha: ahora(),
      revision: (d.predicciones?.length ?? 0) + 1,
      anterior: d.predicciones?.at(-1)?.huella ?? null,
      condiciones,
      aceptacion,
    });
    registro(coche).guardar('prediccion', prediccion);
    return { prediccion, autorizaEscritura: false };
  }

  /* Validación por lanzadas instrumentadas (sin dinamómetro): par/CV a la rueda y al motor. */
  async function lanzadas({ coche, vehiculo, antes = null, despues = null }) {
    const d = datos(coche);
    return V.estimarLanzadas({
      ficha: d.ficha,
      vehiculo: vehiculo ?? d.modelo?.fisica ?? null,
      pruebas: d.pruebas,
      antes,
      despues,
    });
  }

  /* Banco de potencia: guarda una medición calibrada (dato MEDIDO, append-only). */
  async function anadirBanco({ coche, medicion }) {
    const limpia = V.validarMedicionBanco(medicion);
    registro(coche).guardar('dyno', limpia);
    return { medicion: limpia, autorizaEscritura: false };
  }

  /* Contrasta el par ABSOLUTO estimado contra una medición de banco. Guarda el contraste. */
  async function contrastarBanco({ coche, simulacion, medicion, lado = 'b', aceptacion = null }) {
    const d = datos(coche);
    const med = resolverMedicion(d, medicion);
    const contraste = V.contrastarBanco({
      simulacion,
      medicion: med,
      lado,
      fisica: modeloCal(d)?.fisica ?? null,
      aceptacion,
    });
    registro(coche).guardar('dynocontraste', contraste);
    return { contraste, autorizaEscritura: false };
  }

  /* Propone (y guarda) una calibración de fricción desde una medición de banco de motor. */
  async function calibrarBanco({ coche, simulacion, medicion }) {
    const d = datos(coche);
    const med = resolverMedicion(d, medicion);
    const calibracion = V.calibrarFriccionDesdeBanco({
      simulacion,
      medicion: med,
      fisica: modeloCal(d)?.fisica ?? d.modelo?.fisica ?? null,
    });
    registro(coche).guardar('calibracion', calibracion);
    return { calibracion, autorizaEscritura: false };
  }

  /* La medición puede venir entera o como índice de una ya guardada (histórico). */
  function resolverMedicion(d, medicion) {
    if (medicion && typeof medicion === 'object') return medicion;
    if (Number.isInteger(medicion)) {
      const m = d.dyno?.[medicion];
      if (m) return m;
    }
    throw new MapaError('Indica la medición de banco (objeto) o su índice guardado.');
  }

  async function contrastar({ coche, prediccion, prueba, referencia }) {
    const d = datos(coche);
    const pred =
      typeof prediccion === 'string'
        ? d.predicciones.find((p) => p.huella === prediccion)
        : prediccion;
    if (!pred) throw new MapaError('No encuentro esa predicción congelada de este coche.', 404);
    const abrir = (ids) =>
      (ids === undefined || ids === null ? [] : [].concat(ids)).map((id) =>
        memoria.abrirPrueba({ coche, prueba: id }),
      );
    const contraste = V.contrastar({
      prediccion: pred,
      prueba: abrir(prueba),
      referencia: abrir(referencia),
    });
    registro(coche).guardar('contraste', contraste);
    return { contraste, autorizaEscritura: false };
  }

  const inicio = () => ({
    coches: memoria.listar(),
    sesiones: mapas.sesiones().map(({ sesion, fecha, motor, familia, version, propuestas }) => ({
      sesion,
      fecha,
      motor,
      familia,
      version,
      propuestas,
    })),
  });

  return {
    inicio,
    get,
    evaluar,
    calibrar,
    actualizar,
    simular,
    buscarVariantes,
    congelar,
    contrastar,
    lanzadas,
    anadirBanco,
    contrastarBanco,
    calibrarBanco,
  };
}

/* Pantalla. Las mismas funciones las usa el servidor (X-Session) y el MCP (motor.banco). */
const rutasBanco = Object.freeze({
  '/banco/inicio': (s) => s.inicio(),
  '/banco/estado': (s, b) => s.get(b),
  '/banco/evaluar': (s, b) => s.evaluar(b),
  '/banco/calibrar': (s, b) => s.calibrar(b),
  '/banco/actualizar': (s, b) => s.actualizar(b),
  '/banco/simular': (s, b) => s.simular(b),
  '/banco/variantes': (s, b) => s.buscarVariantes(b),
  '/banco/congelar': (s, b) => s.congelar(b),
  '/banco/contrastar': (s, b) => s.contrastar(b),
  '/banco/lanzadas': (s, b) => s.lanzadas(b),
  '/banco/banco-medicion': (s, b) => s.anadirBanco(b),
  '/banco/banco-contrastar': (s, b) => s.contrastarBanco(b),
  '/banco/banco-calibrar': (s, b) => s.calibrarBanco(b),
});

module.exports = { crearServicioBanco, rutasBanco };
