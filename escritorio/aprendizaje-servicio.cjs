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
      coche,
      familia: familiaDe(coche),
      ...(segundos === undefined ? {} : { segundos }),
    });

  /* Qué se ve en una grabación, sin guardarla como prueba. */
  function analizar({ coche, grabacion }) {
    const { muestras, fuente, origen } = registro.abrir(grabacion, coche);
    return {
      grabacion,
      fuente,
      origen,
      ...memoria.analizarTirada(muestras, {
        bandaAncha: memoria.abrir({ coche }).ficha.bandaAncha,
      }),
    };
  }
  /* La prueba se apunta al mapa que el propietario ha marcado como puesto. */
  function prepararVerificacion(pedido) {
    const copia = structuredClone(pedido);
    const { coche, grabacion, condiciones } = copia;
    function vinculo() {
      const r = registro.abrir(grabacion, coche);
      if (!r.importadoEnSesion || Object.hasOwn(copia, 'confirmadoReal'))
        throw new MapaError(
          'Se requiere un archivo aportado en esta sesión sin confirmación del cliente.',
        );
      const mapa = memoria.puesto({ coche });
      if (!mapa) throw new MapaError('Falta marcar el mapa puesto.');
      return {
        coche,
        grabacion,
        sha256: r.sha256,
        condiciones,
        mapa,
        ficha: require('node:crypto')
          .createHash('sha256')
          .update(JSON.stringify(memoria.abrir({ coche }).ficha))
          .digest('hex'),
        finalidad: 'Verificar archivo aportado sin calibración física',
      };
    }
    const contenido = vinculo(),
      enlace = JSON.stringify(contenido);
    return {
      contenido,
      resumen: [
        contenido.finalidad,
        coche,
        grabacion,
        contenido.mapa.sesion,
        contenido.sha256,
        JSON.stringify(condiciones),
      ].join(' · '),
      ejecutar: () => {
        if (JSON.stringify(vinculo()) !== enlace)
          throw new MapaError('Ha cambiado el archivo, la ficha o el mapa.');
        return registrar(copia, JSON.parse(enlace));
      },
    };
  }
  function guardarPrueba(pedido) {
    return registrar(pedido);
  }
  function registrar(pedido, validacion) {
    if (Object.hasOwn(pedido, 'confirmadoReal'))
      throw new MapaError(
        'No hay confirmación independiente. El archivo aportado no puede contar como medición física.',
      );
    const { coche, grabacion, condiciones } = pedido;
    const m = memoria.puesto({ coche });
    if (!m)
      throw new MapaError(
        'Falta saber qué mapa lleva el coche. Márcalo tú en Mapas › Aprendizaje.',
        409,
      );
    const { muestras, familia, origen, sha256 } = registro.abrir(grabacion, coche);
    if (familia && familia !== familiaDe(coche))
      throw new MapaError('Esa grabación es de otra centralita.');
    return memoria.registrarPrueba({
      coche,
      mapa: { sesion: m.sesion, propuesta: m.propuesta, sha256: m.sha256, grabado: true },
      muestras,
      condiciones,
      origen,
      captura: { grabacion, coche, sha256, ...(validacion ? { validacion } : {}) },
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
    prepararVerificacion,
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
  '/aprendizaje/guardar-ejemplo': (s, b) => s.registro.guardarEjemplo(b),
  '/aprendizaje/ejemplos': (s) => s.registro.ejemplos(),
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
