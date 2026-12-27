'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http');
const { randomBytes } = require('node:crypto');
const bridge = require('../escritorio/bridge.cjs');
const { modules, publicCatalog } = require('../escritorio/catalogo-rev6.cjs');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');
const { makeWorkshop, WorkshopError, orientativa } = require('../escritorio/taller-rev6.cjs');
const { makeEnsayos } = require('../escritorio/ensayos-e46.cjs');
const { evaluarConexion } = require('../escritorio/primeros-pasos.cjs');
const { esPerfil } = require('../escritorio/perfil-inmovilizador.cjs');
const { recogerVehiculo } = require('../escritorio/recoger-vehiculo.cjs');
const { crearInformes } = require('../escritorio/informes.cjs');
const { demoActions } = require('../escritorio/simulacion-rev6.cjs');
const {
  crearSesionTension,
  accionTensionDme,
  fichaTensionDme,
  leerRespuestaDme,
} = require('../escritorio/voltaje.cjs');
const { obd } = require('../escritorio/config.cjs');
const { crearCopiasNcs, cobertura, CopiaError } = require('../escritorio/copias-ncs.cjs');
const {
  crearCodificacionCoche,
  CodificacionError,
} = require('../escritorio/codificacion-coche.cjs');
const { crearComponentes } = require('../escritorio/componentes-coche.cjs');
const { TrabajoError } = require('../escritorio/trabajos-prg.cjs');
const { crearMapas, MapaError } = require('../escritorio/sesiones-mapas.cjs');
const {
  crearServicioAprendizaje,
  rutasAprendizaje,
} = require('../escritorio/aprendizaje-servicio.cjs');
const { crearServicioBanco, rutasBanco } = require('../escritorio/banco-servicio.cjs');
const { crearSesionCompleta, SesionError } = require('../escritorio/sesion-completa.cjs');
const { catalogoMods } = require('../escritorio/mods-e46.cjs');
const { crearActualizador } = require('../escritorio/actualizador.cjs');
const { crearPlataformaWindows } = require('../escritorio/actualizador-win.cjs');
const { cargarCredencial } = require('../escritorio/credencial-actualizador.cjs');
const ajuste = require('../escritorio/actualizaciones-config.json');

