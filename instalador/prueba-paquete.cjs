'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { once } = require('node:events');

async function prueba(dir) {
  const start = require(path.join(dir, 'app/iniciar.cjs'));
  const { contract } = require(path.join(dir, 'agente/tandas.cjs'));
  assert.ok(contract.tools.some((t) => t.name === 'historial-tandas'));
  const dyno = require(path.join(dir, 'paginas/virtual-dyno.js'));
  assert.equal(dyno.evaluar(dyno.ejemplo()).simulaciones, 1000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-validacion-'));
  const server = start({ root });
  try {
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const html = await (await fetch(origin)).text();
    const key = html.match(/id="rev6-session">"([^"]+)"/)[1];
    for (const ruta of [
      '/app/banco-dme.js',
      '/app/lecturas-pc.js',
      '/app/copias-ui.js',
      '/paginas/proyecto-e46.html',
      '/paginas/proyecto-e46.js',
      '/paginas/proyecto-e46-ui.js',
      '/app/rev6-ui.js',
      '/escritorio/estilo.css',
      '/paginas/virtual-dyno.html',
      '/paginas/virtual-dyno-ui.js',
      '/paginas/virtual-dyno.js',
    ]) {
      assert.equal((await fetch(origin + ruta)).status, 200, ruta);
    }
    const herramientas = await fetch(origin + '/pc/herramientas', {
      method: 'POST',
      headers: { origin, 'X-Session': key },
    });
    assert.equal(herramientas.status, 200);
    assert.equal(Object.keys(await herramientas.json()).length, 4);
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
      busca: '',
    };
    async function post(url) {
      const res = await fetch(origin + url, {
        method: 'POST',
        headers: { origin, 'X-Session': key, 'Content-Type': 'application/json' },
        body: JSON.stringify(caso),
      });
      assert.equal(res.status, 200);
      return res.json();
    }
    await post('/banco/casos/guardar');
    assert.equal((await post('/banco/casos')).total, 1);
    for (const accion of ['iniciar-csv', 'datos-vivo', 'guardar-csv']) {
      const res = await fetch(origin + '/taller/accion', {
        method: 'POST',
        headers: { origin, 'X-Session': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ modo: 'demo', destino: 'coche', modulo: 'motor', accion }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      if (accion === 'guardar-csv') assert.ok(fs.existsSync(path.join(root, data.archivo)));
    }
    console.log('Taller, historial, grabación CSV y Virtual Dyno correctos en simulación.');
  } finally {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
prueba(process.argv[2]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
