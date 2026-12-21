'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { generateKeyPairSync, sign } = require('node:crypto');
const { verificarManifiesto } = require('../escritorio/firma-actualizador.cjs');
const { firmarVersion, MANIFIESTO, FIRMA } = require('../herramientas/firmar-version.cjs');
const { publicarVersion } = require('../herramientas/publicar-version.cjs');
const par = () => generateKeyPairSync('ed25519');
const contenido = (nombre = 'TITAN-1.2.3-windows-x64.exe') => ({
  formato: 'titan-actualizacion/1',
  version: '1.2.3',
  archivos: [{ nombre, tamano: 3, sha256: '2'.repeat(64) }],
});
const empaquetar = (m) => Buffer.from(JSON.stringify(m));
test('Ed25519 usa los bytes originales; cambio de contenido, otra clave o longitud inválida rechazan', () => {
  const p = par(),
    m = empaquetar(contenido()),
    firma = sign(null, m, p.privateKey);
  assert.deepEqual(verificarManifiesto(m, firma, p.publicKey), contenido());
  assert.throws(
    () => verificarManifiesto(Buffer.concat([m, Buffer.from('\n')]), firma, p.publicKey),
    /firma/,
  );
  assert.throws(() => verificarManifiesto(m, firma, par().publicKey), /firma/);
  assert.throws(() => verificarManifiesto(m, firma.subarray(0, 63), p.publicKey), /tamaño/);
});
test('firma válida no autoriza rutas, nombres alternativos, formatos inválidos ni archivos adicionales', () => {
  const p = par(),
    once = (m) => {
      const b = empaquetar(m);
      return verificarManifiesto(b, sign(null, b, p.privateKey), p.publicKey);
    };
  for (const n of ['../TITAN-1.2.3-windows-x64.exe', 'BMW.exe', 'TITAN-1.2.4-windows-x64.exe'])
    assert.throws(() => once(contenido(n)));
  for (const m of [
    { ...contenido(), version: '01.2.3' },
    { ...contenido(), formato: 'otro' },
    { ...contenido(), archivos: [...contenido().archivos, ...contenido().archivos] },
    { ...contenido(), archivos: [{ ...contenido().archivos[0], tamano: 0 }] },
  ])
    assert.throws(() => once(m));
});
test('firma local; publicación finge solo API oficial privada y no avanza si el instalador cambia', async (t) => {
  const base = fs.realpathSync(os.tmpdir()),
    d = fs.mkdtempSync(path.join(base, 'titan-firma-'));
  t.after(() => {
    if (path.dirname(d) === base && path.basename(d).startsWith('titan-firma-'))
      fs.rmSync(d, { recursive: true, force: true });
  });
  const { publicKey, privateKey } = par();
  const priv = path.join(d, 'test-private.pem'),
    pub = path.join(d, 'test-public.pem'),
    installer = path.join(d, contenido().archivos[0].nombre);
  fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  fs.writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
  fs.writeFileSync(installer, 'sim');
  await assert.rejects(
    firmarVersion({
      version: '1.2.3',
      instalador: installer,
      clavePrivada: priv,
      destino: d,
      repo: d,
    }),
    /fuera/,
  );
  await firmarVersion({ version: '1.2.3', instalador: installer, clavePrivada: priv, destino: d });
  assert.equal(fs.readFileSync(path.join(d, FIRMA)).length, 64);
  assert.equal(
    verificarManifiesto(
      fs.readFileSync(path.join(d, MANIFIESTO)),
      fs.readFileSync(path.join(d, FIRMA)),
      publicKey,
    ).archivos[0].tamano,
    3,
  );
  const repositorio = 'ejemplo/privado',
    calls = [];
  let flagged = false;
  const gh = (args) => {
    calls.push(args);
    return args[0] === 'api'
      ? JSON.stringify({
          private: flagged,
          visibility: flagged ? 'private' : 'public',
          full_name: repositorio,
        })
      : 'éxito';
  };
  const opts = { repositorio, version: '1.2.3', carpeta: d, clavePublica: pub, gh };
  await assert.rejects(publicarVersion(opts), /no confirmada/);
  assert.equal(calls.length, 0);
  await assert.rejects(publicarVersion({ ...opts, confirmado: true }), /privado/);
  assert.equal(calls.length, 1);
  flagged = true;
  assert.equal(await publicarVersion({ ...opts, confirmado: true }), 'éxito');
  assert.deepEqual(calls[1], ['api', '--hostname', 'github.com', 'repos/ejemplo/privado']);
  assert.deepEqual(calls[2].slice(0, 3), ['release', 'create', 'v1.2.3']);
  assert.ok(calls[2].includes('--verify-tag'));
  fs.writeFileSync(installer, 'foo');
  await assert.rejects(publicarVersion({ ...opts, confirmado: true }), /no coincide/);
  assert.equal(calls.length, 3);
});
