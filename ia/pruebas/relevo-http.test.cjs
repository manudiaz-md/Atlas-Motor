'use strict';
const { test } = require('node:test');
const a = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { randomBytes, createHash } = require('node:crypto');
const { crearServicio } = require('../src/servicio.cjs');
const { piloto } = require('../src/relevo-gm5.cjs');
const hash = (x, fmt = 'hex') => createHash('sha256').update(x).digest(fmt);
const azar = () => randomBytes(32).toString('hex');

test('HTTP aislado, consentimiento por recurso, renovación, entrega y revisión local', async t => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-http-')));
  const dir = path.join(tmp, 'privado'), datos = path.join(tmp, 'datos');
  fs.mkdirSync(dir);
  fs.mkdirSync(datos);
  const ficha = piloto(Array.from({ length: 154 }, (_, i) => ({
    clave: 'PRUEBA_' + i, aleman: 'Test ' + i,
  })));
  const { id } = ficha;
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ tarea: ficha }));
  const secreto = azar(), huella = path.join(dir, 'revisor.sha256');
  fs.writeFileSync(huella, hash(secreto));
  let intentos = 0;
  const negar = () => { intentos++; throw Error('Hardware prohibido'); };
  const s = crearServicio({
    puerto: 0,
    env: { TITAN_DATOS: datos, TITAN_IA_DIR: path.join(tmp, 'ia'), TITAN_RELEVOS_DIR: dir,
      TITAN_IA_PUERTO_PUBLICO: '0', LOCALAPPDATA: tmp, APPDATA: tmp, USERPROFILE: tmp },
    opcionesMotor: { runTrabajo: negar, runMemoria: negar, runCodificacion: negar, runGrupo: negar },
  });
  const local = 'http://127.0.0.1:' + await s.arrancar();
  t.after(async () => { await s.cerrar(); fs.rmSync(tmp, { recursive: true, force: true }); });
  const pin = '4829';
  const post = (url, obj, headers = {}) => fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(obj), redirect: 'manual',
  });
  const sesion = await post(local + '/centro/api/entrar', { pin }, { origin: local });
  const cookie = sesion.headers.get('set-cookie').split(';')[0];
  const centro = (ruta, obj = {}) => post(local + '/centro/api/' + ruta, obj, { cookie, origin: local });
  const estado = async () => (await centro('estado')).json();
  s.oauth.definirDireccion('http://127.0.0.1:9999');
  await s.abrirPublico();
  const remoto = 'http://127.0.0.1:' + (await estado()).remoto.puerto;
  s.oauth.definirDireccion(remoto);
  const recurso = remoto + '/relevos/mcp';
  const auth = remoto + '/relevos/oauth/';
  const meta = async ruta => (await fetch(remoto + '/.well-known/' + ruta)).json();
  a.deepEqual((await meta('oauth-protected-resource/mcp')).scopes_supported, ['titan']);
  a.deepEqual((await meta('oauth-protected-resource/relevos/mcp')).scopes_supported, ['relevos']);
  a.equal((await meta('oauth-authorization-server/relevos')).issuer, remoto + '/relevos');
  const redirect_uri = 'http://127.0.0.1:9898/cb';
  const registrar = async (raiz) => (await post(raiz + 'registrar', {
    redirect_uris: [redirect_uri], client_name: 'Prueba',
  })).json();
  const taller = remoto + '/oauth/';
  const otro = await registrar(taller);
  const { client_id } = await registrar(auth);
  const code_verifier = azar();
  const solicitud = { client_id, redirect_uri, response_type: 'code', scope: 'relevos',
    resource: recurso, code_challenge_method: 'S256', code_challenge: hash(code_verifier, 'base64url') };
  const iniciar = (args, raiz = auth) => fetch(raiz + 'autorizar?' + new URLSearchParams(args), { redirect: 'manual' });
  for (const cambio of [{ scope: 'titan' }, { scope: '' }, { resource: remoto + '/mcp' }, { client_id: otro.client_id }])
    a.equal((await iniciar({ ...solicitud, ...cambio })).status, 400);
  const conceder = async (args, raiz) => {
    const res = await iniciar(args, raiz);
    a.equal(res.status, 302);
    const espera = remoto + res.headers.get('location');
    const clave = /<h2>([^<]+)<\/h2>/.exec(await (await fetch(espera)).text())[1];
    const p = (await estado()).remoto.pendientes[0];
    const body = { id: p.id, aprobar: true, clave, pin };
    if (args.scope === 'relevos') {
      a.equal(p.relevos, true);
      a.ok(!(await centro('remoto/resolver', body)).ok);
      body.scope = 'relevos';
      a.ok(!(await centro('remoto/resolver', { ...body, lecturaReal: true })).ok);
    }
    a.equal((await centro('remoto/resolver', body)).status, 200);
    const r = await fetch(espera, { redirect: 'manual' });
    return new URL(r.headers.get('location')).searchParams.get('code');
  };
  const token = (params, raiz = auth) => fetch(raiz + 'token', {
    method: 'POST', body: new URLSearchParams(params),
  });
  const canje = { grant_type: 'authorization_code', client_id, redirect_uri, code_verifier,
    code: await conceder(solicitud, auth) };
  a.equal((await token(canje, taller)).status, 400);
  const cred = await (await token(canje)).json();
  a.equal(cred.scope, 'relevos');
  const normal = { ...solicitud, scope: 'titan', client_id: otro.client_id, resource: remoto + '/mcp' };
  const titan = await (await token({ ...canje, client_id: otro.client_id,
    code: await conceder(normal, taller) }, taller)).json();
  a.equal(titan.scope, 'titan');
  const renovar = { grant_type: 'refresh_token', client_id, refresh_token: cred.refresh_token };
  a.equal((await token({ ...renovar, scope: 'titan' })).status, 400);
  a.equal((await token(renovar, taller)).status, 400);
  a.equal((await token({ ...renovar, client_id: otro.client_id })).status, 400);
  const nuevo = await (await token(renovar)).json();
  a.equal(nuevo.scope, 'relevos');
  const bearer = key => ({ authorization: 'Bearer ' + key });
  const mcp = (url, key, method = 'tools/list', params = {}) =>
    post(url, { jsonrpc: '2.0', id: 1, method, params }, bearer(key));
  const key = nuevo.access_token;
  a.equal((await mcp(remoto + '/mcp', key)).status, 401);
  a.equal((await mcp(recurso, titan.access_token)).status, 401);
  a.equal((await mcp(recurso, secreto)).status, 401);
  a.equal((await mcp(local + '/mcp', secreto)).status, 401);
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
  const cli = new Client({ name: 'prueba', version: '1' });
  const canal = new StreamableHTTPClientTransport(new URL(recurso), {
    requestInit: { headers: bearer(key) },
  });
  await cli.connect(canal);
  a.equal((await cli.listTools()).tools.length, 7);
  const cruzada = await post(remoto + '/mcp',
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { ...bearer(titan.access_token), 'mcp-session-id': canal.sessionId });
  a.equal(cruzada.status, 403);
  const puente = new Client({ name: 'taller', version: '1' });
  try {
    await puente.connect(new StdioClientTransport({
      command: process.execPath, args: [path.resolve(__dirname, '../stdio.cjs')],
      env: { TITAN_IA_DIR: path.join(tmp, 'ia'), TITAN_DATOS: datos,
        NODE_PATH: process.env.NODE_PATH || '', TITAN_IA_PUERTO: new URL(local).port },
    }));
    const nombres = (await puente.listTools()).tools.map(x => x.name);
    a.ok(nombres.includes('read_backup_coding') && !nombres.includes('claim_task'));
  } finally { await puente.close(); }
  const lista = async (url, k) => (await (await mcp(url, k)).json()).result.tools;
  a.equal((await lista(recurso, key)).length, 7);
  const habituales = await lista(remoto + '/mcp', titan.access_token);
  a.ok(habituales.some(x => x.name === 'read_backup_coding'));
  a.ok(!habituales.some(x => x.name === 'claim_task'));
  const call = async (name, args = { id }) =>
    (await (await mcp(recurso, key, 'tools/call', { name, arguments: args })).json()).result;
  a.equal((await call('claim_task')).structuredContent.estado, 'reclamada');
  a.equal((await call('get_task')).structuredContent.entradas.length, 154);
  // Regresión: un cliente que abre una sesión nueva por llamada y no cierra las previas.
  // Con tope 4 y sin evicción de ociosas de la misma identidad, la 4ª conexión da 429.
  const abandonados = [];
  try {
    for (let i = 0; i < 7; i++) {
      const c = new Client({ name: 'relevo-rotatorio', version: '1' });
      const tr = new StreamableHTTPClientTransport(new URL(recurso), { requestInit: { headers: bearer(key) } });
      abandonados.push(c);
      await c.connect(tr);
      a.equal((await c.listTools()).tools.length, 7);
      a.equal((await call('get_review')).structuredContent.estado, 'reclamada');
    }
  } finally { for (const c of abandonados) await c.close().catch(() => {}); }

  for (let i = 0; i < 30; i++) a.ok((await call('task_updates', { id, desde: 0 })).structuredContent);
  a.ok((await call('task_updates', { id, desde: 0 })).isError);
  const entrega = { propuesta: ficha.entradas.map(x => ({ ...x, espanol: 'Encendido apagado: modo suave; verificado',
    fuente: 'Clave alemana GM5.C05; traducción de taller', confianza: 'alta' })), relevo: 'Revisar',
    pruebas: [{ comando: 'Sin ejecución', prueba: 'Prueba', resultado: 'PENDIENTE' }] };
  a.equal((await call('submit_proposal', { id, entrega })).structuredContent.estado, 'entregada');
  const revisar = (k, body = {}) => post(local + '/relevos/revision', body, bearer(k));
  for (const k of [key, titan.access_token, s.seguridad.tokenLocal(), azar()])
    a.equal((await revisar(k)).status, 403);
  a.equal((await post(remoto + '/relevos/revision', {}, bearer(secreto))).status, 404);
  a.equal((await (await revisar(secreto)).json()).entrega.propuesta.length, 154);
  a.ok((await revisar(secreto, { decision: { estado: 'aceptada', motivo: 'Prueba' } })).ok);
  fs.unlinkSync(huella);
  a.equal((await revisar(secreto)).status, 403);
  a.equal((await call('get_review')).structuredContent.revision.estado, 'aceptada');
  const autor = (await estado()).clientes.find(x => x.nombre === 'Autor relevos GM5');
  a.ok((await centro('clientes/revocar', { id: autor.id })).ok);
  a.equal((await mcp(recurso, key)).status, 401);
  await a.rejects(cli.listTools());
  await cli.close();
  a.equal((await token({ ...renovar, refresh_token: nuevo.refresh_token })).status, 400);
  a.equal((await lista(remoto + '/mcp', titan.access_token)).length, habituales.length);
  a.equal(intentos, 0);
});
