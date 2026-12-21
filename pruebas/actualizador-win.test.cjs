'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const sync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crearPlataformaWindows } = require('../escritorio/actualizador-win.cjs');

const skip = process.platform !== 'win32';
async function entorno(t) {
  const base = sync.realpathSync.native(os.tmpdir()),
    d = await fs.mkdtemp(path.join(base, 'titan-stage-test-'));
  const app = path.join(d, 'Programs', 'TITAN');
  await fs.mkdir(app, { recursive: true });
  t.after(async () => {
    if (path.dirname(d) === base && path.basename(d).startsWith('titan-stage-test-'))
      await fs.rm(d, { recursive: true, force: true });
  });
  return { root: app, localAppData: d };
}
test(
  'Windows staging: instala solo desde la ruta empaquetada y almacena fuera; no ejecuta nada',
  { skip },
  async (t) => {
    const env = await entorno(t);
    const f = crearPlataformaWindows(env);
    assert.ok(f);
    assert.equal(f.capacidadInstalar, false);
    assert.equal(crearPlataformaWindows({ ...env, root: env.localAppData }), null);
    const pack = {
      version: '1.2.3',
      manifestBytes: Buffer.from('{}'),
      signatureBytes: Buffer.alloc(64),
      installerBytes: Buffer.from('fixture'),
    };
    const id = await f.stage(pack);
    assert.match(id, /^[a-f0-9]{32}$/);
    assert.deepEqual(await f.readStage(id), pack);
    await assert.rejects(f.readStage('../'));
    assert.deepEqual(await fs.readdir(env.root), []);
    assert.deepEqual(await f.leerSeguridad(), { busy: true, speed: null, stationary: false });
    for (const method of ['launchRecovery', 'waitForExit', 'install', 'launchAndCheck'])
      assert.throws(() => f[method]({}), /no están habilitadas/);
    const file = path.join(
      env.localAppData,
      'TITAN',
      'Actualizaciones',
      'Preparadas',
      id,
      'manifiesto.ed25519',
    );
    await fs.writeFile(file, Buffer.alloc(65));
    await assert.rejects(f.readStage(id));
  },
);
test(
  'Windows staging bloquea operaciones solapadas y guarda el estado local sin tocar la instalación',
  { skip },
  async (t) => {
    const f = crearPlataformaWindows(await entorno(t));
    let suelta;
    const barrera = new Promise((ok) => {
      suelta = ok;
    });
    let activa;
    const dentro = new Promise((ok) => {
      activa = ok;
    });
    const primera = f.withLock(async () => {
      activa();
      await barrera;
    });
    await dentro;
    await assert.rejects(
      f.withLock(() => assert.fail()),
      { code: 'pendiente' },
    );
    suelta();
    await primera;
    await f.withLock(() => f.savePending({ fase: 'pendiente' }));
    assert.deepEqual(await f.readPending(), { fase: 'pendiente' });
    await f.savePending({ fase: 'verificado' });
    assert.deepEqual(await f.readPending(), { fase: 'verificado' });
    await f.savePending(null);
    assert.equal(await f.readPending(), null);
    await f.report({ codigo: 'prueba' });
    assert.deepEqual(await f.leerResultado(), { codigo: 'prueba' });
  },
);
