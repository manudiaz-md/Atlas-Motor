'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  comparable,
  format,
  parseArguments,
  sourcePath,
  verify,
} = require('../herramientas/comprobar-estilo.cjs');
const root = path.resolve(__dirname, '..');
const tool = path.join(root, 'herramientas', 'comprobar-estilo.cjs');

test('Prettier vendorizado conserva las huellas y se ejecuta sin resolver dependencias', async () => {
  verify();
  for (const [source, parser] of [
    ['const x={answer:42};', 'babel'],
    ['p{color:#fff}', 'css'],
    ['<p>un <em>detalle</em> fino</p>', 'html'],
    ['{"respuesta":42}', 'json'],
  ]) {
    const formatted = await format(source, parser);
    assert.notEqual(formatted, source, parser);
    assert.equal(await format(formatted, parser), formatted, parser);
  }
});

test('El formato conserva espacios significativos y no reescribe bloques incrustados', async () => {
  const html = '<pre>uno  dos\n   tres</pre><script>window.a=  "a b";</script>';
  const result = await format(html, 'html');
  assert.match(result, /uno  dos\n   tres/);
  assert.match(result, /window\.a= {2}"a b";/);
  const script = 'const comando = String.raw\`a:  b\nc:\${2 + 3}\`;';
  assert.match(await format(script, 'babel'), /a:  b\nc:/);
});

test('Rutas, modos y finales de línea son portables y acotados', () => {
  assert.throws(() => sourcePath('../fuera.js'), /ruta relativa/);
  assert.throws(() => sourcePath('C:/fuera.js'), /ruta relativa/);
  assert.throws(
    () => sourcePath('herramientas/vendorizado/prettier/standalone.mjs'),
    /ruta relativa/,
  );
  assert.throws(() => parseArguments(['--escribir', '--comprobar']), /un solo modo/);
  assert.equal(comparable('a\r\nb\r\n'), 'a\nb\n');
  assert.deepEqual(parseArguments(['--comprobar', 'iniciar.cjs']), {
    write: false,
    paths: ['iniciar.cjs'],
  });
});

test('Entrada de usuario solo comprueba por defecto y no reescribe archivos', () => {
  const baseline = require('../herramientas/estilo-archivos.json');
  const targets = baseline.map((name) => path.join(root, name));
  const previous = targets.map((name) => fs.readFileSync(name));
  const output = execFileSync(process.execPath, [tool, '--comprobar'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '', npm_config_offline: 'true' },
  });
  assert.match(output, /Estilo correcto/);
  targets.forEach((name, i) => assert.deepEqual(fs.readFileSync(name), previous[i]));
});
