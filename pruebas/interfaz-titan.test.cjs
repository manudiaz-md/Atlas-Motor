'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { once } = require('node:events');
const start = require('../app/iniciar.cjs');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
test('menú común ordenado, estilos locales y progreso inicialmente oculto', () => {
  const panel = read('app/panel.html');
  const nav = panel.match(/<nav class="app-nav"[^>]*>[\s\S]*?<\/nav>/)[0];
  assert.deepEqual(
    [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]),
    [
      'inicio',
      'modulos',
      'datos-en-vivo',
      'codificacion',
      'reprogramacion',
      'banco',
      'informes',
      'agente-ia',
      'programas',
      'ajustes',
    ],
  );
  assert.match(panel, /id="tarea-global" hidden/);
  assert.match(panel, /role="progressbar"/);
  assert.match(panel, /<link rel="stylesheet" href="\/escritorio\/estilo\.css">/);
  assert.doesNotMatch(panel, /<style\b|\sstyle=|(?:href|src)="https?:\/\//i);
  assert.match(read('escritorio/estilo.css'), /prefers-reduced-motion: reduce/);
});
test('la interfaz sirve solo las fuentes y hojas de estilo permitidas, sin red exterior', async (t) => {
  const server = start({
    ventanaNativa: true,
    readState: async () => [{ pa: null, k: null }, false],
  });
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const paths = [
    ['/escritorio/estilo.css', 'text/css; charset=utf-8'],
    ['/escritorio/fuentes/inter.woff2', 'font/woff2'],
    ['/escritorio/fuentes/space-grotesk.woff2', 'font/woff2'],
  ];
  for (const [url, type] of paths) {
    const response = await fetch(origin + url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), type);
    if (type === 'font/woff2')
      assert.equal(
        Buffer.from(await response.arrayBuffer())
          .subarray(0, 4)
          .toString(),
        'wOF2',
      );
  }
  for (const file of ['config.json', 'policy.cjs', 'fuentes/inter-ofl.txt'])
    assert.equal((await fetch(origin + '/escritorio/' + file)).status, 404);
  assert.equal((await fetch(origin + '/agente/panel')).status, 403);
});
function contrast(a, b) {
  function y(s) {
    return s
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((acc, x, i) => acc + x * [0.2126, 0.7152, 0.0722][i], 0);
  }
  const [l, h] = [y(a), y(b)].sort((x, y) => x - y);
  return (h + 0.05) / (l + 0.05);
}
test('los textos pequeños y los estados de la paleta cumplen contraste 4,5:1', () => {
  const css = read('escritorio/estilo.css');
  const value = (n) => css.match(new RegExp('--' + n + ':\\s*(#[\\da-f]{6})', 'i'))[1];
  for (const [text, background] of [
    ['ink', 'base'],
    ['dim', 'card'],
    ['muted', 'field'],
    ['accent', 'card'],
    ['action-ink', 'accent'],
    ['ink', 'action-secondary'],
    ['ok', 'ok-bg'],
    ['warn', 'warn-bg'],
    ['danger', 'danger-bg'],
  ])
    assert.ok(contrast(value(text), value(background)) >= 4.5, text + '/' + background);
});
