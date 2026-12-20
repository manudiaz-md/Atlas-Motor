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

const projectRoot = path.join(__dirname, '..');
const uiAssets = Object.freeze({
  'escritorio/estilo.css': 'text/css; charset=utf-8',
  'escritorio/fuentes/inter.woff2': 'font/woff2',
  'escritorio/fuentes/space-grotesk.woff2': 'font/woff2',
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
const inlineJson = (x) => JSON.stringify(x).replaceAll('<', '\\u003c');
function parseBody(req, len) {
  return new Promise((ok, no) => {
    const chunks = [];
    let size = 0;
    req.on('data', (data) => {
      size += data.length;
      if (size > len || size > 4096) {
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
  const ensayo = makeEnsayos({ clock: options.clock || Date.now });
  const workshop =
    options.workshop ||
    makeWorkshop({
      catalog: options.catalog || modules,
      runCatalog: options.runCatalog || bridge.runCatalog,
      store,
      clock: options.clock || Date.now,
    });
  const agent = options.agentDemo
    ? require('../agente/pasarela.cjs').createAgent({
        workshop,
        store,
        root: options.root || projectRoot,
        clock: options.clock || Date.now,
        ...options.agentDemo,
      })
    : null;
  const readState = agent
    ? async () => [{ pa: null, k: null }, false]
    : options.readState ||
      (() => Promise.all([require('../escritorio/cables.cjs')(), bridge.check()]));
  let busy = false;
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
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(Buffer.isBuffer(msg) ? msg : JSON.stringify(msg));
    };
    if (req.headers.host !== host) return send(403, {});
    if (agent?.accepts(req.url)) return agent.handle(req, send, host);
    if (req.url?.startsWith('/agente/') && req.url !== '/agente/ui.js')
      return send(403, { error: 'Abre TITÁN Agente en simulación.' });
    if (req.method === 'GET') {
      if (req.url === '/')
        return send(
          200,
          Buffer.from(
            fs
              .readFileSync(path.join(__dirname, 'panel.html'), 'utf8')
              .replace('__SESSION__', key)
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
        return send(200, fs.readFileSync(asset), uiAssets[name]);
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
        /^(?:(?:media|paginas|app|agente)\/)?[\p{L}\d _.-]+\.(html|js|svg|jpg|webp|mp4)$/u.exec(
          name,
        );
      if (!m || !name.includes('/') || name.startsWith('.') || name.includes('..'))
        return send(404, {});
      const file = path.join(projectRoot, name);
      if (
        !fs.existsSync(file) ||
        fs.lstatSync(file).isSymbolicLink() ||
        !fs.statSync(file).isFile()
      )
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
      );
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['x-session'] !== key ||
      req.headers['transfer-encoding']
    )
      return send(403, { error: 'Solicitud local no autorizada.' });
    const routine =
      req.url === '/taller/accion' || req.url === '/dme/ident' || req.url === '/taller/ensayo';
    const len = Number(req.headers['content-length']);
    if (routine) {
      if (
        !Number.isSafeInteger(len) ||
        len < 2 ||
        len > 4096 ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403, { error: 'Formato de solicitud no permitido.' });
    } else if (len !== 0) return send(403, { error: 'Esta ruta no acepta parámetros.' });
    if (busy) return send(409, { error: 'Operación en curso.' });
    busy = true;
    try {
      if (routine) {
        let body;
        try {
          body = await parseBody(req, len);
        } catch {
          return send(400, { error: 'Datos JSON no válidos.' });
        }
        if (req.url === '/taller/ensayo') {
          try {
            return send(200, ensayo(body));
          } catch (e) {
            if (Number.isInteger(e.status)) return send(e.status, { error: e.message });
            throw e;
          }
        }
        if (agent && body?.modo === 'fisico')
          return send(403, { error: 'El lanzador de agente solo admite simulación.' });
        if (
          req.url === '/dme/ident' &&
          (body?.modo !== 'fisico' || body?.modulo !== 'motor' || body?.accion !== 'identificar')
        )
          return send(403, { error: 'Solo se admite identificación del motor.' });
        return send(200, await workshop.action(body));
      }
      if (req.url === '/estado') {
        const [c, ok] = await readState();
        return send(200, { pa: c.pa != null, k: c.k === 0, ok });
      }
      if (agent && ['/inpa', '/ncs', '/winkfp', '/tool32'].includes(req.url))
        return send(403, { error: 'Herramientas BMW deshabilitadas con el agente simulado.' });
      if (req.url === '/inpa') return send(200, await require('../escritorio/inpa.cjs')(true));
      if (['/ncs', '/winkfp', '/tool32'].includes(req.url))
        return send(200, await require('../escritorio/utilidades.cjs')(req.url.slice(1)));
      return send(403, { error: 'Ruta no permitida.' });
    } catch (e) {
      return e instanceof WorkshopError
        ? send(e.status, {
            error: e.message,
            ...(e.original === undefined
              ? {}
              : { original: e.original, orientativa: orientativa(e.original) }),
          })
        : send(503, { error: 'No se completó el trabajo o no se pudo guardar su registro local.' });
    } finally {
      busy = false;
    }
  });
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
          if (!/^\d{6,12}$/.test(pin)) {
            pin = '';
            process.stdout.write('\nEl PIN debe tener de 6 a 12 dígitos. Vuelve a introducirlo: ');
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
      'Introduce un PIN nuevo de 6 a 12 cifras para esta sesión simulada (no se muestra): ',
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
      const line = /^([0-9]{6,12})\r?\n$/.exec(data);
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
