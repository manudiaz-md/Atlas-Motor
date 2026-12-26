'use strict';
/* Une la memoria de aprendizaje, las grabaciones y los mapas. Lo usan igual la pantalla y el MCP:
   así una IA ve lo mismo que el propietario. Nada de aquí graba en el coche. */
const { crearAprendizaje, PIEZAS } = require('./aprendizaje-mapas.cjs');
const { crearRegistro } = require('./registro-marcha.cjs');
const { MapaError } = require('./ms4x.cjs');

function crearServicioAprendizaje({ root, clock, mapas, runRegistro, runGrupo }) {
  const memoria = crearAprendizaje({ root, mapas, ...(clock ? { clock } : {}) });
  const registro = crearRegistro({
    root,
    ...(clock ? { clock } : {}),
    ...(runRegistro ? { run: runRegistro } : {}),
    ...(runGrupo ? { runGrupo } : {}),
  });
  const familiaDe = (coche) => memoria.abrir({ coche }).ficha.familia;

  const grabar = ({ coche, segundos }) =>
    registro.iniciar({
      familia: familiaDe(coche),
      ...(segundos === undefined ? {} : { segundos }),
    });

  /* Qué se ve en una grabación, sin guardarla como prueba. */
  function analizar({ coche, grabacion }) {
    const { muestras, fuente } = registro.abrir(grabacion);
    return {
      grabacion,
      fuente,
      ...memoria.analizarTirada(muestras, {
        bandaAncha: memoria.abrir({ coche }).ficha.bandaAncha,
      }),
    };
  }
  /* La prueba se apunta al mapa que el propietario ha marcado como puesto. */
  function guardarPrueba({ coche, grabacion, condiciones, confirmadoReal }) {
    const m = memoria.puesto({ coche });
    if (!m)
      throw new MapaError(
        'Falta saber qué mapa lleva el coche. Márcalo tú en Mapas › Aprendizaje.',
        409,
      );
    const { muestras, familia, origen } = registro.abrir(grabacion);
    if (familia && familia !== familiaDe(coche))
      throw new MapaError('Esa grabación es de otra centralita.');
    // REAL solo si la grabación ya era REAL (verificada contra el coche), o si es un archivo
    // APORTADO que el propietario confirma como real de forma explícita. Ante duda, SIMULADO.
    const esReal = origen === 'REAL' || (origen === 'APORTADO' && confirmadoReal === true);
    return memoria.registrarPrueba({
      coche,
      mapa: { sesion: m.sesion, propuesta: m.propuesta, sha256: m.sha256, grabado: true },
      muestras,
      condiciones,
      origen: esReal ? 'REAL' : 'SIMULADO',
    });
  }
  /* El paso se calcula otra vez al guardar: lo que se propone es siempre lo último. */
  async function guardarPaso({ coche }) {
    const p = await memoria.siguientePaso({ coche });
    if (!p.pedidoSugerido)
      throw new MapaError(p.sinPedido || 'Este paso no cambia el mapa: ' + p.que, 409);
    const r = await mapas.proponer({
      sesion: p.sesion,
      pedido: p.pedidoSugerido,
      notas: ('Aprendizaje. ' + p.que + ' ' + p.porque).slice(0, 2000),
    });
    return { paso: p, propuesta: r };
  }
  return {
    memoria,
    registro,
    grabar,
    analizar,
    guardarPrueba,
    guardarPaso,
    inicio: () => ({
      coches: memoria.listar(),
      piezas: PIEZAS,
      sesiones: mapas.sesiones().map(({ sesion, fecha, motor, familia, version, propuestas }) => ({
        sesion,
        fecha,
        motor,
        familia,
        version,
        propuestas,
      })),
      grabacion: registro.progreso(),
    }),
    abrir: async ({ coche }) => ({
      ...memoria.abrir({ coche }),
      paso: await memoria.siguientePaso({ coche }),
    }),
  };
}

/* Pantalla. «grabar» usa el cable y tarda: la atiende el servidor aparte. */
const rutasAprendizaje = Object.freeze({
  '/aprendizaje/inicio': (s) => s.inicio(),
  '/aprendizaje/abrir': (s, b) => s.abrir(b),
  '/aprendizaje/crear': (s, b) => s.memoria.crearCoche(b),
  '/aprendizaje/editar': (s, b) => s.memoria.editarCoche(b),
  '/aprendizaje/puesto': (s, b) => s.memoria.marcarPuesto(b),
  '/aprendizaje/progreso': (s) => s.registro.progreso(),
  '/aprendizaje/parar': (s) => s.registro.parar(),
  '/aprendizaje/analizar': (s, b) => s.analizar(b),
  '/aprendizaje/prueba': (s, b) => s.guardarPrueba(b),
  '/aprendizaje/comparar': (s, b) => s.memoria.comparar(b),
  '/aprendizaje/leccion': (s, b) => s.memoria.anadirLeccion(b),
  '/aprendizaje/evidencia': (s, b) => s.memoria.anotarEvidencia(b),
  '/aprendizaje/descartar': (s, b) => s.memoria.descartarLeccion(b),
  '/aprendizaje/guardar-paso': (s, b) => s.guardarPaso(b),
  '/aprendizaje/resumen': (s, b) => s.memoria.resumenIA(b),
});

module.exports = { crearServicioAprendizaje, rutasAprendizaje };
