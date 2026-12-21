'use strict';
const { obd } = require('../escritorio/config.cjs');
const fs = require('node:fs'),
  path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { tools, resources, chatTools, chatResources, valid } = require('./contrato.cjs');
const { equal, issue, publish } = require('./token.cjs');
const { crearMotor } = require('./planes.cjs');
const { crearVirtual } = require('./virtual.cjs');
const { expediente } = require('./expediente-ia.cjs');
const { redacted, redactText } = require('../escritorio/almacen-rev6.cjs');
const { orientativa } = require('../escritorio/taller-rev6.cjs');
const { analizar } = require('../paginas/banco-analisis.js');
const limites = require('../escritorio/limites-mapas.json');
const catalogo = require('../escritorio/catalogo-rev6.cjs');
const glosario = require('../escritorio/glosario-de.json');
const fichas = require('../docs/fichas/inventario-ampliado.json');
const allowed = new Map(tools.map((x) => [x.name, x]));
const knownRes = new Set(resources.map((x) => x.uri));
const fixture = {
  modelo: 'BMW 330Ci E46',
  ano: 2001,
  motor: 'M54B30',
  dme: 'MS43',
  caja: 'convertida a manual',
  donantes: ['GM5', 'módulo de luces'],
  banco: 'cuadro Bosch M3',
};
const shaText = (s) => createHash('sha256').update(s).digest('hex');
const isObject = (x) => x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) =>
  isObject(x) && Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k));
