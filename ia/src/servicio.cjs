'use strict';
// Servicio local: API REST, OpenAPI, MCP Streamable HTTP, eventos y Centro de control IA.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const Ajv = require('ajv');
const { rutas, leerJson, escribirJson, crearRegistro, ErrorTitan, fallar, asegurar } = require('./base.cjs');
const { crearSeguridad } = require('./seguridad.cjs');
const { crearOauth } = require('./oauth.cjs');
const { crearMotor } = require('./motor.cjs');
const { crearBiblioteca } = require('./biblioteca.cjs');
const { crearSesiones } = require('./sesiones.cjs');
const { crearOperaciones } = require('./operaciones.cjs');
const { crearHerramientas } = require('./herramientas.cjs');
const { crearServidorMcp } = require('./mcp.cjs');
const diagnostico = require('./diagnostico.cjs');

const PUERTO = 47846;
const MAX_CUERPO = 1024 * 1024;
const CENTRO = path.join(__dirname, '..', 'centro');

function cuerpo(req, leer = JSON.parse) {
  return new Promise((ok, no) => {
    const trozos = [];
    let n = 0;
    req.on('data', (d) => {
      n += d.length;
      if (n > MAX_CUERPO) {
        no(new ErrorTitan('Solicitud demasiado grande.', 'tamano', 413));
        req.destroy();
      } else trozos.push(d);
    });
    req.on('end', () => {
      if (!n) return ok({});
      try {
        ok(leer(Buffer.concat(trozos).toString('utf8')));
      } catch {
        no(new ErrorTitan('JSON no válido.', 'json', 400));
      }
    });
    req.on('error', no);
  });
}

function openapi(herramientas, puerto) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'API local de TITÁN',
      version: '8.1.0',
      description: 'Cada herramienta se invoca con POST /api/v1/tools/{nombre}. Ninguna ruta escribe en el vehículo.',
    },
    servers: [{ url: 'http://127.0.0.1:' + puerto }],
    components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
    security: [{ token: [] }],
    paths: {
      '/api/v1/tools': { get: { summary: 'Lista de herramientas', responses: { 200: { description: 'Lista' } } } },
      '/api/v1/events': { get: { summary: 'Eventos de tareas (SSE)', responses: { 200: { description: 'Flujo' } } } },
      ...Object.fromEntries(
        herramientas.map((h) => [
          '/api/v1/tools/' + h.name,
          {
            post: {
              operationId: h.name,
              summary: h.description,
              tags: [h.grupo],
              requestBody: { content: { 'application/json': { schema: h.inputSchema } } },
              responses: {
                200: { description: 'Resultado', content: { 'application/json': { schema: h.outputSchema } } },
                401: { description: 'Sin autenticación' },
                422: { description: 'No se pudo ejecutar' },
                501: { description: 'No disponible' },
              },
            },
          },
        ]),
      ),
    },
  };
}

