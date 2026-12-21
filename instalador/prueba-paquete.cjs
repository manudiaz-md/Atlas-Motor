'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { once } = require('node:events');

async function prueba(dir) {
  const start = require(path.join(dir, 'app/iniciar.cjs'));
  const { contract } = require(path.join(dir, 'agente/tandas.cjs'));
  assert.ok(contract.tools.some(t => t.name === 'historial-tandas'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-validacion-'));
  const server = start({ root });
  try {
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const html = await (await fetch(origin)).text();
    const key = html.match(/id="rev6-session">"([^"]+)"/)[1];
    for (const ruta of ['/app/banco-dme.js', '/app/rev6-ui.js', '/escritorio/estilo.css']) {
      assert.equal((await fetch(origin + ruta)).status, 200, ruta);
    }
    const caso = { familia: 'MS43', modo: 'demo', coche: '330Ci', unidad: 'DME-2',
      tipo: 'Tanda', estado: 'Pendiente', contexto: 'Prueba', accion: 'Comparar', resultado: 'Repetir', busca: '' };
    async function post(url) {
      const res = await fetch(origin + url, { method: 'POST', headers: { origin, 'X-Session': key,
        'Content-Type': 'application/json' }, body: JSON.stringify(caso) });
      assert.equal(res.status, 200);
      return res.json();
    }
    await post('/banco/casos/guardar');
    assert.equal((await post('/banco/casos')).total, 1);
    console.log('Taller, banco e historial de simulación correctos.');
  } finally {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
prueba(process.argv[2]).catch(e => { console.error(e); process.exitCode = 1; });
