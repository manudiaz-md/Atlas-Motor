'use strict';
// Fachada del motor de TITÁN. No sustituye las reglas del taller: las usa.
const { rutas, fallar, noDisponible } = require('./base.cjs');
const bridge = require('../../escritorio/bridge.cjs');
const { modules, publicCatalog } = require('../../escritorio/catalogo-rev6.cjs');
const { makeStore } = require('../../escritorio/almacen-rev6.cjs');
const { makeWorkshop } = require('../../escritorio/taller-rev6.cjs');
const { demoActions } = require('../../escritorio/simulacion-rev6.cjs');
const volt = require('../../escritorio/voltaje.cjs');

const MODOS = Object.freeze({ simulacion: 'demo', real: 'fisico' });
const ORIGEN = Object.freeze({ demo: 'SIMULADO', fisico: 'REAL' });
const TENSION_MANUAL_MS = 10 * 60 * 1000;
const SIN_LECTURA = Object.freeze({
  dme: 'La centralita del motor no responde. Revisa el contacto, el conector OBD y el interruptor del cable.',
  cable: 'No se detecta el cable K+DCAN en el puerto configurado.',
  ocupado: 'Otro programa está usando el cable. Cierra INPA, Tool32, NCS Expert y WinKFP.',
});

function crearMotor({ env = process.env, clock = Date.now, runCatalog, runLsz } = {}) {
  const { datos } = rutas(env);
  const store = makeStore({ root: datos, clock });
  let captura = null;
  const ejecutarDirecto = runCatalog || bridge.runCatalog;
  // La aplicación también sondea el cable: se espera a que lo suelte en vez de fallar.
  const ejecutarCatalogo = async (...args) => {
    const limite = Date.now() + 10000;
    for (;;) {
      const r = await ejecutarDirecto(...args);
      if (r?.exit !== 3 || Date.now() > limite) return r;
      await new Promise((ok) => setTimeout(ok, 500));
    }
  };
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
    ...(runLsz ? { runLsz: anotarOriginal(runLsz) } : {}),
  });

  // Un solo trabajo a la vez: nunca hay dos operaciones sobre el cable.
  let cola = Promise.resolve();
  const enCola = (fn) => {
    const p = cola.then(fn, fn);
    cola = p.catch(() => {});
    return p;
  };

  let manual = null,
    ultimaRespuesta = null;
  function declararTension(valor) {
    if (typeof valor !== 'number' || !(valor >= 0 && valor <= 30))
      fallar('Introduce una tensión real medida entre 0 y 30 V.');
    manual = { valor, fecha: clock() };
  }
  async function tensionActual() {
    const ficha = volt.fichaTensionDme(modules);
    let motivo = null;
    if (ficha) {
      try {
        const bruta = await ejecutarCatalogo('motor', volt.accionTensionDme);
        // 19 es IFH-0009: la centralita no contesta.
        if (bruta?.exit === 2) motivo = 'cable';
        else if (bruta?.exit === 3) motivo = 'ocupado';
        else if (bruta?.exit === 5 || (bruta?.exit === 6 && bruta.error === 19)) motivo = 'dme';
        const r = volt.leerRespuestaDme(bruta, ficha);
        if (r?.tension) return r.tension;
      } catch {}
    }
    if (manual && clock() - manual.fecha < TENSION_MANUAL_MS)
      return { valor: manual.valor, origen: 'manual' };
    return { valor: null, origen: 'desconocida', motivo };
  }

  function modoInterno(modo = 'simulacion') {
    if (!Object.hasOwn(MODOS, modo)) fallar('Modo no válido: usa «simulacion» o «real».');
    return MODOS[modo];
  }

  async function accion({ modulo, accion, modo = 'simulacion', destino = 'coche', cliente }) {
    const interno = modoInterno(modo);
    if (!Object.hasOwn(modules, modulo))
      fallar('Módulo fuera del catálogo: ' + modulo, 'modulo', 404);
    if (interno === 'fisico' && cliente && cliente.lecturaReal !== true)
      fallar('Este cliente no tiene permiso para leer el vehículo.', 'permiso', 403);
    return enCola(async () => {
      const solicitud = { modo: interno, modulo, accion, destino };
      if (interno === 'fisico') {
        const t = await tensionActual();
        if (t.valor === null && t.motivo) fallar(SIN_LECTURA[t.motivo], t.motivo);
        if (t.valor === null)
          fallar(
            'Sin tensión medida. Mídela y decláralo en el Centro de control IA antes de leer.',
            'tension',
          );
        Object.assign(solicitud, { tension: t.valor, confirmado: true });
      }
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

  function listarModulos() {
    return publicCatalog().map((m) => ({
      id: m.id,
      nombre: m.nombre,
      banco: m.banco,
      variantes: modules[m.id].variantes.map((v) => v.sgbd),
      accionesReales: Object.keys(modules[m.id].acciones),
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
      trabajosVerificados: Object.values(m.acciones).map((a) => ({
        accion: a.id,
        trabajoEdiabas: a.trabajo,
        argumentos: a.args,
        tipo: a.tipo,
        ficha: a.ficha.referencia,
      })),
      accionesSimuladas: Object.keys(demoActions(id) ?? {}),
      pendientes: publico.pendientes,
      nota: 'Solo los trabajos verificados se envían a EDIABAS. No se ejecutan trabajos libres.',
    };
  }

  /* Borrado de averías: es la única escritura física que el motor de TITÁN contempla. */
  async function prepararBorrado({ modulo, modo = 'simulacion', destino = 'coche', cliente }) {
    const base = { modulo, modo, destino, cliente };
    const identificacion = await accion({ ...base, accion: 'identificar' });
    const lectura = await accion({ ...base, accion: 'leer-averias' });
    const interno = modoInterno(modo);
    if (interno === 'fisico' && !modules[modulo].acciones['borrar-averias'])
      noDisponible('El módulo no tiene un trabajo de borrado verificado.');
    return {
      identificacion: identificacion.identidad,
      copia: identificacion.copia,
      averias: lectura.averias,
      ejecutar: ({ cargador = false } = {}) =>
        enCola(async () => {
          const solicitud = { modo: interno, modulo, accion: 'borrar-averias', destino };
          if (interno === 'fisico') {
            const t = await tensionActual();
            Object.assign(solicitud, {
              tension: t.valor,
              confirmado: true,
              cargador: cargador === true,
            });
          } else solicitud.confirmado = true;
          return taller.action(solicitud);
        }),
    };
  }

  return {
    store,
    modules,
    accion,
    listarModulos,
    capacidadesModulo,
    prepararBorrado,
    declararTension,
    tensionActual: () => enCola(tensionActual),
    ultimaRespuesta: () => ultimaRespuesta,
    estadoCopias: (x) => taller.estadoCopias(x),
    modoInterno,
  };
}

module.exports = { crearMotor, MODOS };
