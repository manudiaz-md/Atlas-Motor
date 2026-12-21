'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../app/actualizaciones-ui.js'), 'utf8');
const panel = fs.readFileSync(path.join(__dirname, '../app/panel.html'), 'utf8');
const flush = () => new Promise(setImmediate);

for (const puedeInstalar of [true, false, undefined])
  test(
    'Ajustes exige permiso del backend para instalar y restaurar: ' + puedeInstalar,
    async () => {
      const elements = new Map(
        [...panel.matchAll(/id="(actualizaciones(?:-[^"]+)?|rev6-session)"/g)].map(([, id]) => [
          id,
          {
            textContent: '',
            addEventListener(_type, callback) {
              this.click = callback;
            },
          },
        ]),
      );
      elements.get('rev6-session').textContent = '"sesion simulada"';
      const calls = [];
      let allow = false;
      const responses = {
        estado: {
          instalada: '6.0.0',
          anterior: '5.0.0',
          pendiente: null,
          disponible: true,
          puedeInstalar,
        },
        buscar: { version: '6.1.0', cambios: 'Novedades verificadas.' },
        preparar: { version: '6.1.0', stageId: 'st-1' },
        instalar: { pendiente: 'instalacion' },
      };
      vm.runInNewContext(source, {
        document: { getElementById: (id) => elements.get(id) },
        window: { confirm: () => allow },
        fetch: async (route, options) => {
          const action = route.split('/').pop();
          calls.push({
            action,
            method: options.method,
            body: options.body,
            key: options.headers['X-Session'],
          });
          assert.ok(responses[action], action);
          return { ok: true, json: async () => responses[action] };
        },
      });
      const button = (name) => elements.get('actualizaciones-' + name);
      await flush();
      assert.deepEqual(
        calls.map((c) => c.action),
        ['estado'],
      );
      assert.equal(button('actual').textContent, '6.0.0');
      assert.equal(button('anterior').textContent, '5.0.0');
      assert.equal(button('instalar').disabled, true);
      assert.equal(button('preparar').disabled, true);
      button('buscar').click();
      await flush();
      assert.equal(calls[1].method, 'POST');
      assert.equal(calls[1].body, undefined);
      assert.equal(button('disponible').textContent, '6.1.0');
      assert.equal(button('cambios').textContent, 'Novedades verificadas.');
      assert.equal(button('instalar').disabled, true);
      button('preparar').click();
      await flush();
      assert.equal(calls[2].body, '{"version":"6.1.0"}');
      if (puedeInstalar !== true) {
        assert.equal(button('instalar').disabled, true);
        assert.equal(button('restaurar').disabled, true);
        button('instalar').click();
        button('restaurar').click();
        await flush();
        assert.equal(calls.length, 3);
        assert.match(button('mensaje').textContent, /Windows/);
        return;
      }
      button('instalar').click();
      await flush();
      assert.equal(calls.length, 3);
      allow = true;
      if (puedeInstalar !== true) {
        assert.equal(button('instalar').disabled, true);
        assert.equal(button('restaurar').disabled, true);
        button('instalar').click();
        button('restaurar').click();
        await flush();
        assert.equal(calls.length, 3);
        assert.match(button('mensaje').textContent, /Windows/);
        return;
      }
      button('instalar').click();
      await flush();
      assert.equal(calls[3].body, '{"stageId":"st-1"}');
      assert.ok(calls.every((c) => c.key === 'sesion simulada'));
      assert.equal(button('actual').textContent, '6.0.0');
      assert.equal(button('restaurar').disabled, true);
      assert.match(button('mensaje').textContent, /pendiente/i);
    },
  );
