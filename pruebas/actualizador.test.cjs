'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, sign, createHash, generateKeyPairSync } = require('node:crypto');
const { crearActualizador, recuperarPendiente } = require('../escritorio/actualizador.cjs');
const sha = (x) => createHash('sha256').update(x).digest('hex');
const TOKEN = 'fixture_only_token_123456789';
const V = '6.0.1',
  BASE = 'https://api.github.com/repos/lab/privado';
const keys = generateKeyPairSync('ed25519'),
  wrong = generateKeyPairSync('ed25519');
const good = Buffer.from('instalador ficticio de ensayo');
const manifestBytes = Buffer.from(
  JSON.stringify({
    formato: 'titan-actualizacion/1',
    version: V,
    archivos: [
      { nombre: 'TITAN-' + V + '-windows-x64.exe', tamano: good.length, sha256: sha(good) },
    ],
  }),
);
const backupId = 'bb'.repeat(16);
function setup(op = {}) {
  const calls = [],
    stages = new Map(),
    reports = [],
    files = [],
    installs = [],
    restored = [];
  let pending = null,
    previous = null,
    safety = { busy: false, speed: 0, stationary: true };
  const signatureBytes = sign(null, manifestBytes, op.badKey ? wrong.privateKey : keys.privateKey);
  const api = async (url, options) => {
    calls.push({ url, bearer: !!options.headers.Authorization });
    if (url === BASE)
      return Response.json({
        full_name: 'lab/privado',
        private: !op.public,
        visibility: op.public ? 'public' : 'private',
      });
    if (url === BASE + '/releases/latest')
      return Response.json({
        tag_name: 'v' + V,
        draft: false,
        prerelease: false,
        assets: [
          { name: 'manifiesto.json', id: 10 },
          { name: 'manifiesto.ed25519', id: 20 },
          { name: 'TITAN-' + V + '-windows-x64.exe', id: 30 },
        ],
        body: 'Correcciones ' + TOKEN,
      });
    if (url.endsWith('/10')) return new Response(manifestBytes);
    if (url.endsWith('/20')) return new Response(op.noSig ? Buffer.alloc(0) : signatureBytes);
    if (url.endsWith('/30'))
      return new Response(null, {
        status: 302,
        headers: {
          location: op.badRedirect
            ? 'https://example.test/asset'
            : 'https://release-assets.githubusercontent.com/download',
        },
      });
    if (url === 'https://release-assets.githubusercontent.com/download')
      return new Response(op.badHash ? Buffer.from(good.map((b, i) => (i ? b : 0))) : good);
    throw new Error(TOKEN);
  };
  const platform = {
    withLock: (fn) => fn(),
    leerSeguridad: async () => safety,
    waitForExit: async () => {},
    readPending: async () => pending,
    savePending: async (p) => {
      pending = p;
      files.push(JSON.stringify(p));
    },
    stage: async (p) => {
      const id = randomUUID().replaceAll('-', '');
      stages.set(id, p);
      files.push(JSON.stringify(p));
      return id;
    },
    readStage: async (id) => stages.get(id),
    launchRecovery: async () => {},
    readPrevious: async () => previous,
    savePrevious: async (v) => {
      previous = v;
      files.push(JSON.stringify(v));
    },
    backup: async () => backupId,
    install: async (p) => installs.push(p),
    launchAndCheck: async (p) => (op.failBoot ? p.version !== V : true),
    restore: async (p) => restored.push(p),
    report: async (r) => reports.push(r),
    leerResultado: async () => reports.at(-1) || null,
  };
  const a = crearActualizador({
    repositorio: 'lab/privado',
    versionActual: '6.0.0',
    clavePublica: keys.publicKey,
    cargarCredencial: async () => TOKEN,
    platform,
    fetchImpl: api,
  });
  return {
    a,
    calls,
    stages,
    platform,
    files,
    installs,
    restored,
    reports,
    fijarSeguridad(s) {
      safety = s;
    },
  };
}
test('consulta privada y consentimiento antes de descargar; CDN nunca recibe token', async () => {
  const x = setup();
  await assert.rejects(x.a.preparar({ version: V }), { code: 'seleccion' });
  assert.equal(x.calls.length, 0);
  assert.deepEqual(await x.a.buscar(), { version: V, cambios: 'Correcciones [omitido]' });
  assert.deepEqual(
    x.calls.map((c) => c.url),
    [BASE, BASE + '/releases/latest'],
  );
  const p = await x.a.preparar({ version: V });
  assert.equal(x.calls.at(-1).bearer, false);
  assert.ok(x.calls.slice(0, -1).every((c) => c.bearer));
  await x.a.solicitarInstalacion(p);
  assert.ok(x.files.every((f) => !f.includes(TOKEN)));
});
test('firma ausente/incorrecta y hash alterado no se preparan', async () => {
  for (const [op, code] of [
    [{ noSig: true }, 'firma'],
    [{ badKey: true }, 'firma'],
    [{ badHash: true }, 'hash'],
  ]) {
    const x = setup(op);
    await x.a.buscar();
    await assert.rejects(x.a.preparar({ version: V }), { code });
    assert.equal(x.stages.size, 0);
    if (code === 'firma') assert.ok(!x.calls.some((c) => c.url.endsWith('/30')));
  }
});
test('bloquea origen público y redirección no fijada', async () => {
  let x = setup({ public: true });
  await assert.rejects(x.a.buscar(), { code: 'no_privado' });
  assert.equal(x.calls.length, 1);
  x = setup({ badRedirect: true });
  await x.a.buscar();
  await assert.rejects(x.a.preparar({ version: V }), { code: 'red' });
  assert.ok(!x.calls.some((c) => c.url.includes('example.test')));
});
test('bloquea operación, movimiento e incertidumbre: sin journal ni instalación', async () => {
  const x = setup();
  await x.a.buscar();
  const p = await x.a.preparar({ version: V });
  for (const s of [
    { busy: true, speed: 0, stationary: true },
    { busy: false, speed: 1, stationary: true },
    { busy: false, speed: 0, stationary: false },
    null,
  ]) {
    x.fijarSeguridad(s);
    await assert.rejects(x.a.solicitarInstalacion(p), { code: 'seguridad' });
    assert.equal(await x.platform.readPending(), null);
  }
  assert.equal(x.installs.length, 0);
});
test('si la candidata no arranca, recupera automáticamente la anterior y avisa', async () => {
  const x = setup({ failBoot: true });
  await x.a.buscar();
  await x.a.solicitarInstalacion(await x.a.preparar({ version: V }));
  assert.deepEqual(
    await recuperarPendiente({ platform: x.platform, clavePublica: keys.publicKey }),
    { codigo: 'revertido', version: '6.0.0' },
  );
  assert.deepEqual(x.restored, [{ backupId, version: '6.0.0' }]);
  assert.equal(await x.platform.readPending(), null);
  assert.equal(x.installs.length, 1);
  assert.ok(x.files.every((f) => !f.includes(TOKEN)));
});
test('la recuperación valida otra vez los bytes y no instala un fichero reemplazado', async () => {
  const x = setup();
  await x.a.buscar();
  const ref = await x.a.preparar({ version: V });
  await x.a.solicitarInstalacion(ref);
  x.stages.get(ref.stageId).installerBytes = Buffer.alloc(good.length);
  await assert.rejects(recuperarPendiente({ platform: x.platform, clavePublica: keys.publicKey }), {
    code: 'hash',
  });
  assert.equal(x.installs.length, 0);
});
test('si la aplicación anterior existe, solicita su restauración con cita separada', async () => {
  const x = setup();
  await x.platform.savePrevious({ version: '5.9.9', backupId });
  assert.deepEqual(await x.a.solicitarVuelta(), { pendiente: 'restauracion' });
  assert.deepEqual(
    await recuperarPendiente({ platform: x.platform, clavePublica: keys.publicKey }),
    { codigo: 'actualizado', version: '5.9.9' },
  );
  assert.equal(x.restored.length, 1);
});

test('Ajustes rechaza firma ausente o de otra clave antes de descargar o preparar', async (t) => {
  const { once } = require('node:events');
  const iniciar = require('../app/iniciar.cjs');
  for (const opciones of [{ noSig: true }, { badKey: true }]) {
    const x = setup(opciones);
    const server = iniciar({
      ventanaNativa: true,
      actualizador: x.a,
      runCatalog: () => assert.fail('Hardware no autorizado'),
    });
    t.after(() => new Promise((resolve) => server.close(resolve)));
    if (!server.listening) await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const home = await (await fetch(url)).text();
    const key = JSON.parse(home.match(/id="rev6-session">([^<]+)/)[1]);
    const post = (accion, body) =>
      fetch(url + '/actualizaciones/' + accion, {
        method: 'POST',
        headers: {
          Origin: url,
          'X-Session': key,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    assert.equal((await post('buscar')).status, 200);
    const result = await post('preparar', { version: V });
    assert.equal(result.status, 503);
    assert.equal((await result.json()).codigo, 'firma');
    assert.equal(x.stages.size, 0);
    assert.ok(!x.calls.some((c) => c.url.endsWith('/30')));
    assert.equal(await x.platform.readPending(), null);
  }
});