function crearServicio({ env = process.env, puerto = Number(env.TITAN_IA_PUERTO ?? PUERTO), opcionesMotor = {} } = {}) {
  const dir = rutas(env);
  asegurar(dir.ia);
  const registro = crearRegistro(dir.ia);
  const seguridad = crearSeguridad(dir.ia, { registro });
  const oauth = crearOauth(dir.ia, { seguridad, registro });
  if (env.TITAN_RELEVOS_DIR && fs.realpathSync(env.TITAN_RELEVOS_DIR).toLowerCase() === fs.realpathSync(dir.ia).toLowerCase())
    throw Error('El directorio de relevos debe ser independiente.');
  const piloto = env.TITAN_RELEVOS_DIR
    ? require('./relevo-acceso.cjs').abrirAcceso(env.TITAN_RELEVOS_DIR, seguridad, oauth.direccion)
    : null;
  const motor = crearMotor({ env, ...opcionesMotor });
  const biblioteca = crearBiblioteca({ env });
  const operaciones = crearOperaciones({ registro });
  const sesiones = crearSesiones({ env, motor, operaciones });
  const conexiones = new Map();
  const mcpSesiones = new Map();
  const sesionesPropietario = new Map();
  let puertoReal = puerto;
  const estadoServicio = () => ({
    api: 'activa',
    mcpHttp: 'activo',
    direccion: 'http://127.0.0.1:' + puertoReal,
    sesionesMcp: mcpSesiones.size,
  });
  const herramientas = crearHerramientas({ motor, sesiones, biblioteca, operaciones, seguridad, env, estadoServicio });
  const porNombre = new Map(herramientas.map((h) => [h.name, h]));
  const ajv = new Ajv({ strict: false, allErrors: true });
  const validadores = new Map(herramientas.map((h) => [h.name, ajv.compile(h.inputSchema)]));

  async function invocar(nombre, args, cliente) {
    const h = porNombre.get(nombre);
    if (!h) fallar('Herramienta desconocida: ' + nombre, 'no_encontrado', 404);
    if (h.disponible !== false && !validadores.get(nombre)(args))
      fallar('Argumentos no válidos: ' + ajv.errorsText(validadores.get(nombre).errors), 'argumentos', 400);
    const inicio = Date.now();
    try {
      const r = await h.run(args, cliente);
      registro.anotar({ tipo: 'herramienta', nombre, cliente: cliente.nombre, ok: true, ms: Date.now() - inicio });
      return r;
    } catch (e) {
      registro.anotar({ tipo: 'herramienta', nombre, cliente: cliente.nombre, ok: false, error: e.message });
      // Los errores del taller llevan un estado HTTP propio.
      if (!e.codigo && Number.isInteger(e.status)) {
        e.codigo = 'taller';
        e.estado = e.status;
      }
      throw e;
    }
  }

  function autenticado(req) {
    const c = seguridad.autenticar(/^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization ?? '')?.[1]);
    if (c) conexiones.set(c.id, { nombre: c.nombre, ultima: new Date().toISOString() });
    return c;
  }

  function hostPermitido(host) {
    const extra = leerJson(path.join(dir.ia, 'hosts.json'), []);
    return [ '127.0.0.1:' + puertoReal, 'localhost:' + puertoReal, ...extra ].includes(host);
  }

  /* Puerta para IA remotas, en un puerto propio: solo OAuth y MCP. Nunca el Centro de control ni la API. */
  const puertoPublico = Number(env.TITAN_IA_PUERTO_PUBLICO ?? (puerto ? puerto + 1 : 0));
  const publico = http.createServer(async (req, res) => {
    const send = (code, data, tipo = 'application/json; charset=utf-8', extra = {}) => {
      res.writeHead(code, {
        'Content-Type': tipo,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
        ...extra,
      });
      res.end(tipo.startsWith('text/html') ? data : JSON.stringify(data));
    };
    try {
      const base = oauth.direccion();
      if (!base || req.headers.host !== new URL(base).host) return send(403, { error: 'Host no permitido.' });
      const u = new URL(req.url, base);
      const separado = piloto && u.pathname.startsWith('/relevos/');
      const auth = separado ? piloto.oauth : oauth;
      if (piloto && req.method === 'GET') {
        if (u.pathname === '/.well-known/oauth-protected-resource/relevos/mcp')
          return send(200, piloto.oauth.metadatosRecurso());
        if (u.pathname === '/.well-known/oauth-authorization-server/relevos')
          return send(200, piloto.oauth.metadatosServidor());
      }
      const ruta = req.method + ' ' + (separado ? u.pathname.slice(8) : u.pathname);
      if (/^GET \/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(ruta)) return send(200, auth.metadatosRecurso());
      if (ruta === 'GET /.well-known/oauth-authorization-server') return send(200, auth.metadatosServidor());
      if (ruta === 'POST /oauth/registrar') return send(201, auth.registrar(await cuerpo(req)));
      if (ruta === 'POST /oauth/token') return send(200, auth.token(await cuerpo(req, (t) => new URLSearchParams(t)).then((p) => (p instanceof URLSearchParams ? p : new URLSearchParams()))));
      if (ruta === 'GET /oauth/autorizar' || ruta === 'GET /oauth/espera') {
        const r = ruta.endsWith('espera') ? auth.espera(u.searchParams.get('id')) : auth.autorizar(u.searchParams);
        return r.ir ? send(302, '', 'text/html; charset=utf-8', { Location: r.ir }) : send(200, r.pagina, 'text/html; charset=utf-8');
      }
      if (u.pathname === '/mcp' || (separado && u.pathname === '/relevos/mcp')) {
        const cliente = auth.autenticar(req.headers.authorization);
        if (!cliente) return send(401, { error: 'Conecta esta IA con TITÁN.' }, undefined, { 'WWW-Authenticate': auth.reto() });
        if (!separado) conexiones.set(cliente.id, { nombre: cliente.nombre, ultima: new Date().toISOString() });
        return await atenderMcp(req, res, cliente, req.method === 'POST' ? await cuerpo(req) : undefined, !!separado);
      }
      return send(404, { error: 'No existe.' });
    } catch (e) {
      if (res.headersSent) return res.end();
      return send(e.estado ?? 500, { error: e.oauth ? e.codigo : e.estado ? e.message : 'server_error', error_description: e.oauth ? e.message : undefined });
    }
  });
  const abrirPublico = () =>
    new Promise((ok, no) => {
      if (publico.listening || !oauth.direccion()) return ok();
      publico.once('error', no);
      publico.listen(puertoPublico, '127.0.0.1', () => (publico.off('error', no), ok()));
    });
  const cerrarPublico = async () => {
    if (!publico.listening) return;
    publico.closeAllConnections();
    await new Promise((ok) => publico.close(ok));
  };

  async function atenderMcp(req, res, cliente, body, separado = false) {
    // El SDK de MCP se carga solo al atender una sesión MCP: la API REST y las pruebas no lo necesitan.
    const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
    const { isInitializeRequest } = require('@modelcontextprotocol/sdk/types.js');
    const id = req.headers['mcp-session-id'];
    let s = id ? mcpSesiones.get(id) : null;
    if (s && (s.cliente !== cliente.id || s.separado !== separado)) fallar('La sesión pertenece a otro cliente.', 'permiso', 403);
    if (!s) {
      // Las apps sencillas (móvil, radio) no siguen sesiones ni flujos: cada petición recibe un JSON.
      const sencillo = req.method === 'POST' && !id && !/text\/event-stream/.test(req.headers.accept ?? '');
      if (!sencillo && (req.method !== 'POST' || !isInitializeRequest(body)))
        fallar('Sesión MCP desconocida.', 'sesion', id ? 404 : 400);
      // Solo las sesiones persistentes (no las peticiones sueltas) ocupan plaza. Antes de rechazar
      // por tope, se cierran las sesiones OCIOSAS de la MISMA identidad y el mismo canal —nunca una
      // con petición en curso, nunca las de taller—, para que un autor que reabre no se quede fuera.
      if (!sencillo) {
        const tope = separado ? 4 : 32;
        const mismos = () => [...mcpSesiones.values()].filter((x) => x.separado === separado);
        if (mismos().length >= tope) {
          const ociosas = [...mcpSesiones.entries()]
            .filter(([, x]) => x.separado === separado && x.cliente === cliente.id && !x.enUso)
            .sort((p, q) => p[1].ultima - q[1].ultima);
          for (const [sid, x] of ociosas) {
            if (mismos().length < tope) break;
            mcpSesiones.delete(sid);
            x.transport.close().catch(() => {});
          }
          if (mismos().length >= tope) fallar('Demasiadas sesiones MCP abiertas.', 'sesion', 429);
        }
      }
      if (sencillo) {
        req.headers.accept = 'application/json, text/event-stream';
        for (let i = req.rawHeaders.length - 2; i >= 0; i -= 2)
          if (req.rawHeaders[i].toLowerCase() === 'accept') req.rawHeaders.splice(i, 2);
        req.rawHeaders.push('Accept', req.headers.accept);
      }
      const transport = new StreamableHTTPServerTransport(
        sencillo
          ? { sessionIdGenerator: undefined, enableJsonResponse: true }
          : {
              sessionIdGenerator: () => randomUUID(),
              onsessioninitialized: (sid) => mcpSesiones.set(sid, { transport, cliente: cliente.id, separado, ultima: Date.now(), enUso: 0 }),
            },
      );
      if (sencillo) res.on('close', () => void transport.close());
      transport.onclose = () => transport.sessionId && mcpSesiones.delete(transport.sessionId);
      const server = separado ? piloto.servidor(cliente.id) : crearServidorMcp({
        listar: async () => herramientas,
        // La revocación se comprueba en cada llamada.
        invocar: (n, a) => {
          const actual = seguridad.listarClientes().find((c) => c.id === cliente.id && !c.revocado);
          if (!actual) fallar('Acceso revocado.', 'permiso', 403);
          return invocar(n, a, actual);
        },
      });
      await server.connect(transport);
      s = { transport };
    }
    // Marca actividad en las sesiones persistentes mientras se atienden. El stream GET (SSE) es
    // de larga duración y NO cuenta como «en uso» (si contara, ninguna sesión sería desalojable);
    // solo refresca el último uso. Una operación POST/DELETE sí marca la sesión en uso: así nunca
    // se desaloja una con una operación real en curso, y el último uso ordena la evicción LRU.
    const persistente = id ? mcpSesiones.get(id) : null;
    if (persistente === s) s.ultima = Date.now();
    if (persistente === s && req.method !== 'GET') {
      s.enUso++;
      try {
        await s.transport.handleRequest(req, res, body);
      } finally {
        s.enUso--;
        s.ultima = Date.now();
      }
    } else {
      await s.transport.handleRequest(req, res, body);
    }
  }

  function propietario(req) {
    const t = /(?:^|;\s*)titan_prop=([0-9a-f]{64})/.exec(req.headers.cookie ?? '')?.[1];
    const s = t && sesionesPropietario.get(t);
    return !!s && s > Date.now();
  }

  async function estadoCentro() {
    return {
      ...estadoServicio(),
      clientes: [...seguridad.listarClientes(), ...(piloto?.clientes() ?? [])],
      conexiones: [...conexiones.values()],
      herramientas: herramientas.map((h) => ({ nombre: h.name, grupo: h.grupo, disponible: h.disponible !== false, motivo: h.motivo })),
      operaciones: operaciones.listar().slice(-20).reverse(),
      solicitudes: seguridad.listarSolicitudes().reverse(),
      remoto: { direccion: oauth.direccion(), puerto: publico.address()?.port ?? puertoPublico, pendientes: [...oauth.pendientes(), ...(piloto?.pendientes() ?? [])] },
      sesiones: sesiones.listar().slice(0, 10),
      historial: registro.ultimos(60).reverse(),
      carpetas: biblioteca.carpetasPermitidas(),
      rutas: { stdio: path.join(__dirname, '..', 'stdio.cjs'), node: process.execPath },
    };
  }

  async function atenderCentro(req, res, url, send) {
    const estaticos = { '/centro': ['centro.html', 'text/html'], '/centro/centro.js': ['centro.js', 'text/javascript'], '/centro/centro.css': ['centro.css', 'text/css'] };
    if (req.method === 'GET' && estaticos[url]) {
      const [f, tipo] = estaticos[url];
      return send(200, fs.readFileSync(path.join(CENTRO, f)), tipo + '; charset=utf-8');
    }
    if (req.method === 'GET' && url === '/centro/api/acceso')
      return send(200, { tienePin: seguridad.tienePin(), sesion: propietario(req) });
    // Solo peticiones de la propia página.
    if (req.method !== 'POST' || req.headers.origin !== 'http://' + req.headers.host || req.headers['content-type'] !== 'application/json')
      return send(403, { error: 'Solicitud no autorizada.' });
    const body = await cuerpo(req);
    if (url === '/centro/api/entrar') {
      if (!seguridad.tienePin()) seguridad.definirPin(body.pin);
      else seguridad.comprobarPin(body.pin);
      const t = randomBytes(32).toString('hex');
      sesionesPropietario.set(t, Date.now() + 30 * 60 * 1000);
      res.setHeader('Set-Cookie', 'titan_prop=' + t + '; HttpOnly; SameSite=Strict; Path=/centro; Max-Age=1800');
      return send(200, { ok: true });
    }
    if (!propietario(req)) return send(401, { error: 'Introduce el PIN del propietario.' });
    const acciones = {
      '/centro/api/estado': () => estadoCentro(),
      '/centro/api/diagnostico': () => diagnostico.ejecutar({ env, motor, servicio: estadoServicio() }),
      '/centro/api/clientes/crear': () => seguridad.crearCliente(body.nombre, body),
      '/centro/api/clientes/revocar': () => (piloto?.revocar(body.id) || seguridad.revocar(body.id), { ok: true }),
      '/centro/api/autorizaciones/resolver': () => seguridad.resolver(body.id, body),
      '/centro/api/pin': () => (seguridad.cambiarPin(body.actual, body.nuevo), { ok: true }),
      '/centro/api/puerto': () => {
        if (!/^COM[1-9]\d{0,2}(?![\s\S])/.test(body.puerto)) fallar('Puerto no válido. Ejemplo: COM1.');
        escribirJson(path.join(dir.ia, 'puerto.json'), { puerto: body.puerto });
        return { ok: true, aviso: 'Reinicia el servicio y TITÁN. Ajusta también OBD.INI al mismo puerto.' };
      },
      '/centro/api/remoto': async () => {
        seguridad.comprobarPin(body.pin);
        oauth.definirDireccion(body.url);
        if (body.url) await abrirPublico();
        else await cerrarPublico();
        return { ok: true };
      },
      '/centro/api/remoto/resolver': () => body.scope === 'relevos' && piloto ? piloto.resolver(body) : oauth.resolver(body),
      '/centro/api/carpetas': () => (biblioteca.permitirCarpeta(body.ruta), { ok: true }),
      '/centro/api/operaciones/cancelar': () => operaciones.cancelar(body.id),
      '/centro/api/detener': () => {
        registro.anotar({ tipo: 'servicio_detenido' });
        setTimeout(() => cerrar().then(() => process.exit(0)), 200);
        return { ok: true };
      },
    };
    if (!acciones[url]) return send(404, { error: 'No existe.' });
    return send(200, await acciones[url]());
  }

  const server = http.createServer(async (req, res) => {
    const send = (code, data, tipo = 'application/json; charset=utf-8') => {
      res.writeHead(code, {
        'Content-Type': tipo,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      });
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    try {
      if (!hostPermitido(req.headers.host)) return send(403, { error: 'Host no permitido.' });
      // Si alguien apunta el túnel a este puerto por error, no se atiende nada.
      if (['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'cf-connecting-ip'].some((h) => req.headers[h]))
        return send(403, { error: 'Este puerto es solo local.' });
      const url = req.url.split('?')[0];
      if (url === '/salud') return send(200, { servicio: 'titan-ia', version: '8.1.0' });
      if (url === '/centro' || url.startsWith('/centro/')) return await atenderCentro(req, res, url, send);
      // Desde un navegador ajeno no se admite ninguna petición a la API ni al MCP.
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
        return send(403, { error: 'Origen no permitido.' });
      if (piloto && url === '/relevos/revision') {
        if (req.method !== 'POST' || req.headers.origin || req.socket.remoteAddress !== '127.0.0.1' ||
            req.headers.host !== '127.0.0.1:' + puertoReal) return send(403, { error: 'Solo local' });
        const body = await cuerpo(req);
        return send(200, piloto.revisar(req.headers.authorization, body));
      }
      const cliente = autenticado(req);
      if (!cliente) return send(401, { error: 'Falta un token de cliente válido.' });
      if (url === '/mcp') return await atenderMcp(req, res, cliente, req.method === 'POST' ? await cuerpo(req) : undefined);
      if (req.method === 'GET' && url === '/openapi.json') return send(200, openapi(herramientas, puertoReal));
      if (req.method === 'GET' && url === '/api/v1/tools')
        return send(200, {
          tools: herramientas.map(({ run, ...h }) => h),
        });
      if (req.method === 'GET' && url === '/api/v1/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(': titan\n\n');
        const emitir = (o) => res.write('event: operacion\ndata: ' + JSON.stringify(o) + '\n\n');
        operaciones.eventos.on('operacion', emitir);
        req.on('close', () => operaciones.eventos.off('operacion', emitir));
        return;
      }
      const m = /^\/api\/v1\/tools\/([a-z0-9_]+)$/.exec(url);
      if (req.method === 'POST' && m) {
        if (!/^application\/json\b/.test(req.headers['content-type'] ?? ''))
          return send(415, { error: 'Usa Content-Type: application/json.' });
        return send(200, await invocar(m[1], await cuerpo(req), cliente));
      }
      return send(404, { error: 'No existe.' });
    } catch (e) {
      if (!res.headersSent) send(e.estado ?? e.status ?? 500, { error: e.message, codigo: e.codigo ?? 'interno' });
      else res.end();
    }
  });

  const estadoFile = path.join(dir.ia, 'servicio.json');
  function arrancar() {
    return new Promise((ok, no) => {
      server.once('error', no);
      server.listen(puerto, '127.0.0.1', () => {
        puertoReal = server.address().port;
        seguridad.tokenLocal();
        escribirJson(estadoFile, { puerto: puertoReal, pid: process.pid, inicio: new Date().toISOString() });
        registro.anotar({ tipo: 'servicio_iniciado', puerto: puertoReal });
        abrirPublico()
          .catch((e) => registro.anotar({ tipo: 'acceso_remoto', error: e.message }))
          .then(() => ok(puertoReal));
      });
    });
  }
  async function cerrar() {
    for (const s of mcpSesiones.values()) await s.transport.close().catch(() => {});
    await cerrarPublico();
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
    piloto?.cerrar();
    try {
      if (leerJson(estadoFile, {}).pid === process.pid) fs.unlinkSync(estadoFile);
    } catch {}
  }

  return { arrancar, cerrar, seguridad, oauth, abrirPublico, motor, biblioteca, sesiones, operaciones, herramientas, invocar };
}

module.exports = { crearServicio, PUERTO };

if (require.main === module) {
  crearServicio()
    .arrancar()
    .then((p) => console.log('TITÁN IA en http://127.0.0.1:' + p + '/centro'))
    .catch((e) => {
      console.error(
        e.code === 'EADDRINUSE'
          ? 'El puerto ya está en uso: puede que el servicio de TITÁN ya esté abierto.'
          : 'No se pudo iniciar el servicio: ' + e.message,
      );
      process.exitCode = 1;
    });
}