const projectRoot = path.join(__dirname, '..');
const uiAssets = Object.freeze({
  'app/actualizaciones-ui.js': 'text/javascript; charset=utf-8',
  'app/copias-ui.js': 'text/javascript; charset=utf-8',
  'app/codificacion-ui.js': 'text/javascript; charset=utf-8',
  'app/componentes-ui.js': 'text/javascript; charset=utf-8',
  'app/modo-taller.js': 'text/javascript; charset=utf-8',
  'app/mapas-ui.js': 'text/javascript; charset=utf-8',
  'app/sesion-ui.js': 'text/javascript; charset=utf-8',
  'app/aprendizaje-ui.js': 'text/javascript; charset=utf-8',
  'app/banco-ui.js': 'text/javascript; charset=utf-8',
  'app/mods-ui.js': 'text/javascript; charset=utf-8',
  'app/mapas-grafica.js': 'text/javascript; charset=utf-8',
  'app/banco-dme.js': 'text/javascript; charset=utf-8',
  'app/averias-taller.js': 'text/javascript; charset=utf-8',
  'app/plan-reparacion.js': 'text/javascript; charset=utf-8',
  'escritorio/estilo.css': 'text/css; charset=utf-8',
  'escritorio/fuentes/inter.woff2': 'font/woff2',
  'escritorio/fuentes/space-grotesk.woff2': 'font/woff2',
  'Primeros pasos.html': 'text/html; charset=utf-8',
  'Primeros pasos.pdf': 'application/pdf',
});
const legacyStatic = Object.freeze({
  'Banco.html': 'paginas/banco.html',
  'Codificacion.html': 'paginas/codificacion.html',
  'DME.html': 'paginas/dme.html',
  'Evaluacion.html': 'paginas/evaluacion.html',
  'Hardware.html': 'paginas/hardware.html',
  'Instalacion.html': 'paginas/instalacion.html',
  'Performance.html': 'paginas/performance.html',
  'Preparacion.html': 'paginas/preparacion.html',
  'TITÁN.html': 'paginas/titan.html',
  'Taller.html': 'paginas/taller.html',
  'banco analisis.js': 'paginas/banco-analisis.js',
  'banco ui.js': 'paginas/banco-ui.js',
  'buscar-checksum-ui.js': 'paginas/buscar-checksum-ui.js',
  'buscar-checksum.js': 'paginas/buscar-checksum.js',
  'checksums-ms43-ui.js': 'paginas/checksums-ms43-ui.js',
  'checksums-ms43.js': 'paginas/checksums-ms43.js',
  'codificacion-plan.js': 'paginas/codificacion-plan.js',
  'codificacion-ui.js': 'paginas/codificacion-ui.js',
  'dme oem.js': 'paginas/dme-oem.js',
  'dme vista.js': 'paginas/dme-vista.js',
  'firmware-ms43-ui.js': 'paginas/firmware-ms43-ui.js',
  'firmware-ms43.js': 'paginas/firmware-ms43.js',
  'mapa-bin-ui.js': 'paginas/mapa-bin-ui.js',
  'mapa-bin.js': 'paginas/mapa-bin.js',
  'mapas-demo.js': 'paginas/mapas-demo.js',
  'mapas-ui.js': 'paginas/mapas-ui.js',
  'mapas.js': 'paginas/mapas.js',
  'panel-rev5.js': 'paginas/panel-rev5.js',
  'preparacion-ui.js': 'paginas/preparacion-ui.js',
  'preparacion.js': 'paginas/preparacion.js',
  'prevuelo.js': 'paginas/prevuelo.js',
  'taller-ui.js': 'paginas/taller-ui.js',
  'taller.js': 'paginas/taller.js',
  'testo-demo.js': 'paginas/testo-demo.js',
  'testo-ui.js': 'paginas/testo-ui.js',
  'testo.js': 'paginas/testo.js',
  'trazas-ncs.js': 'paginas/trazas-ncs.js',
  'rev6-ui.js': 'app/rev6-ui.js',
  'agente ui.js': 'agente/ui.js',
});
const rutasCopias = Object.freeze({
  '/copias/estado': (copias, body) => copias.estado(body),
  '/copias/ncs/esperar': (copias, body) => copias.ncs.esperar(body.modulo),
  '/copias/ncs/revisar': (copias) => copias.ncs.revisar(),
  '/copias/ncs/cancelar': (copias) => copias.ncs.cancelar(),
  '/copias/zcs': (copias, body) => copias.ncs.guardarZcs(body),
});
const rutasCodificacion = Object.freeze({
  '/codificacion/leer': (c, { modulo }) => c.leer({ modulo }),
  '/codificacion/preparar': (c, { modulo, lectura, cambios }) =>
    c.preparar({ modulo, lectura: String(lectura), cambios }),
  '/codificacion/volver': (c, { modulo, copia }) => c.prepararCopia({ modulo, copia }),
  '/codificacion/grabar': (c, { plan, confirmado }) => c.grabar({ plan, confirmado }),
});
const TAMANOS_MAPA = Object.freeze(['32768', '65536', '524288']);
const rutasMapas = Object.freeze({
  '/mapas/leer': (m, { familia, completo, coche }) => m.leerCoche({ familia, completo, coche }),
  '/mapas/progreso': (m) => m.progreso(),
  '/mapas/cancelar': (m) => m.cancelar(),
  '/mapas/sesiones': (m) => ({ sesiones: m.sesiones(), nube: m.nube.estado() }),
  '/mapas/sesion': (m, { sesion }) => m.abrirSesion(sesion),
  '/mapas/tablas': (m, body) => m.tablas(body),
  '/mapas/tabla': (m, body) => m.tabla(body),
  '/mapas/menu': (m, body) => m.menu(body),
  '/mapas/mejoras': (m, body) => m.mejoras(body),
  '/mapas/repositorio': (m, body) => m.repositorio(body),
  '/mapas/probar': (m, body) => m.probar(body),
  '/mapas/proponer': (m, body) => m.proponer(body),
  '/mapas/novedades': (m) => m.novedades(),
  '/mapas/actualizar': (m) => m.actualizar(),
  '/mapas/nube': (m, body) =>
    Object.keys(body).length ? m.nube.configurar(body) : m.nube.sincronizar(),
});
const inlineJson = (x) => JSON.stringify(x).replaceAll('<', '\\u003c');
function parseBody(req, len, tope = 4096) {
  return new Promise((ok, no) => {
    const chunks = [];
    let size = 0;
    req.on('data', (data) => {
      size += data.length;
      if (size > len || size > tope) {
        no(Error('Tamaño'));
        return;
      }
      chunks.push(data);
    });
    req.on('error', no);
    req.on('end', () => {
      if (size !== len) return no(Error('Tamaño'));
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        no(e);
      }
    });
  });
}
function start(options = {}) {
  const key = randomBytes(32).toString('hex');
  const store = options.store || makeStore({ root: options.root || projectRoot });
  const catalogo = options.catalog || modules;
  const ncs = crearCopiasNcs({
    store,
    rutaTraza: options.rutaTrazaNcs,
    nombres: Object.fromEntries(Object.values(catalogo).map((m) => [m.id, m.nombre])),
  });
  const codificacion = crearCodificacionCoche({
    store,
    ...(options.datosNcs ? { datos: options.datosNcs } : {}),
    ...(options.runCodificacion ? { run: options.runCodificacion } : {}),
    ...(options.runGrupo ? { runGrupo: options.runGrupo } : {}),
  });
  const componentes = crearComponentes(options.runTrabajo ? { run: options.runTrabajo } : {});
  const mapas = crearMapas({
    root: options.root || projectRoot,
    ...(options.runMemoria ? { runMemoria: options.runMemoria } : {}),
    ...(options.descargarMs4x ? { descargar: options.descargarMs4x } : {}),
    // Con otra carpeta de datos (pruebas) no se busca el Drive del propietario.
    ...(options.root ? { buscarDrive: options.buscarDrive || (() => null) } : {}),
  });
  const aprendizaje = crearServicioAprendizaje({
    root: options.root || projectRoot,
    clock: options.clock,
    mapas,
    runRegistro: options.runRegistro,
    runGrupo: options.runGrupo,
  });
  const banco = crearServicioBanco({ aprendizaje, mapas, clock: options.clock || Date.now });
  // Las trazas de NCS son del coche: no completan la cobertura de una simulación ni del banco.
  const estadoCopias = ({ modo, destino }) => {
    if (!['demo', 'fisico'].includes(modo) || !['coche', 'banco'].includes(destino))
      throw new CopiaError('Modo o destino no válido.');
    return cobertura({
      catalogo: Object.values(catalogo),
      taller: workshop.estadoCopias({ modo, destino }),
      ncs: modo === 'fisico' && destino === 'coche' ? ncs : null,
    });
  };
  const ensayo = makeEnsayos({ clock: options.clock || Date.now });
  const workshop =
    options.workshop ||
    makeWorkshop({
      catalog: catalogo,
      runCatalog: options.runCatalog || bridge.runCatalog,
      runLsz: options.runLsz,
      runGrupo: options.runGrupo,
      copiaRestaurable: ({ modulo, ...sesion }) =>
        estadoCopias(sesion).modulos.find((m) => m.id === modulo)?.restaurable === true,
      store,
      clock: options.clock || Date.now,
    });
  const reportStore = crearInformes({
    root: path.join(options.root || projectRoot, 'informes'),
    clock: options.clock || Date.now,
  });
  const sesionCompleta = crearSesionCompleta({
    root: options.root || projectRoot,
    catalogo: publicCatalog(),
    ejecutar: async (solicitud) => {
      const r = await workshop.action(solicitud);
      if (identificaDme(solicitud) && r?.identidad) ultimaDme = 'respuesta';
      return r;
    },
    informes: {
      vehiculo: (datos) => registrarInformes(reportStore.vehiculo(datos)),
      leer: reportStore.leer,
    },
    codificacion,
    mapas,
    clock: options.clock || Date.now,
  });
  const informesDeSesion = new Set();
  let busy = false,
    ultimoEstado = null,
    ultimaDme = null;
  const erroresConexion = [];
  function guardarErrores(mensaje) {
    erroresConexion.push(String(mensaje).slice(0, 200));
    if (erroresConexion.length > 10) erroresConexion.shift();
  }
  function registrarInformes(ref) {
    for (const nombre of Object.values(ref)) {
      informesDeSesion.add(nombre);
      if (informesDeSesion.size > 64)
        informesDeSesion.delete(informesDeSesion.values().next().value);
    }
    return ref;
  }
  const sesionTension = { coche: crearSesionTension(), banco: crearSesionTension() };
  const fichaDme = fichaTensionDme(options.catalog || modules);
  let ultimaSonda = null,
    cableTension = null,
    destinoTension = 'coche',
    generacionCable = 0;
  const reloj = options.clock || Date.now;
  const TTL_SONDA_MS = 10000;
  const identificaDme = (x) =>
    !!cableTension &&
    x?.modo === 'fisico' &&
    x.destino === 'coche' &&
    x.modulo === 'motor' &&
    x.accion === 'identificar';
  async function medicion(c, { destino = destinoTension, sondear = false } = {}) {
    const id = c?.k === 0 && typeof c?.idK === 'string' && c.idK !== '' ? c.idK : null;
    if (id !== cableTension) {
      generacionCable++;
      sesionTension.coche.observar(null, null);
      sesionTension.banco.observar(null, null);
      ultimaSonda = null;
      cableTension = id;
      ultimaDme = null;
    }
    destinoTension = destino;
    const apto =
      !agent && destino === 'coche' && id && c.ediabasOK === true && !c.bmwAbiertos && fichaDme;
    if (!apto && destino === 'coche') ultimaSonda = null;
    const transcurrido = ultimaSonda ? reloj() - ultimaSonda.fecha : Number.POSITIVE_INFINITY;
    const vigente = transcurrido >= 0 && transcurrido < TTL_SONDA_MS;
    if (apto && sondear && !vigente) {
      const generacion = generacionCable;
      let datos = null;
      try {
        const sgbd = workshop.dmeLeida?.('coche');
        const r = await (options.runCatalog || bridge.runCatalog)(
          'motor',
          accionTensionDme,
          ...(sgbd ? [sgbd] : []),
        );
        datos = leerRespuestaDme(r, fichaTensionDme(options.catalog || modules, sgbd));
      } catch {}
      if (generacion !== generacionCable)
        return {
          tension: { valor: null, origen: 'desconocida' },
          tensionDmeDisponible: true,
          motivoTensionDme: 'sin-cable',
        };
      ultimaSonda = { fecha: reloj(), datos };
    }
    // La consulta de pantalla conserva el último dato del cable actual.
    // La admisión física siempre sondea de nuevo cuando caduca la muestra.
    const r = apto ? ultimaSonda?.datos : null;
    const sesion = sesionTension[destino];
    return {
      ...(!agent && destino === 'coche' && id && (r?.contacto === true || ultimaDme === 'respuesta')
        ? { contacto: true }
        : {}),
      tension: sesion.observar(destino === 'banco' ? id || 'banco-local' : id, r?.tension),
      tensionDmeDisponible: !!fichaDme && !agent && destino === 'coche',
      motivoTensionDme:
        destino === 'banco'
          ? 'banco-manual'
          : agent
            ? 'simulacion'
            : !fichaDme
              ? 'pendiente-ficha'
              : !id
                ? 'sin-cable'
                : c.bmwAbiertos
                  ? 'programa-bmw-abierto'
                  : r?.tension
                    ? null
                    : ultimaSonda
                      ? 'sin-tension-dme-verificada'
                      : 'pendiente-sondeo',
    };
  }
  async function estadoConexion(preferencias) {
    try {
      const [c, ok] = await readState();
      const signals = await medicion({ ...c, ediabasOK: ok }, preferencias);
      ultimoEstado = {
        pa: c.pa != null,
        k: c.k === 0,
        puerto: obd.puerto,
        ok,
        asistente: evaluarConexion({
          ftdi: c.ftdi,
          adaptadorOk: c.k === 0,
          ediabasOK: ok,
          programasBmwAbiertos: c.bmwAbiertos,
          dme: destinoTension === 'coche' ? ultimaDme : null,
          ...signals,
        }),
        ...signals,
      };
    } catch {
      const signals = await medicion(null, preferencias);
      guardarErrores('No se pudo comprobar el entorno local de diagnóstico.');
      ultimoEstado = {
        pa: false,
        k: false,
        ok: false,
        asistente: evaluarConexion({ dme: ultimaDme, ...signals }),
        ...signals,
      };
    }
    return ultimoEstado;
  }
  async function informeConexion() {
    const e = await estadoConexion();
    return registrarInformes(
      reportStore.conexion({
        origen: agent ? 'demo' : 'fisico',
        pasos: e.asistente.pasos,
        puerto: e.asistente.puertoDetectado,
        versiones: { Node: process.version },
        ediabas: {
          Configuración: e.ok === true ? 'Comprobada' : 'Sin confirmar',
          'Puerto esperado': obd.puerto,
        },
        errores: [...erroresConexion],
      }),
    );
  }
  async function informeVehiculo(req = { modo: 'demo' }, devolverLectura = false) {
    let { modo, destino = 'coche', tension = null, cargador = false, confirmado = false } = req;
    let tensionInforme = { valor: 13.8, origen: 'dme' };
    if (modo === 'fisico') {
      const m = await estadoConexion({ destino });
      tensionInforme = m.tension;
      tension = m.tension.valor;
      if (m.contacto === false) throw Object.assign(Error('Contacto quitado.'), { status: 409 });
    }
    const equipos = publicCatalog().map((m) =>
      modo === 'demo' ? { ...m, acciones: Object.values(demoActions(m.id)) } : m,
    );
    const data = await recogerVehiculo({
      catalogo: equipos,
      ejecutar: async (solicitud) => {
        const resultado = await workshop.action(solicitud);
        if (identificaDme(solicitud) && resultado?.modo === 'fisico' && resultado.identidad)
          ultimaDme = 'respuesta';
        return resultado;
      },
      modo,
      destino,
      tension,
      tensionInforme,
      inmovilizador: req.inmovilizador,
      cargador,
      confirmado,
    });
    const archivos = registrarInformes(reportStore.vehiculo(data));
    if (!devolverLectura) return archivos;
    return {
      ...archivos,
      lecturaPanel: {
        modo,
        destino,
        fecha: new Date(reloj()).toISOString(),
        modulos: data.modulos,
        tension: data.tension,
        inmovilizador: data.inmovilizador,
      },
    };
  }
  async function desdeAgente(fn) {
    if (busy) throw Object.assign(Error('Operación en curso.'), { status: 409 });
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  }
  const agent = options.agentDemo
    ? require('../agente/pasarela.cjs').createAgent({
        workshop,
        store,
        root: options.root || projectRoot,
        clock: options.clock || Date.now,
        ...options.agentDemo,
        comprobarInstalacion: () => desdeAgente(informeConexion),
        informeVehiculo: () => desdeAgente(() => informeVehiculo({ modo: 'demo' })),
      })
    : null;
  const readState = agent
    ? async () => [{ pa: null, k: null }, false]
    : options.readState ||
      (() => Promise.all([require('../escritorio/cables.cjs')(), bridge.check()]));
  let cerrandoPorActualizacion = false;
  const plataforma =
    !agent &&
    crearPlataformaWindows({
      root: projectRoot,
      async leerSeguridad() {
        // Solo un equipo sin cable de diagnosis conocido y sin herramientas BMW puede actualizar.
        // No se sondea el vehículo para descargar o instalar TITÁN.
        const c = await require('../escritorio/cables.cjs')();
        const desconectado =
          Array.isArray(c?.ftdi) &&
          c.ftdi.length === 0 &&
          c.pa === null &&
          c.k === null &&
          c.bmwAbiertos === false;
        return { busy, speed: desconectado ? 0 : null, stationary: desconectado };
      },
    });
  const actualizador =
    options.actualizador ||
    crearActualizador({
      versionActual: ajuste.version,
      repositorio: ajuste.repositorio,
      clavePublica:
        typeof ajuste.clavePublica === 'string' &&
        /^-----BEGIN PUBLIC KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(
          ajuste.clavePublica,
        )
          ? ajuste.clavePublica
          : null,
      cargarCredencial: () => cargarCredencial(ajuste.repositorio),
      platform: plataforma,
    });
  const rutasActualizador = Object.freeze({
    '/actualizaciones/buscar': ['buscar', false],
    '/actualizaciones/preparar': ['preparar', true],
    '/actualizaciones/instalar': ['solicitarInstalacion', true],
    '/actualizaciones/restaurar': ['solicitarVuelta', false],
  });
  async function estadoActualizaciones(send) {
    try {
      const s = await actualizador.estado();
      const version = (v) =>
        typeof v === 'string' &&
        /^(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})$/.test(v)
          ? v
          : null;
      const codigo = ['revertido', 'actualizado'].includes(s.aviso?.codigo) ? s.aviso.codigo : null;
      return send(200, {
        instalada: version(s.instalada),
        anterior: version(s.anterior),
        pendiente: ['instalacion', 'restauracion'].includes(s.pendiente) ? s.pendiente : null,
        disponible: s.disponible === true,
        puedeInstalar: s.puedeInstalar === true,
        aviso: codigo && version(s.aviso.version) ? { codigo, version: s.aviso.version } : null,
      });
    } catch {
      return send(503, { error: 'No se pudo consultar el estado de actualizaciones.' });
    }
  }

  // Las paginas locales se ven dentro del panel; ningun otro origen puede enmarcarlas.
  const enmarcable = {
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
  };
  function servirPagina(req, send) {
    if (req.url === '/')
      return send(
        200,
        Buffer.from(
          fs
            .readFileSync(path.join(__dirname, 'panel.html'), 'utf8')
            .replace('__SESSION__', key)
            .replace('__MODO_FISICO__', agent ? 'disabled' : 'selected')
            .replace('__MODO_DEMO__', agent ? 'selected' : '')
            .replace(
              '__AGENT_LINK__',
              agent
                ? '<small>Planes del agente: abre la ventana que inició el lanzador. Para reabrirla, reinicia TITÁN Agente.</small>'
                : '',
            )
            .replace('__REV6_CATALOG__', () => inlineJson(publicCatalog())),
        ),
        'text/html; charset=utf-8',
      );
    if (req.url === '/centro-ia') return abrirCentroIa(send);
    let name;
    try {
      name = decodeURIComponent(req.url.slice(1));
    } catch {
      return send(400, {});
    }
    if (Object.hasOwn(uiAssets, name)) {
      const asset = path.join(projectRoot, name);
      const stat = fs.lstatSync(asset, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.isSymbolicLink()) return send(404, {});
      return send(
        200,
        fs.readFileSync(asset),
        uiAssets[name],
        name === 'Primeros pasos.html'
          ? {
              'Content-Security-Policy':
                "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
            }
          : {},
      );
    }
    if (Object.hasOwn(legacyStatic, name)) {
      const target = legacyStatic[name];
      if (target.endsWith('.html'))
        return send(302, {}, 'application/json', { Location: '/' + target });
      name = target;
    }
    if (name.startsWith('app/') && name !== 'app/rev6-ui.js') return send(404, {});
    if (name.startsWith('agente/') && name !== 'agente/ui.js') return send(404, {});
    const m =
      /^(?:(?:media|paginas|app|agente)\/)?[\p{L}\d _.-]+\.(html|js|svg|jpg|webp|mp4)$/u.exec(name);
    if (!m || !name.includes('/') || name.startsWith('.') || name.includes('..'))
      return send(404, {});
    const file = path.join(projectRoot, name);
    if (!fs.existsSync(file) || fs.lstatSync(file).isSymbolicLink() || !fs.statSync(file).isFile())
      return send(404, {});
    return send(
      200,
      fs.readFileSync(file),
      {
        html: 'text/html; charset=utf-8',
        js: 'text/javascript',
        svg: 'image/svg+xml',
        jpg: 'image/jpeg',
        webp: 'image/webp',
        mp4: 'video/mp4',
      }[m[1]],
      name.startsWith('paginas/') && m[1] === 'html' ? enmarcable : {},
    );
  }

  // El servicio de IA es un proceso aparte: el taller funciona aunque no esté instalado.
  function abrirCentroIa(send) {
    const entrada = path.join(projectRoot, 'ia', 'centro.cjs');
    if (!fs.existsSync(entrada))
      return send(503, { error: 'El Centro de control IA no está instalado.' });
    require('node:child_process')
      .spawn(process.execPath, [entrada], { detached: true, stdio: 'ignore', windowsHide: true })
      .unref();
    return send(
      200,
      Buffer.from('<!doctype html><meta charset="utf-8"><p>Abriendo el Centro de control IA</p>'),
      'text/html; charset=utf-8',
    );
  }

  async function gestionarActualizacion(req, send) {
    if (agent)
      return send(403, { error: 'Gestiona actualizaciones desde TITÁN, no desde el agente.' });
    const [accion, conBody] = rutasActualizador[req.url],
      len = Number(req.headers['content-length'] || 0);
    if (
      conBody
        ? !Number.isSafeInteger(len) ||
          len < 2 ||
          len > 512 ||
          req.headers['content-type'] !== 'application/json'
        : len !== 0
    )
      return send(403, { error: 'Formato de solicitud no permitido.' });
    const muta = accion === 'solicitarInstalacion' || accion === 'solicitarVuelta';
    if (muta && (busy || cerrandoPorActualizacion))
      return send(409, { error: 'Hay una operación local en curso.', codigo: 'seguridad' });
    let body;
    if (conBody) {
      try {
        body = await parseBody(req, len);
        const campo = accion === 'preparar' ? 'version' : 'stageId';
        if (!body || Object.keys(body).length !== 1 || typeof body[campo] !== 'string')
          throw Error();
      } catch {
        return send(400, { error: 'Parámetros de actualización inválidos.' });
      }
    }
    if (muta && (busy || cerrandoPorActualizacion))
      return send(409, { error: 'Hay una operación local en curso.', codigo: 'seguridad' });
    if (muta) cerrandoPorActualizacion = true;
    try {
      return send(200, await actualizador[accion](body));
    } catch (e) {
      if (muta) cerrandoPorActualizacion = false;
      return send(['seguridad', 'pendiente'].includes(e?.code) ? 409 : 503, {
        error: e?.code ? e.message : 'No se completó la actualización.',
        codigo: e?.code || 'local',
      });
    }
  }

  // Los BIN no pasan por el lector JSON, el agente o los registros de diagnóstico.
  async function conservarOriginal(req, send) {
    if (
      agent ||
      req.headers['content-type'] !== 'application/octet-stream' ||
      req.headers['content-length'] !== '524288'
    )
      return send(403, { error: 'Se requiere un BIN completo en el taller local.' });
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    try {
      const partes = [];
      for await (const parte of req) partes.push(parte);
      return send(200, store.conservarOriginalDme(Buffer.concat(partes)));
    } catch {
      return send(422, {
        error: 'Revisa la lectura MS43 y el archivo local. No se validó la copia.',
      });
    } finally {
      busy = false;
    }
  }

  async function historialBanco(req, send, len) {
    if (agent) return send(403, { error: 'Historial exclusivo del taller local.' });
    if (busy) return send(409, { error: 'Operación en curso.' });
    try {
      const datos = await parseBody(req, len);
      return send(200, store.historialBanco(datos, req.url.endsWith('/guardar')));
    } catch {
      return send(422, {
        error: 'Revisa los campos, evita datos de bastidor y comprueba la carpeta Conocimiento.',
      });
    }
  }

  async function gestionarCopias(req, send, len) {
    if (agent) return send(403, { error: 'Las copias se gestionan desde el taller local.' });
    try {
      const body = await parseBody(req, len);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        throw new CopiaError('Solicitud no válida.');
      return send(200, rutasCopias[req.url]({ estado: estadoCopias, ncs }, body));
    } catch (e) {
      return e instanceof CopiaError
        ? send(422, { error: e.message })
        : send(500, { error: 'No se pudo guardar o comprobar la copia.' });
    }
  }

  /* La comprobación del cable dura unos segundos: se espera a que acabe en vez de rechazar el botón. */
  async function esperarTurno() {
    const limite = Date.now() + 12000;
    while (busy && Date.now() < limite) await new Promise((ok) => setTimeout(ok, 100));
  }

  async function gestionarCodificacion(req, send, len) {
    if (agent) return send(403, { error: 'La simulación no codifica módulos.' });
    await esperarTurno();
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    try {
      const body = await parseBody(req, len, 65536);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return send(400, { error: 'Solicitud no válida.' });
      return send(200, await rutasCodificacion[req.url](codificacion, body));
    } catch (e) {
      return e instanceof CodificacionError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se completó la codificación.' });
    } finally {
      busy = false;
    }
  }

  /* Para saber qué se puede mover, primero se pregunta al coche qué módulo lleva. */
  async function gestionarComponentes(req, send, len) {
    if (agent) return send(403, { error: 'La simulación no mueve componentes.' });
    await esperarTurno();
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    try {
      const body = await parseBody(req, len);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return send(400, { error: 'Solicitud no válida.' });
      const { modulo, sgbd, prueba, opcion, confirmado } = body;
      if (req.url === '/componentes/probar')
        return send(200, await componentes.probar({ modulo, sgbd, prueba, opcion, confirmado }));
      const r = await workshop.action({
        modo: 'fisico',
        destino: 'coche',
        modulo,
        accion: modulo === 'luces' ? 'leer-averias' : 'identificar',
        confirmado: true,
      });
      return send(200, componentes.lista(modulo, r.variante));
    } catch (e) {
      return e instanceof TrabajoError || e instanceof WorkshopError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se completó la prueba.' });
    } finally {
      busy = false;
    }
  }

  /* Leer el coche tarda minutos: contesta al momento y la pantalla pregunta por el avance. */
  async function leerMapa(body, send) {
    if (agent || body.modo !== 'fisico')
      return send(403, { error: 'La lectura de mapas requiere el modo Coche real.' });
    if (body.familia === 'MS42') return send(409, { error: mapas.avisoMS42 });
    await esperarTurno();
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    const lectura = rutasMapas['/mapas/leer'](mapas, body).finally(() => {
      busy = false;
    });
    lectura.catch(() => {});
    return send(202, mapas.progreso());
  }
  async function gestionarMapas(req, send, len) {
    if (agent) return send(403, { error: 'Los mapas se trabajan desde el taller local.' });
    try {
      const body = await parseBody(req, len, 65536);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return send(400, { error: 'Solicitud no válida.' });
      if (req.url === '/mapas/leer') return await leerMapa(body, send);
      if (req.url === '/mapas/archivo')
        return send(200, mapas.archivo(body), 'application/octet-stream');
      return send(200, await rutasMapas[req.url](mapas, body));
    } catch (e) {
      return e instanceof MapaError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se completó el trabajo con el mapa.' });
    }
  }
  /* Aprendizaje: lo que mide el propietario en su coche. Grabar usa el cable y tarda. */
  async function grabarMarcha(body, send) {
    await esperarTurno();
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    let fin;
    try {
      // Un coche que no existe falla aquí mismo; lo demás se ve en el avance.
      fin = aprendizaje.grabar(body);
    } catch (e) {
      busy = false;
      throw e;
    }
    const acaba = fin.finally(() => {
      busy = false;
    });
    acaba.catch(() => {});
    await Promise.race([acaba, new Promise((ok) => setTimeout(ok, 50))]);
    return send(202, aprendizaje.registro.progreso());
  }
  async function gestionarAprendizaje(req, send, len) {
    if (agent) return send(403, { error: 'El aprendizaje usa el coche real.' });
    try {
      const body = await parseBody(req, len, 65536);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return send(400, { error: 'Solicitud no válida.' });
      if (req.url === '/aprendizaje/grabar') return await grabarMarcha(body, send);
      return send(200, await rutasAprendizaje[req.url](aprendizaje, body));
    } catch (e) {
      return e instanceof MapaError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se completó el trabajo de aprendizaje.' });
    }
  }
  /* Banco virtual: cálculo sobre copias en memoria. No usa el cable ni graba en el coche. */
  async function gestionarBanco(req, send, len) {
    if (agent) return send(403, { error: 'El banco virtual se trabaja desde el taller local.' });
    try {
      const body = await parseBody(req, len, 65536);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return send(400, { error: 'Solicitud no válida.' });
      return send(200, await rutasBanco[req.url](banco, body));
    } catch (e) {
      return e instanceof MapaError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se completó el trabajo del banco virtual.' });
    }
  }
  /* Informe del banco virtual: estado, predicciones, lanzadas y banco de potencia, con su
     incertidumbre y procedencia. Es un informe local; no graba nada en el coche. */
  async function informeBanco(req, send, len) {
    if (agent) return send(403, { error: 'El banco virtual se trabaja desde el taller local.' });
    try {
      const body = await parseBody(req, len, 65536);
      if (!body || typeof body.coche !== 'string') return send(400, { error: 'Indica el coche.' });
      const estado = await banco.get({ coche: body.coche });
      const lanzadas = await banco.lanzadas({ coche: body.coche }).catch(() => null);
      return send(
        200,
        registrarInformes(reportStore.banco({ origen: 'fisico', estado, lanzadas })),
      );
    } catch (e) {
      return e instanceof MapaError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se generó el informe del banco virtual.' });
    }
  }
  async function importarRegistro(req, send) {
    const len = Number(req.headers['content-length']);
    if (
      agent ||
      req.headers['content-type'] !== 'text/csv' ||
      !Number.isSafeInteger(len) ||
      len < 2 ||
      len > 8 * 1024 * 1024
    )
      return send(422, { error: 'El registro tiene que ser un CSV de 8 MB como mucho.' });
    try {
      const partes = [];
      let size = 0;
      for await (const p of req) {
        size += p.length;
        if (size > len) return send(400, { error: 'Tamaño no válido.' });
        partes.push(p);
      }
      let nombre = '';
      try {
        nombre = decodeURIComponent(String(req.headers['x-nombre'] ?? ''));
      } catch {}
      const texto = Buffer.concat(partes).toString('utf8');
      return send(200, aprendizaje.registro.importar({ nombre, texto }));
    } catch (e) {
      return e instanceof MapaError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se pudo abrir el registro.' });
    }
  }
  /* Sesión completa: tarda minutos, así que contesta al momento y se pregunta por el avance. */
  async function empezarSesion({ mapa, coche }, send) {
    await esperarTurno();
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    let enMarcha = false;
    try {
      const e = await estadoConexion({ destino: 'coche' });
      if (!e.k) return send(503, { error: 'No se detecta el cable. Enchúfalo al PC.' });
      if (!e.ok) return send(503, { error: 'EDIABAS no está listo. Pulsa «Revisar conexión».' });
      if (e.contacto === false) return send(409, { error: 'Pon el contacto, sin arrancar.' });
      const fin = sesionCompleta.iniciar({ mapa, coche });
      enMarcha = true;
      void fin.finally(() => {
        busy = false;
      });
      return send(202, sesionCompleta.progreso());
    } finally {
      if (!enMarcha) busy = false;
    }
  }
  async function gestionarSesion(req, send, len) {
    if (agent) return send(403, { error: 'La sesión completa lee el coche real.' });
    try {
      const body = await parseBody(req, len);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return send(400, { error: 'Solicitud no válida.' });
      if (req.url === '/sesion/empezar') return await empezarSesion(body, send);
      return send(
        200,
        req.url === '/sesion/cancelar' ? sesionCompleta.cancelar() : sesionCompleta.progreso(),
      );
    } catch (e) {
      return e instanceof SesionError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se pudo empezar la sesión.' });
    }
  }
  /* El archivo llega tal cual; el nombre y el coche, en cabeceras, solo para identificar la sesión. */
  async function abrirMapa(req, send) {
    if (
      agent ||
      req.headers['content-type'] !== 'application/octet-stream' ||
      !TAMANOS_MAPA.includes(req.headers['content-length'])
    )
      return send(422, {
        error:
          'Ese archivo no es una lectura de MS42 o MS43: tiene que medir 512, 64 o 32 KB justos.',
      });
    try {
      const partes = [];
      for await (const parte of req) partes.push(parte);
      const nombre = decodeURIComponent(String(req.headers['x-nombre'] || '').slice(0, 600));
      return send(200, mapas.guardar(Buffer.concat(partes), { procedencia: 'archivo', nombre }));
    } catch (e) {
      return e instanceof MapaError
        ? send(e.status, { error: e.message })
        : send(500, { error: 'No se pudo guardar el mapa.' });
    }
  }

  async function verificarHerramientas(send) {
    if (agent || busy)
      return send(403, { error: 'Verificación disponible en el taller local en reposo.' });
    try {
      const inpa = await require('../escritorio/inpa.cjs')(false);
      const util = await require('../escritorio/utilidades.cjs')('estado');
      return send(200, {
        INPA: inpa.ready === true,
        Tool32: util.tool32 === true,
        'NCS Expert': util.ncs === true,
        WinKFP: util.winkfp === true,
      });
    } catch {
      return send(503, { error: 'No se pudo verificar el entorno local.' });
    }
  }

  function primerosPasos(send) {
    const conectado = agent?.conexionActiva?.() === true;
    return send(200, {
      iaConectada: conectado,
      agenteDisponible: !!agent,
      guia: '/Primeros%20pasos.html',
      receta: conectado ? 'Puesta en marcha' : null,
    });
  }

  async function atenderTension(req, send, body) {
    if (agent) return send(403, { error: 'El agente solo admite simulación.' });
    const manual = req.url === '/tension/manual';
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((k) => !(manual ? ['valor', 'destino'] : ['destino']).includes(k)) ||
      (manual && typeof body.valor !== 'number') ||
      (body.destino !== undefined && !['coche', 'banco'].includes(body.destino))
    )
      return send(400, { error: 'Solicitud de tensión no válida.' });
    const destino = body.destino ?? 'coche';
    const e = await estadoConexion({ destino, sondear: true });
    if (!manual) return send(200, e);
    const registro = sesionTension[destino].declarar(body.valor);
    return registro.error ? send(registro.status, { error: registro.error }) : send(200, registro);
  }

  function enviarInforme(req, send, body) {
    if (!body || Object.keys(body).length !== 1 || !informesDeSesion.has(body.archivo))
      return send(404, { error: 'Informe no generado en esta sesión.' });
    return send(
      200,
      reportStore.leer(body.archivo),
      body.archivo.endsWith('.pdf') ? 'application/pdf' : 'text/html; charset=utf-8',
      {
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(body.archivo),
      },
    );
  }

  async function generarInformeVehiculo(req, send, body) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (k) =>
          !['modo', 'destino', 'tension', 'cargador', 'confirmado', 'inmovilizador'].includes(k),
      ) ||
      !['demo', 'fisico'].includes(body.modo) ||
      (Object.hasOwn(body, 'inmovilizador') && !esPerfil(body.inmovilizador)) ||
      (body.destino !== undefined && !['coche', 'banco'].includes(body.destino)) ||
      (body.cargador !== undefined && typeof body.cargador !== 'boolean') ||
      (body.tension != null &&
        (typeof body.tension !== 'number' ||
          !Number.isFinite(body.tension) ||
          body.tension < 0 ||
          body.tension > 30))
    )
      return send(400, { error: 'Solicitud de informe no válida.' });
    if (body.modo === 'fisico' && (agent || body.confirmado !== true))
      return send(403, {
        error: 'Confirma la lectura física fuera del agente antes de generar el informe.',
      });
    return send(200, await informeVehiculo(body, true));
  }

  function atenderEnsayo(req, send, body) {
    try {
      return send(200, ensayo(body));
    } catch (e) {
      if (Number.isInteger(e.status)) return send(e.status, { error: e.message });
      throw e;
    }
  }

  async function atenderTaller(req, send, body) {
    if (agent && body?.modo === 'fisico')
      return send(403, { error: 'El lanzador de agente solo admite simulación.' });
    if (
      req.url === '/dme/ident' &&
      (body?.modo !== 'fisico' || body?.modulo !== 'motor' || body?.accion !== 'identificar')
    )
      return send(403, { error: 'Solo se admite identificación del motor.' });
    if (body?.modo === 'fisico') {
      if (
        body.modulo === 'luces' &&
        (Object.keys(body).some(
          (k) =>
            !['modo', 'modulo', 'accion', 'tension', 'cargador', 'confirmado', 'destino'].includes(
              k,
            ),
        ) ||
          body.confirmado !== true)
      )
        return send(403, { error: 'Confirma la acción sin argumentos libres.' });
      if (!['coche', 'banco'].includes(body.destino))
        return send(400, { error: 'Destino no válido.' });
      await estadoConexion({ destino: body.destino });
    }
    try {
      const r = await workshop.action(body);
      if (identificaDme(body) && r?.modo === 'fisico' && r.identidad) ultimaDme = 'respuesta';
      return send(200, r);
    } catch (e) {
      if (identificaDme(body) && e?.status >= 500) ultimaDme = 'sin-respuesta';
      throw e;
    }
  }

  async function atenderHerramienta(req, send) {
    if (req.url === '/estado') return send(200, await estadoConexion());
    if (req.url === '/informes/conexion') return send(200, await informeConexion());
    if (req.url === '/cable/preparar')
      return agent
        ? send(403, { error: 'La simulación no cambia la configuración del PC.' })
        : send(200, await (options.prepararCable || require('../escritorio/preparar-cable.cjs'))());
    if (agent && ['/inpa', '/ncs', '/winkfp', '/tool32', '/ncsdummy'].includes(req.url))
      return send(403, { error: 'Herramientas BMW deshabilitadas con el agente simulado.' });
    if (req.url === '/inpa') return send(200, await require('../escritorio/inpa.cjs')(true));
    if (['/ncs', '/winkfp', '/tool32', '/ncsdummy'].includes(req.url)) {
      try {
        return send(200, await require('../escritorio/utilidades.cjs')(req.url.slice(1)));
      } catch {
        return send(503, {
          error: 'No se pudo abrir: el programa no está instalado donde TITÁN lo espera.',
        });
      }
    }
    return send(403, { error: 'Ruta no permitida.' });
  }

  function responderError(req, send, e) {
    if (req.url === '/taller/accion' || req.url === '/dme/ident')
      guardarErrores(e instanceof WorkshopError ? e.message : 'Error local de diagnosis.');
    if (!(e instanceof WorkshopError) && [409, 422].includes(e?.status))
      return send(e.status, { error: e.message });
    return e instanceof WorkshopError
      ? send(e.status, {
          error: e.message,
          ...(Array.isArray(e.intentosAllBlocks)
            ? { intentosAllBlocks: e.intentosAllBlocks, estadoLectura: e.estadoLectura }
            : {}),
          ...(e.original === undefined
            ? {}
            : { original: e.original, orientativa: orientativa(e.original) }),
        })
      : send(503, { error: 'No se completó el trabajo o no se pudo guardar su registro local.' });
  }

  const rutasConDatos = Object.freeze({
    '/tension/manual': atenderTension,
    '/tension/medir': atenderTension,
    '/informes/archivo': enviarInforme,
    '/informes/vehiculo': generarInformeVehiculo,
    '/taller/ensayo': atenderEnsayo,
    '/taller/accion': atenderTaller,
    '/dme/ident': atenderTaller,
  });
  // Comprueban por su cuenta si hay otro trabajo en curso.
  const rutasPropias = Object.freeze({
    '/mods/lista': (req, send) => {
      req.resume();
      return send(200, catalogoMods());
    },
    '/banco/casos': historialBanco,
    '/banco/casos/guardar': historialBanco,
    ...Object.fromEntries(Object.keys(rutasCopias).map((ruta) => [ruta, gestionarCopias])),
    ...Object.fromEntries(
      Object.keys(rutasCodificacion).map((ruta) => [ruta, gestionarCodificacion]),
    ),
    '/componentes/lista': gestionarComponentes,
    '/sesion/empezar': gestionarSesion,
    '/sesion/progreso': gestionarSesion,
    '/sesion/cancelar': gestionarSesion,
    '/componentes/probar': gestionarComponentes,
    ...Object.fromEntries(
      [...Object.keys(rutasAprendizaje), '/aprendizaje/grabar'].map((ruta) => [
        ruta,
        gestionarAprendizaje,
      ]),
    ),
    ...Object.fromEntries(
      [...Object.keys(rutasMapas), '/mapas/archivo'].map((ruta) => [ruta, gestionarMapas]),
    ),
    ...Object.fromEntries(Object.keys(rutasBanco).map((ruta) => [ruta, gestionarBanco])),
    '/banco/informe': informeBanco,
  });
  const server = http.createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    const send = (code, msg, type = 'application/json', headers = {}) => {
      res.writeHead(code, {
        ...headers,
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          headers['Content-Security-Policy'] ??
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(Buffer.isBuffer(msg) ? msg : JSON.stringify(msg));
    };
    if (req.headers.host !== host) return send(403, {});
    if (agent?.accepts(req.url)) return agent.handle(req, send, host);
    if (req.url?.startsWith('/agente/') && req.url !== '/agente/ui.js')
      return send(403, { error: 'Abre TITÁN Agente en simulación.' });
    if (req.method === 'GET')
      return req.url === '/actualizaciones/estado'
        ? estadoActualizaciones(send)
        : servirPagina(req, send);
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['x-session'] !== key ||
      req.headers['transfer-encoding']
    )
      return send(403, { error: 'Solicitud local no autorizada.' });
    if (Object.hasOwn(rutasActualizador, req.url)) return gestionarActualizacion(req, send);
    if (cerrandoPorActualizacion)
      return send(409, { error: 'Hay una actualización pendiente. Cierra TITÁN.' });
    if (req.url === '/banco/original-ms43') return conservarOriginal(req, send);
    if (req.url === '/mapas/abrir') return abrirMapa(req, send);
    if (req.url === '/aprendizaje/importar') return importarRegistro(req, send);
    const conDatos = Object.hasOwn(rutasConDatos, req.url),
      propia = Object.hasOwn(rutasPropias, req.url);
    const len = Number(req.headers['content-length']);
    if (conDatos || propia) {
      if (
        !Number.isSafeInteger(len) ||
        len < 2 ||
        len > (/^\/(?:mapas|aprendizaje|codificacion|banco)\//.test(req.url) ? 65536 : 4096) ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403, { error: 'Formato de solicitud no permitido.' });
    } else if (len !== 0) return send(403, { error: 'Esta ruta no acepta parámetros.' });
    if (propia) return rutasPropias[req.url](req, send, len);
    if (req.url === '/pc/herramientas') return verificarHerramientas(send);
    if (req.url === '/primeros-pasos/estado') return primerosPasos(send);
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    try {
      if (!conDatos) return await atenderHerramienta(req, send);
      let body;
      try {
        body = await parseBody(req, len);
      } catch {
        return send(400, { error: 'Datos JSON no válidos.' });
      }
      return await rutasConDatos[req.url](req, send, body);
    } catch (e) {
      return responderError(req, send, e);
    } finally {
      busy = false;
    }
  });
  if (require.main === module && !agent) void mapas.nube.sincronizar();
  server.listen(0, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    if (agent) {
      try {
        agent.start(server.address().port);
      } catch {
        console.error('No se pudo crear el permiso privado del agente.');
        server.close();
        if (require.main === module) process.exitCode = 1;
        return;
      }
    }
    console.log(url); // No incluir la clave del panel en ninguna salida.
    const entry = agent ? new URL(agent.launchPath(), url).href : url;
    if (
      !options.ventanaNativa &&
      (require.main === module || typeof options.openBrowser === 'function')
    )
      void (options.openBrowser || require('./browser.cjs'))(entry);
    else if (options.ventanaNativa && agent)
      process.stdout.write('TITAN_AGENT_READY ' + entry + '\n');
  });
  if (agent) {
    server.once('close', () => agent.close());
    if (require.main === module) {
      process.once('exit', () => agent.close());
      const stop = () => {
        agent.close();
        server.close();
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    }
  }
  return server;
}
function pedirPin() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function')
    return Promise.reject(Error('Abre el lanzador en una ventana de Windows.'));
  return new Promise((ok, no) => {
    let pin = '';
    const done = () => {
      process.stdin.off('data', read);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
    };
    function read(chunk) {
      for (const ch of chunk.toString('utf8')) {
        if (ch === '\u0003') {
          done();
          pin = '';
          no(Error('Agente cancelado.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          if (!/^\d{4,12}$/.test(pin)) {
            pin = '';
            process.stdout.write('\nEl PIN debe tener 4 cifras. Vuelve a introducirlo: ');
            continue;
          }
          done();
          ok(pin);
          pin = '';
          return;
        }
        if (ch === '\b' || ch === '\u007F') pin = pin.slice(0, -1);
        else if (/^\d$/.test(ch) && pin.length < 12) pin += ch;
      }
    }
    process.stdout.write(
      'Introduce un PIN nuevo de 4 cifras para esta sesión simulada (no se muestra): ',
    );
    process.stdin.setRawMode(true);
    process.stdin.on('data', read);
    process.stdin.resume();
  });
}
function recibirPinVentana() {
  if (process.stdin.isTTY || process.stdout.isTTY)
    return Promise.reject(Error('Este modo requiere el lanzador nativo de TITÁN.'));
  return new Promise((ok, no) => {
    let data = '',
      finished = false;
    const timer = setTimeout(() => end(null), 8000);
    function end(pin) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      process.stdin.off('data', read);
      process.stdin.off('end', eof);
      process.stdin.off('error', eof);
      process.stdin.pause();
      data = '';
      if (pin) ok(pin);
      else no(Error('No se recibió un PIN válido del lanzador. No se inició TITÁN.'));
    }
    function eof() {
      end(null);
    }
    function read(chunk) {
      data += chunk.toString('utf8');
      if (data.length > 14) {
        end(null);
        return;
      }
      if (!data.includes('\n')) return;
      const line = /^([0-9]{4,12})\r?\n$/.exec(data);
      end(line?.[1] ?? null);
    }
    process.stdin.on('data', read);
    process.stdin.once('end', eof);
    process.stdin.once('error', eof);
    process.stdin.resume();
  });
}
if (require.main === module) {
  const mode = process.argv.slice(2);
  if (mode.length === 1 && mode[0] === '--agente-demo')
    void pedirPin()
      .then((pin) => start({ agentDemo: { pin } }))
      .catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
      });
  else if (mode.length === 1 && mode[0] === '--agente-ventana')
    void recibirPinVentana()
      .then((pin) => start({ agentDemo: { pin }, ventanaNativa: true }))
      .catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
      });
  else if (!mode.length) start({ ventanaNativa: process.env.TITAN_LANZADOR === '1' });
  else {
    console.error('Modo de inicio no permitido.');
    process.exitCode = 1;
  }
}
module.exports = start;
