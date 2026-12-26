'use strict';
// Fachada del motor de TITÁN. No sustituye las reglas del taller: las usa.
const path = require('node:path');
const { rutas, fallar, noDisponible } = require('./base.cjs');
const bridge = require('../../escritorio/bridge.cjs');
const { modules, publicCatalog, trabajosBmw } = require('../../escritorio/catalogo-rev6.cjs');
const { makeStore } = require('../../escritorio/almacen-rev6.cjs');
const { makeWorkshop } = require('../../escritorio/taller-rev6.cjs');
const { demoActions } = require('../../escritorio/simulacion-rev6.cjs');
const { isWrite } = require('../../escritorio/seguridad-e46.cjs');
const { crearCodificacionCoche } = require('../../escritorio/codificacion-coche.cjs');
const { crearMapas } = require('../../escritorio/sesiones-mapas.cjs');
const { crearServicioAprendizaje } = require('../../escritorio/aprendizaje-servicio.cjs');
const { crearServicioBanco } = require('../../escritorio/banco-servicio.cjs');
const { crearSesionCompleta } = require('../../escritorio/sesion-completa.cjs');
const { crearInformes } = require('../../escritorio/informes.cjs');
const trabajosPrg = require('../../escritorio/trabajos-prg.cjs');
const { crearComponentes } = require('../../escritorio/componentes-coche.cjs');
const { motivoSinDatos } = require('../../escritorio/lsz-lectura.cjs');

const MODOS = Object.freeze({ simulacion: 'demo', real: 'fisico' });
const ORIGEN = Object.freeze({ demo: 'SIMULADO', fisico: 'REAL' });
// Trabajos que cambian algo en la centralita: siempre pasan por el permiso del propietario.
const escribe = (modulo, id) => {
  const todos = { ...demoActions(modulo), ...trabajosBmw(modules[modulo]), ...modules[modulo].acciones };
  return Object.hasOwn(todos, id) && isWrite(todos[id]);
};

