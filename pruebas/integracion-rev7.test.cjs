'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const start = require('../app/iniciar.cjs');

test('el taller local sirve la ficha de banco y guarda casos solo en sesión', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-rev7-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const server = start({ root });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(origin)).text();
  assert.match(html, /banco-dme\.js[^]*rev6-ui\.js/);
  const key = html.match(/id="rev6-session">"([^"]+)"/)[1];
  const ui = await fetch(origin + '/app/banco-dme.js');
  assert.equal(ui.status, 200);
  assert.match(await ui.text(), /function crearFichaBanco/);
  const caso = {
    familia: 'MS43',
    modo: 'demo',
    coche: '330Ci',
    unidad: 'DME-2',
    tipo: 'Tanda',
    estado: 'Pendiente',
    contexto: 'Prueba',
    accion: 'Comparar',
    resultado: 'Repetir',
  };
  const post = (ruta, datos, session = key) =>
    fetch(origin + '/banco/' + ruta, {
      method: 'POST',
      headers: { origin, 'X-Session': session, 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });
  assert.equal((await post('casos/guardar', caso, '')).status, 403);
  assert.equal((await post('casos/guardar', caso)).status, 200);
  const filtro = { ...caso, busca: '' };
  assert.equal((await (await post('casos', filtro)).json()).total, 1);
  assert.equal((await (await post('casos', { ...filtro, modo: 'fisico' })).json()).total, 0);
});

test('la receta de instalación incluye una sola copia de cada componente del banco', () => {
  const manifest = fs.readFileSync(path.join(__dirname, '../instalador/TITAN.iss'), 'utf8');
  for (const file of [
    'app/banco-dme.js',
    'agente/tandas.cjs',
    'agente/servidor-mcp.cjs',
    'paginas/banco-analisis.js',
    'docs/agente-tandas.md',
  ]) {
    assert.ok(fs.statSync(path.join(__dirname, '..', file)).isFile());
    assert.equal(manifest.split('\\' + file.replaceAll('/', '\\') + '"').length, 2, file);
  }
});
