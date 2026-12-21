'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const iniciar = require('../app/iniciar.cjs');

test('dos identificaciones de Luces y un informe reutilizan una sola copia de la sesión', async (t) => {
  const temp = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temp, 'titan-luces-una-copia-'));
  const impedir = () => assert.fail('El ensayo no puede llamar a hardware.');
  const server = iniciar({
    root,
    ventanaNativa: true,
    runCatalog: impedir,
    runLsz: impedir,
    readState: async () => [{ k: null, ftdi: [] }, false],
  });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (path.dirname(root) === temp && path.basename(root).startsWith('titan-luces-una-copia-'))
      fs.rmSync(root, { recursive: true, force: true });
  });
  if (!server.listening) await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const panel = await (await fetch(url)).text();
  const token = JSON.parse(/id="rev6-session">([^<]+)/.exec(panel)[1]);
  const post = async (endpoint, body) => {
    const r = await fetch(url + endpoint, {
      method: 'POST',
      headers: { Origin: url, 'X-Session': token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, 200, endpoint);
    return r;
  };
  const id = { modo: 'demo', destino: 'coche', modulo: 'luces', accion: 'identificar' };
  const x = await (await post('/taller/accion', id)).json();
  const y = await (await post('/taller/accion', id)).json();
  const ref = await (await post('/informes/vehiculo', { modo: 'demo', destino: 'coche' })).json();
  const lsz = ref.lecturaPanel.modulos.find((m) => m.id === 'luces');
  const ruta = path.join(root, x.copia.archivo);
  assert.equal(y.copia.archivo, x.copia.archivo);
  assert.equal(lsz.copia.archivo, x.copia.archivo);
  assert.equal(lsz.copia.sha256, x.copia.sha256);
  assert.equal(fs.readdirSync(path.dirname(ruta)).filter((n) => n.endsWith('.json')).length, 1);
  assert.equal(createHash('sha256').update(fs.readFileSync(ruta)).digest('hex'), x.copia.sha256);
  const html = await (await post('/informes/archivo', { archivo: ref.html })).text();
  for (const key of ['motor', 'cuadro', 'dsc', 'clima'])
    assert.equal(ref.lecturaPanel.modulos.find((m) => m.id === key).estado, 'ok');
  assert.match(html, /4 de 8 módulos leídos/);
  assert.ok(html.includes(x.copia.sha256));
});
