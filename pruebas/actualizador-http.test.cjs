'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const iniciar = require('../app/iniciar.cjs');
test('Ajustes llega al servidor local; CSRF, formato y ámbito de las acciones están cerrados', async (t) => {
  const llamadas = [];
  const server = iniciar({
    ventanaNativa: true,
    runCatalog: () => assert.fail('No tocar hardware.'),
    actualizador: {
      async estado() {
        return {
          instalada: '6.0.0',
          anterior: null,
          pendiente: null,
          disponible: true,
          puedeInstalar: false,
          credencial: 'NO_MOSTRAR',
          ruta: 'NO_MOSTRAR',
          aviso: { codigo: 'revertido', version: '6.0.0', directorio: 'NO_MOSTRAR' },
        };
      },
      async buscar() {
        llamadas.push('buscar');
        return { version: '6.0.1', cambios: 'Texto de ensayo' };
      },
      async preparar(x) {
        llamadas.push(['preparar', x]);
        return { version: '6.0.1', stageId: 'a'.repeat(32) };
      },
      async solicitarInstalacion() {
        throw Object.assign(Error('Desactivada.'), { code: 'no_instalacion' });
      },
    },
  });
  t.after(() => new Promise((res) => server.close(res)));
  if (!server.listening) await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const home = await (await fetch(url)).text();
  assert.match(home, /actualizaciones-ui\.js/);
  assert.equal((await fetch(url + '/app/actualizaciones-ui.js')).status, 200);
  const key = JSON.parse(home.match(/id="rev6-session">([^<]+)/)[1]);
  const post = (route, body, sesion = key, origin = url) =>
    fetch(url + '/actualizaciones/' + route, {
      method: 'POST',
      headers: {
        Origin: origin,
        'X-Session': sesion,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const estado = await (await fetch(url + '/actualizaciones/estado')).json();
  assert.equal(estado.puedeInstalar, false);
  assert.doesNotMatch(JSON.stringify(estado), /NO_MOSTRAR|credencial|directorio/);
  assert.equal((await fetch(url + '/escritorio/actualizaciones-config.json')).status, 404);
  assert.equal((await fetch(url + '/escritorio/credencial-actualizador.cjs')).status, 404);
  assert.equal((await post('buscar', undefined, 'mal')).status, 403);
  assert.equal((await post('buscar', undefined, key, 'https://ejemplo.test')).status, 403);
  assert.equal((await post('buscar', { repositorio: 'otro/repositorio' })).status, 403);
  assert.equal(llamadas.length, 0);
  assert.equal((await (await post('buscar')).json()).version, '6.0.1');
  assert.equal((await post('preparar', { version: '6.0.1', url: 'otro' })).status, 400);
  assert.equal(
    (await (await post('preparar', { version: '6.0.1' })).json()).stageId,
    'a'.repeat(32),
  );
  assert.equal(
    (await (await post('instalar', { stageId: 'a'.repeat(32) })).json()).codigo,
    'no_instalacion',
  );
  assert.deepEqual(llamadas, ['buscar', ['preparar', { version: '6.0.1' }]]);
});