const ref = (x) => typeof x === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(x);
function err(status, message) {
  return Object.assign(Error(message), { status });
}
function leerBody(req, max = 65536) {
  return new Promise((ok, no) => {
    const n = Number(req.headers['content-length']);
    if (
      !Number.isSafeInteger(n) ||
      n < 2 ||
      n > max ||
      req.headers['transfer-encoding'] ||
      req.headers['content-type'] !== 'application/json'
    ) {
      req.resume();
      no(err(400, 'JSON local no válido.'));
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', (x) => {
      size += x.length;
      if (size <= n) chunks.push(x);
    });
    req.on('error', () => no(err(400, 'Solicitud incompleta.')));
    req.on('aborted', () => no(err(400, 'Solicitud incompleta.')));
    req.on('end', () => {
      if (size !== n) {
        no(err(400, 'Tamaño no válido.'));
        return;
      }
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        no(err(400, 'JSON local no válido.'));
      }
    });
  });
}
function createAgent({
  workshop,
  store,
  root = path.join(__dirname, '..'),
  pin,
  clock = Date.now,
  credentials = issue(),
  browserKey = issue().token,
  launchKey = issue().token,
  noTokenFile = false,
  localAppData,
  comprobarInstalacion,
  informeVehiculo,
}) {
  const copies = new Map(),
    history = [],
    simulated = new Map(),
    versionLog = [],
    capturasSalud = [],
    virtual = crearVirtual({ clock });
  let bank = null,
    locked = false,
    ready = noTokenFile,
    clearToken = () => {},
    panelAbierto = false,
    ultimaConsultaLocal = null;
  const vigenciaConexionMs = 5 * 60 * 1000;
  const anotarConsultaLocal = (chat) => {
    if (!chat && !noTokenFile) ultimaConsultaLocal = clock();
  };
  function conexionActiva() {
    const elapsed = ultimaConsultaLocal === null ? -1 : clock() - ultimaConsultaLocal;
    return ready && elapsed >= 0 && elapsed < vigenciaConexionMs;
  }
  function log(x) {
    const limited = redacted({ fecha: new Date(clock()).toISOString(), modo: 'demo', ...x });
    store.registrar(limited);
    return limited;
  }
  const list = () => [...copies.values()].slice(-100);
  function registrarCopiaDemo(modulo, out) {
    const copy = out?.copia;
    if (out?.modo !== 'demo' || typeof copy?.sha256 !== 'string') return;
    const same = list().find(
      (x) => x.modulo === modulo && x.variante === out.variante && x.huella === copy.sha256,
    );
    if (same) copies.delete(same.id);
    const id = same?.id ?? randomUUID();
    copies.set(id, { id, modulo, variante: out.variante, huella: copy.sha256 });
  }
  const panelAudit = (e) =>
    log({
      tipo: 'plan local',
      evento: e?.evento ?? 'control',
      id: e?.id ?? e?.planId ?? null,
      actor: e?.actor ?? 'usuario local en simulación',
      resultado: e?.estado ?? null,
    });
  const motor = crearMotor({
    clock,
    pin,
    readSafety: async ({ paso }) => {
      const copy = list().findLast((x) => x.modulo === paso.modulo);
      const verificada =
        !virtual.resumen().disponible &&
        !!copy &&
        workshop.verificarCopiaAgente?.({ modulo: paso.modulo, sha256: copy.huella }) === true;
      return {
        conectado: true,
        contacto: true,
        velocidad: 0,
        tension: 13.4,
        cargador: true,
        cable: 'K+DCAN',
        puerto: obd.puerto,
        temperatura: 80,
        averiaCritica: false,
        enchufado: true,
        sinSuspension: true,
        copia: { verificada, mismaSesion: verificada, modulo: paso.modulo },
        banco: {
          pieza: ['motor', 'cuadro'].includes(paso.modulo),
          verificado: false,
          enBanco: true,
        },
      };
    },
    actualizarCopia: async ({ modo, paso }) => {
      if (modo !== 'demo' || virtual.resumen().disponible) return false;
      const r = await workshop.refrescarCopiaAgente?.({ modulo: paso.modulo });
      const ok =
        r?.modo === 'demo' &&
        !!r?.identidad &&
        workshop.verificarCopiaAgente?.({ modulo: paso.modulo, sha256: r?.copia?.sha256 }) === true;
      if (ok) registrarCopiaDemo(paso.modulo, r);
      return ok;
    },
    runStep: async ({ modo, paso, indice }) => {
      if (modo !== 'demo') throw Error('Solo simulación.');
      if (paso.tipo === 'borrado-averias') {
        const out = await workshop.action({
          modo: 'demo',
          modulo: paso.modulo,
          accion: 'borrar-averias',
          destino: 'banco',
          confirmado: true,
        });
        const post = await workshop.action({
          modo: 'demo',
          modulo: paso.modulo,
          accion: 'leer-averias',
          destino: 'banco',
        });
        return {
          esperado: { cuenta: 0 },
          observado: {
            cuenta: Array.isArray(post?.averias) && out?.modo === 'demo' ? post.averias.length : -1,
          },
        };
      }
      if (paso.tipo === 'actuador')
        return { esperado: { prueba: 'demostracion' }, observado: { prueba: 'demostracion' } };
      const key = paso.modulo;
      const before = simulated.get(key) ?? 0;
      let esperado = before + 1,
        motivo = paso.tipo;
      if (paso.tipo === 'vuelta-atras') {
        const prev = versionLog.find((x) => x.id === paso.version && x.modulo === key);
        if (!prev) throw Error('Versión simulada desconocida de este módulo.');
        esperado = prev.estado;
        motivo = 'vuelta a una versión simulada';
      }
      if (!versionLog.some((v) => v.modulo === key && v.estado === before)) {
        versionLog.push({
          id: randomUUID(),
          modulo: key,
          estado: before,
          fecha: new Date(clock()).toISOString(),
          origen: 'simulado',
          motivo: 'estado inicial local',
          huella: shaText(JSON.stringify({ key, estado: before })),
          aprobador: 'no aplica',
        });
      }
      simulated.set(key, esperado);
      const observed = simulated.get(key);
      if (observed === esperado) {
        const rec = {
          id: randomUUID(),
          modulo: key,
          estado: observed,
          fecha: new Date(clock()).toISOString(),
          origen: 'simulado',
          motivo,
          huella: shaText(JSON.stringify({ key, estado: observed })),
          diferencias: { antes: before, despues: observed },
          aprobador: 'PIN local',
        };
        versionLog.push(rec);
        if (versionLog.length > 200) versionLog.shift();
        log({ tipo: 'versión de módulo simulada', ...rec });
      }
      return { esperado: { estado: esperado }, observado: { estado: observed } };
    },
    audit: panelAudit,
  });
  const diario = expediente({ root, clock, motor });
  const resumenVirtual = () => {
    const s = virtual.resumen();
    return { ...s, modo: 'simulacion', activo: s.disponible === true };
  };
  function anotarSalud() {
    const s = resumenVirtual();
    if (s.origen !== 'aportado') return;
    const variante = virtual.leer('ident', 'motor').datos?.variante;
    const datos = virtual.leer('canales', 'motor', { soloResumen: true }).datos ?? {};
    if (!variante) return;
    const canales = {};
    for (const k of ['mezclaB1', 'mezclaB2', 'retardoPicado', 'octanaje'])
      if (Number.isFinite(datos[k]?.mediana))
        canales[k] = { mediana: datos[k].mediana, unidad: datos[k].unidad ?? null };
    if (!Object.keys(canales).length) return;
    capturasSalud.push({ fechaCarga: s.fechaCarga, variante, canales });
    if (capturasSalud.length > 10) capturasSalud.shift();
  }
  function salud() {
    const s = virtual.salud(),
      actual = virtual.leer('ident', 'motor').datos?.variante;
    const comparables =
      s.origen === 'aportado' ? capturasSalud.filter((x) => x.variante === actual).slice(-2) : [];
    const cambios = {};
    if (comparables.length === 2) {
      const [a, b] = comparables.map((x) => x.canales);
      for (const k of Object.keys(b))
        if (a[k] && a[k].unidad === b[k].unidad)
          cambios[k] = {
            cambio: Math.round((b[k].mediana - a[k].mediana) * 100) / 100,
            unidad: b[k].unidad,
          };
    }
    return {
      ...s,
      comparacionCapturas: {
        entreCargas: comparables.map((x) => x.fechaCarga),
        cambios,
        nota: 'Comparación descriptiva entre capturas aportadas en esta sesión; no acredita condiciones equivalentes ni diagnóstico. No se infieren canales no aportados.',
      },
    };
  }
  function verificarVersion(pasos) {
    if (
      pasos.some(
        (p) =>
          p.tipo === 'vuelta-atras' &&
          !versionLog.some((v) => v.id === p.version && v.modulo === p.modulo),
      )
    )
      throw err(409, 'Solo se puede proponer una versión simulada conocida del mismo módulo.');
    return pasos;
  }
  function restrictParams(args) {
    const found = {};
    if (args?.modulo) found.modulo = args.modulo;
    if (args?.protocolo) found.protocolo = args.protocolo;
    if (args?.tabla) found.tabla = args.tabla;
    if (ref(args?.id)) found.id = args.id;
    if (args?.pasos) found.pasos = args.pasos.map((x) => ({ tipo: x.tipo, modulo: x.modulo }));
    if (args?.csv) found.caracteresCSV = args.csv.length;
    if (args?.valores) found.cantidadValores = args.valores.length;
    if (args?.termino) found.terminoLength = args.termino.length;
    if (args?.tipo) found.tipo = args.tipo;
    if (args?.evaluacion) found.evaluacion = args.evaluacion;
    if (args?.nota) found.caracteresNota = args.nota.length;
    if (args?.pregunta) found.caracteresPregunta = args.pregunta.length;
    if (args?.primera || args?.segunda) found.referencias = 2;
    return found;
  }
  async function tool(name, args) {
    if (name === 'comprobar-instalacion' || name === 'informe-vehiculo') {
      const provider = name === 'comprobar-instalacion' ? comprobarInstalacion : informeVehiculo;
      const fallback = {
        disponible: false,
        mensaje: 'No hay un resumen local disponible. Abre la guía sin conexión de TITÁN.',
      };
      if (typeof provider !== 'function') return fallback;
      const result = await provider();
      return isObject(result) ? result : fallback;
    }
    if (name === 'estado-conexion')
      return {
        modo: 'demo',
        vehiculo: 'sin conectar',
        cable: 'no consultado',
        aprobacion: 'Solo en TITÁN',
        virtual: resumenVirtual(),
      };
    if (name === 'salud-motor') return salud();
    if (name === 'versiones')
      return {
        modo: 'demo',
        capturas: virtual.versiones(),
        versionesSimuladas: versionLog.slice(-40),
      };
    if (name === 'anotar-expediente') return diario.anotar(args);
    if (name === 'proponer-prueba') return diario.proponer(args);
    if (name === 'registrar-resultado') return diario.registrar(args);
    if (name === 'preparar-vuelta-atras')
      return motor.preparar(
        verificarVersion([{ tipo: 'vuelta-atras', modulo: args.modulo, version: args.version }]),
      );
    if (name === 'historial-coche')
      return {
        modo: 'demo',
        expediente: fixture,
        sesion: history.slice(-40),
        expedienteIA: diario.resumen(),
      };
    if (name === 'listar-copias')
      return resumenVirtual().activo
        ? { modo: 'simulacion', metadatos: virtual.versiones() }
        : { modo: 'demo', copias: list() };
    if (name === 'comparar-copias') {
      const a = copies.get(args.primera),
        b = copies.get(args.segunda);
      if (!a || !b || a.modulo !== b.modulo || a.variante !== b.variante)
        throw err(409, 'Solo se comparan dos copias de la sesión, del mismo módulo y variante.');
      return { modo: 'demo', modulo: a.modulo, coinciden: a.huella === b.huella };
    }
    if (name === 'leer-mapa') {
      const bound = limites.tablas[args.tabla];
      return {
        modo: 'demo',
        tabla: args.tabla,
        unidad: 'ficticia',
        valores: [bound.min, bound.max],
      };
    }
    if (name === 'comparar-bin')
      return {
        comparacion: 'solo huellas aportadas',
        coinciden: args.primera.toLowerCase() === args.segunda.toLowerCase(),
      };
    if (name === 'preparar-bin') {
      const bound = limites.tablas[args.tabla];
      if (args.valores.some((x) => x < bound.min || x > bound.max))
        throw err(422, 'Candidato ficticio fuera de límites. Rechazado antes del emulador.');
      return {
        modo: 'demo',
        estado: 'solo análisis',
        tabla: args.tabla,
        huellaCaso: shaText(JSON.stringify(args.valores)),
        grabable: false,
        detalle: 'No se generó ningún BIN. El emulador y los límites BMW reales no están activos.',
      };
    }
    if (name === 'analizar-prueba-banco') {
      const { serie, ...summary } = analizar(args.csv, args.protocolo);
      bank = summary;
      return summary;
    }
    if (name === 'explicar-averia') {
      const v = redactText(args.termino);
      if (v !== args.termino) throw err(400, 'El término contiene un identificador privado.');
      const x = orientativa(v);
      return typeof x === 'string' && x !== v
        ? { traduccion: x, alcance: 'orientativa; no es diagnóstico' }
        : { mensaje: 'Sin traducción concluyente en el glosario.', alcance: 'orientativa' };
    }
    if (name === 'simular-plan-guardado') {
      const plan = motor.propuesta(args.id);
      if (!plan) throw err(409, 'No hay una propuesta vigente sin iniciar.');
      const captura = virtual.resumen();
      if (!captura.disponible || captura.origen !== 'simulado')
        throw err(409, 'Carga primero una captura de diagnóstico simulada y validada.');
      return {
        modo: 'simulacion',
        estado: 'revision-de-evidencia',
        ejecutado: false,
        aprobado: false,
        pasos: plan.pasos.map(({ indice, tipo, modulo }) => {
          const dato = captura.modulos.find((fila) => fila.modulo === modulo);
          const evidencia = {
            identificacion: dato?.identificado === true,
            averiasConsultadas: Number.isInteger(dato?.averias),
            copiaDeclarada: (dato?.copias ?? 0) > 0,
          };
          return {
            indice,
            tipo,
            modulo,
            evidencia,
            resultado: Object.values(evidencia).every(Boolean)
              ? 'datos-presentes'
              : 'datos-pendientes',
          };
        }),
        nota: 'La captura es simulada. La presencia de datos no verifica una acción ni acredita una copia para escribir. No se ha ejecutado ningún paso.',
      };
    }
    if (name === 'estado-operacion') return motor.estado(args.id);
    if (name === 'preparar-plan') return motor.preparar(verificarVersion(args.pasos));
    if (name.startsWith('preparar-'))
      return motor.preparar([{ tipo: name.slice('preparar-'.length), modulo: args.modulo }]);
    const accion = {
      'identificar-modulo': 'identificar',
      'leer-averias': 'leer-averias',
      'datos-en-vivo': 'datos-vivo',
    }[name];
    if (!accion) throw err(404, 'Herramienta no disponible.');
    if (resumenVirtual().activo) {
      const tipo = { identificar: 'ident', 'leer-averias': 'averias', 'datos-vivo': 'canales' }[
        accion
      ];
      return virtual.leer(tipo, args.modulo, { soloResumen: true });
    }
    const out = await workshop.action({
      modo: 'demo',
      modulo: args.modulo,
      accion,
      destino: 'banco',
    });
    if (out?.modo !== 'demo') throw err(502, 'Se rechazó una respuesta que no era simulada.');
    const { copia, ...safe } = out;
    if (copia && accion === 'identificar') registrarCopiaDemo(args.modulo, out);
    return safe;
  }
  function recurso(uri) {
    const kind = uri.slice('titan://'.length);
    switch (kind) {
      case 'catalogo':
        return catalogo.publicCatalog();
      case 'fichas':
        return fichas;
      case 'glosario':
        return glosario;
      case 'expediente':
        return { ...fixture, expedienteIA: diario.resumen() };
      case 'virtual':
        return resumenVirtual();
      case 'versiones':
        return {
          modo: 'demo',
          capturas: virtual.versiones(),
          versionesSimuladas: versionLog.slice(-40),
        };
      case 'copias':
        return { modo: 'demo', copias: list() };
      case 'bin':
        return {
          modo: 'demo',
          binDisponible: false,
          alcance: 'solo metadatos declarados; no se sirven bytes',
        };
      case 'banco':
        return bank ?? { modo: 'demo', analisis: null };
      default:
        throw err(404, 'Recurso no disponible.');
    }
  }
  const exactPaths = new Set([
    '/agente/panel',
    '/agente/mcp',
    '/agente/consulta',
    '/agente/panel-list',
    '/agente/panel-aprobar',
    '/agente/panel-virtual',
    '/agente/panel-responder',
  ]);
  function accepts(p) {
    return exactPaths.has(p) || (typeof p === 'string' && p.startsWith('/agente/panel?'));
  }
  const humans = new Set([
    '/agente/panel-list',
    '/agente/panel-aprobar',
    '/agente/panel-virtual',
    '/agente/panel-responder',
  ]);
  async function handle(req, send, host) {
    const p = req.url;
    if (
      !ready ||
      req.socket.remoteAddress !== '127.0.0.1' ||
      req.headers.forwarded ||
      req.headers['x-forwarded-for'] ||
      req.headers['x-forwarded-host']
    )
      return send(403, { error: 'Agente solo local e iniciado.' });
    if (p === '/agente/panel' || p.startsWith('/agente/panel?')) {
      if (req.method !== 'GET')
        return send(403, { error: 'El lanzador solo puede abrir el panel.' });
      const supplied = /^\/agente\/panel\?clave=([a-f0-9]{64})$/.exec(p)?.[1];
      if (panelAbierto || !equal(supplied, launchKey))
        return send(403, {
          error: 'Abre el panel desde el lanzador de TITÁN. El enlace solo sirve una vez.',
        });
      launchKey = null;
      panelAbierto = true;
      const html = fs
        .readFileSync(path.join(__dirname, 'panel.html'), 'utf8')
        .replace('__BROWSER_SESSION__', browserKey);
      return send(200, Buffer.from(html), 'text/html; charset=utf-8');
    }
    if (req.method !== 'POST') return send(403, { error: 'Ruta no permitida.' });
    const human = humans.has(p),
      chat = p === '/agente/consulta';
    if (human) {
      if (
        !panelAbierto ||
        req.headers.origin !== 'http://' + host ||
        req.headers.authorization ||
        !equal(req.headers['x-session'], browserKey)
      )
        return send(403, { error: 'Solo puedes aprobar desde el panel local de TITÁN.' });
    } else {
      const expected = chat ? credentials.consulta : credentials.token;
      if (
        req.headers.origin ||
        req.headers['x-session'] ||
        !equal(/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1], expected)
      )
        return send(401, { error: 'Permiso local incorrecto.' });
    }
    if (locked) return send(409, { error: 'Hay otra operación del agente en curso.' });
    locked = true;
    let marker = null;
    try {
      const data = await leerBody(
        req,
        p === '/agente/panel-virtual' ? 262144 : human ? 4096 : 65536,
      );
      if (p === '/agente/panel-list') {
        if (!exact(data, [])) throw err(400, 'No se admiten parámetros.');
        return send(200, {
          planes: motor.listar(),
          pin: motor.pinEstado(),
          virtual: resumenVirtual(),
          casos: virtual.casos(),
          ...diario.panel(),
        });
      }
      if (p === '/agente/panel-virtual') {
        if (exact(data, ['accion', 'captura']) && data.accion === 'cargar') {
          virtual.cargar(data.captura);
          anotarSalud();
        } else if (exact(data, ['accion', 'id']) && data.accion === 'caso') {
          virtual.ejecutarCaso(data.id);
        } else if (exact(data, ['accion']) && data.accion === 'quitar') {
          virtual.quitar();
        } else throw err(400, 'Acción virtual no válida.');
        log({ tipo: 'captura virtual', accion: data.accion, resultado: 'correcto' });
        return send(200, { virtual: resumenVirtual() });
      }
      if (p === '/agente/panel-responder') {
        if (!exact(data, ['id', 'respuesta']) || !ref(data.id))
          throw err(400, 'Respuesta no válida.');
        const peticion = diario.responder(data);
        log({ tipo: 'respuesta de persona en panel', id: data.id, resultado: 'anotada' });
        return send(200, { peticion });
      }
      if (p === '/agente/panel-aprobar') {
        if (
          !exact(data, ['id', 'pin', 'alcance']) ||
          !ref(data.id) ||
          typeof data.pin !== 'string' ||
          !['todo', 'paso'].includes(data.alcance)
        )
          throw err(400, 'Aprobación no válida.');
        const { id, pin, alcance } = data;
        data.pin = null;
        return send(200, {
          plan: await motor.aprobar({ id, pin, alcance }),
          pin: motor.pinEstado(),
        });
      }
      if (!exact(data, ['method', 'params'])) throw err(400, 'Solicitud MCP no válida.');
      if (data.method === 'tools/call') {
        if (!exact(data.params, ['name', 'arguments'])) throw err(400, 'Argumentos no válidos.');
        const { name, arguments: args } = data.params,
          def = allowed.get(name);
        if (!def || (chat && !chatTools.includes(name)))
          throw err(403, 'Herramienta fuera de la lista permitida.');
        if (!valid(def.inputSchema, args)) throw err(400, 'Argumentos no válidos.');
        marker = {
          tipo: 'llamada MCP',
          cliente: chat ? 'ChatGPT Desktop' : 'Claude local',
          herramienta: name,
          parametros: restrictParams(args),
        };
        log({ ...marker, resultado: 'solicitado' });
        const result = redacted(await tool(name, args));
        const ev = {
          herramienta: name,
          resultado: 'correcto',
          id: ref(result?.id) ? result.id : null,
        };
        log({ ...marker, ...ev });
        history.push({ ...ev, fecha: new Date(clock()).toISOString() });
        if (history.length > 100) history.shift();
        anotarConsultaLocal(chat);
        return send(200, { result });
      }
      if (data.method === 'resources/read') {
        if (
          !exact(data.params, ['uri']) ||
          !knownRes.has(data.params.uri) ||
          (chat && !chatResources.includes(data.params.uri))
        )
          throw err(403, 'Recurso fuera de la lista permitida.');
        marker = {
          tipo: 'recurso MCP',
          cliente: chat ? 'ChatGPT Desktop' : 'Claude local',
          recurso: data.params.uri,
        };
        log({ ...marker, resultado: 'correcto' });
        const result = redacted(recurso(data.params.uri));
        anotarConsultaLocal(chat);
        return send(200, { result });
      }
      throw err(403, 'Operación MCP no permitida.');
    } catch (e) {
      if (marker) {
        try {
          log({ ...marker, resultado: 'rechazado' });
        } catch {}
      }
      if (p === '/agente/panel-aprobar') {
        const pin = motor.pinEstado(),
          code = e.code;
        const validPin = ['pin-incorrecto', 'pin-en-espera', 'pin-deshabilitado'].includes(code);
        const status = pin.permanente
          ? 423
          : code === 'pin-en-espera'
            ? 429
            : validPin
              ? 403
              : (e.status ?? 403);
        return send(status, {
          error: pin.permanente
            ? 'Aprobaciones anuladas. Reinicia TITÁN y elige un PIN nuevo.'
            : validPin
              ? redactText(e.message)
              : e.status
                ? redactText(e.message)
                : 'No se aprobó. Comprueba el PIN, la vigencia y las protecciones.',
          pin,
          ...(validPin ? { code } : {}),
        });
      }
      const status =
        Number.isInteger(e.status) && e.status >= 400 && e.status <= 599
          ? e.status
          : human
            ? 403
            : 409;
      return send(status, {
        error: e.status
          ? redactText(e.message)
          : human
            ? 'No se completó la operación local.'
            : 'No se completó la operación simulada.',
      });
    } finally {
      locked = false;
    }
  }
  function start(port) {
    if (!noTokenFile) {
      clearToken = publish(port, credentials, localAppData);
      ready = true;
    }
  }
  return {
    accepts,
    conexionActiva,
    handle,
    start,
    launchPath: () => (ready && launchKey ? '/agente/panel?clave=' + launchKey : null),
    close: () => {
      ready = false;
      launchKey = null;
      clearToken();
    },
  };
}
module.exports = { createAgent };