function crearMotor({
  env = process.env,
  clock = Date.now,
  runCatalog,
  runLsz,
  runGrupo,
  runCodificacion,
  runMemoria,
  runTrabajo,
  runRegistro,
  descargarMs4x,
  buscarDrive,
} = {}) {
  const { datos } = rutas(env);
  const store = makeStore({ root: datos, clock });
  let captura = null;
  // La aplicación también sondea el cable: se espera a que lo suelte en vez de fallar.
  const conEspera = (ejecutarDirecto) => async (...args) => {
    const limite = Date.now() + 10000;
    for (;;) {
      const r = await ejecutarDirecto(...args);
      if (r?.exit !== 3 || Date.now() > limite) return r;
      await new Promise((ok) => setTimeout(ok, 500));
    }
  };
  const ejecutarCatalogo = conEspera(runCatalog || bridge.runCatalog);
  // La respuesta original de EDIABAS se conserva junto a la traducción.
  const anotarOriginal =
    (fn) =>
    async (...args) => {
      const r = await fn(...args);
      captura?.push({ trabajo: args, respuesta: r });
      return r;
    };
  const taller = makeWorkshop({
    catalog: modules,
    store,
    clock,
    runCatalog: anotarOriginal(ejecutarCatalogo),
    runGrupo: anotarOriginal(
      conEspera(runGrupo || require('../../escritorio/ediabas-rev6.cjs').runGrupo),
    ),
    ...(runLsz ? { runLsz: anotarOriginal(runLsz) } : {}),
  });

  // Un solo trabajo a la vez: nunca hay dos operaciones sobre el cable.
  let cola = Promise.resolve();
  const enCola = (fn) => {
    const p = cola.then(fn, fn);
    cola = p.catch(() => {});
    return p;
  };

  let ultimaRespuesta = null;
  function modoInterno(modo = 'real') {
    if (!Object.hasOwn(MODOS, modo)) fallar('Modo no válido: usa «simulacion» o «real».');
    return MODOS[modo];
  }

  async function accion({ modulo, accion, modo = 'real', destino = 'coche', cliente }) {
    const interno = modoInterno(modo);
    if (!Object.hasOwn(modules, modulo))
      fallar('Módulo fuera del catálogo: ' + modulo, 'modulo', 404);
    if (interno === 'fisico' && cliente && cliente.lecturaReal !== true)
      fallar('Este cliente no tiene permiso para leer el vehículo.', 'permiso', 403);
    return enCola(async () => {
      const solicitud = { modo: interno, modulo, accion, destino };
      // Las escrituras no pasan por aquí: se preparan y las aprueba el propietario.
      if (escribe(modulo, accion)) fallar('Prepara este cambio y pide permiso.', 'permiso', 403);
      if (interno === 'fisico') solicitud.confirmado = true;
      captura = [];
      try {
        const r = await taller.action(solicitud);
        if (interno === 'fisico') ultimaRespuesta = { modulo, fecha: clock() };
        return {
          origen: ORIGEN[interno],
          fecha: new Date(clock()).toISOString(),
          destino,
          ...r,
          modo,
          respuestaOriginalEdiabas: captura,
        };
      } finally {
        captura = null;
      }
    });
  }

  /* Codificar, mapas y trabajos sueltos: los mismos servicios que usa la aplicación. */
  const directo = (nombre) => require('../../escritorio/ediabas-rev6.cjs')[nombre];
  const codificacion = crearCodificacionCoche({
    store,
    run: conEspera(runCodificacion || directo('runCodificacion')),
    runGrupo: conEspera(runGrupo || directo('runGrupo')),
  });
  const mapas = crearMapas({
    root: datos,
    clock,
    runMemoria: conEspera(runMemoria || directo('runMemoria')),
    descargar: descargarMs4x,
    // Con otra carpeta de datos no se toca el Drive del propietario.
    buscarDrive: buscarDrive || (env.TITAN_DATOS ? () => null : undefined),
  });
  const puedeLeer = (cliente) => {
    if (cliente?.lecturaReal !== true)
      fallar('Este cliente no tiene permiso para leer el vehículo.', 'permiso', 403);
  };
  const leerCodificacion = (modulo, cliente) => {
    puedeLeer(cliente);
    return enCola(() => codificacion.leer({ modulo }));
  };
  const grabarCodificacion = (plan) =>
    enCola(async () => {
      const r = await codificacion.grabar({ plan, confirmado: true });
      if (!r.grabado)
        throw Error(
          'El módulo no ha quedado como se pidió' +
            (r.fallo ? ' (' + r.fallo + ')' : '') +
            '. La copia anterior está guardada.',
        );
      return r;
    });
  /* Leer un mapa tarda minutos: se deja en marcha y se pregunta cómo va. */
  function leerMapa(pedido, cliente) {
    puedeLeer(cliente);
    if (mapas.progreso().activa) fallar('Ya hay una lectura en marcha.', 'ocupado', 409);
    enCola(() => mapas.leerCoche(pedido)).catch(() => {});
  }

  const aprendizaje = crearServicioAprendizaje({
    root: datos,
    clock,
    mapas,
    runRegistro: conEspera(runRegistro || require('../../escritorio/registro-marcha.cjs').grabar),
    runGrupo: conEspera(runGrupo || directo('runGrupo')),
  });
  // Banco virtual: calcula sobre los mapas abiertos y la memoria de aprendizaje. No usa el cable.
  const banco = crearServicioBanco({ aprendizaje, mapas, clock });
  /* Grabar en marcha dura lo que diga el conductor: se deja en marcha y se pregunta cómo va. */
  function grabarMarcha(pedido, cliente) {
    puedeLeer(cliente);
    if (aprendizaje.registro.progreso().activa)
      fallar('Ya hay una grabación en marcha.', 'ocupado', 409);
    aprendizaje.memoria.abrir({ coche: pedido.coche });
    enCola(() => aprendizaje.grabar(pedido)).catch(() => {});
  }

  const sesionCompleta = crearSesionCompleta({
    root: datos,
    clock,
    catalogo: publicCatalog(),
    ejecutar: (solicitud) => taller.action(solicitud),
    informes: crearInformes({ root: path.join(datos, 'informes'), clock }),
    codificacion,
    mapas,
  });
  function leerSesion(pedido, cliente) {
    puedeLeer(cliente);
    if (sesionCompleta.progreso().activa || mapas.progreso().activa)
      fallar('Ya hay una lectura en marcha.', 'ocupado', 409);
    enCola(() => sesionCompleta.iniciar(pedido)).catch(() => {});
  }

  const lanzarTrabajo = conEspera(runTrabajo || directo('runTrabajo'));
  const componentes = crearComponentes({ run: lanzarTrabajo });
  const probarComponente = (pedido) =>
    enCola(() => componentes.probar({ ...pedido, confirmado: true }));
  const ejecutarTrabajo = (pedido) =>
    enCola(async () => {
      const r = await lanzarTrabajo(pedido);
      const motivo = motivoSinDatos(r);
      if (motivo) fallar(motivo, 'taller', 502);
      if (r.exit !== 0) fallar('El trabajo no se completó (código ' + r.exit + ').', 'taller', 502);
      ultimaRespuesta = { modulo: pedido.modulo, fecha: clock() };
      return {
        origen: 'REAL',
        fecha: new Date(clock()).toISOString(),
        fichero: r.unit,
        trabajo: r.job,
        estados: r.statuses.map((s) => s.valor),
        completo: r.complete,
        resultados: r.rows.map((x) => x.campos).filter((c) => Object.keys(c).length),
        ...(r.camposPrivadosOmitidos ? { camposPrivadosOmitidos: r.camposPrivadosOmitidos } : {}),
      };
    });

  function listarModulos() {
    return publicCatalog().map((m) => ({
      id: m.id,
      nombre: m.nombre,
      banco: m.banco,
      variantes: modules[m.id].variantes.map((v) => v.sgbd),
      accionesReales: Object.keys({ ...trabajosBmw(modules[m.id]), ...modules[m.id].acciones }),
      accionesSimuladas: Object.keys(demoActions(m.id) ?? {}),
      pendientes: m.pendientes,
    }));
  }

  function capacidadesModulo(id) {
    const m = modules[id];
    if (!m) fallar('Módulo fuera del catálogo: ' + id, 'modulo', 404);
    const publico = publicCatalog().find((x) => x.id === id);
    return {
      id,
      nombre: m.nombre,
      sgbdFijo: m.sgbd ?? null,
      trabajosVerificados: Object.values({ ...trabajosBmw(m), ...m.acciones }).map((a) => ({
        accion: a.id,
        trabajoEdiabas: a.trabajo,
        argumentos: a.args ?? '',
        pidePermiso: isWrite(a),
        tipo: a.tipo,
        ficha: a.ficha?.referencia ?? 'Fichero de BMW con huella fijada',
      })),
      accionesSimuladas: Object.keys(demoActions(id) ?? {}),
      pendientes: publico.pendientes,
      nota: 'Estos son los trabajos con botón propio. Todos los del fichero de BMW están en list_ecu_jobs.',
    };
  }

  /* Borrar averías o adaptaciones: se lee, se guarda copia y queda a la espera de permiso. */
  async function prepararEscritura({ modulo, accion: id, modo = 'real', destino = 'coche', cliente }) {
    const base = { modulo, modo, destino, cliente };
    if (!Object.hasOwn(modules, modulo))
      fallar('Módulo fuera del catálogo: ' + modulo, 'modulo', 404);
    if (!escribe(modulo, id)) noDisponible('El módulo «' + modulo + '» no tiene ese trabajo.');
    const identificacion = await accion({ ...base, accion: 'identificar' });
    const lectura = await accion({ ...base, accion: 'leer-averias' });
    const interno = modoInterno(modo);
    return {
      identificacion: identificacion.identidad,
      copia: lectura.copia ?? identificacion.copia,
      averias: lectura.averias,
      ejecutar: () =>
        enCola(() =>
          taller.action({ modo: interno, modulo, accion: id, destino, confirmado: true }),
        ),
    };
  }

  return {
    store,
    modules,
    accion,
    listarModulos,
    capacidadesModulo,
    prepararEscritura,
    codificacion,
    leerCodificacion,
    grabarCodificacion,
    mapas,
    leerMapa,
    aprendizaje,
    banco,
    grabarMarcha,
    sesionCompleta,
    leerSesion,
    puedeLeer,
    trabajosPrg,
    ejecutarTrabajo,
    componentes,
    probarComponente,
    ultimaRespuesta: () => ultimaRespuesta,
    estadoCopias: (x) => taller.estadoCopias(x),
    modoInterno,
  };
}

module.exports = { crearMotor, MODOS };
