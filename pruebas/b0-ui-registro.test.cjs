'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { crearRegistro } = require('../escritorio/registro-marcha.cjs');
const { rutasAprendizaje } = require('../escritorio/aprendizaje-servicio.cjs');
const modelo = require('../paginas/registro-conduccion.js');
test('B0 UI reabre la grabación simulada tras reinicio, con ruta y datos originales', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-ui-reg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const guardar = rutasAprendizaje['/aprendizaje/guardar-ejemplo'],
    listar = rutasAprendizaje['/aprendizaje/ejemplos'];
  const servicio = () => ({ registro: crearRegistro({ root }) });
  const s = servicio(),
    ejemplo = modelo.ejemplo('estable');
  const r = guardar(s, { escenario: ejemplo.id, cantidad: 81, origen: 'REAL' });
  assert.equal(r.origen, 'SIMULADO');
  assert.equal(r.archivo, 'Grabaciones/' + r.id + '.json');
  assert.deepEqual(r.filas, ejemplo.filas);
  assert.equal(fs.existsSync(path.join(root, r.archivo)), true);
  assert.deepEqual(listar(servicio()).registros, [r]);
  const corta = guardar(s, { escenario: 'estable', cantidad: 4 });
  assert.notEqual(corta.id, r.id);
  assert.deepEqual(corta.filas, ejemplo.filas.slice(0, 4));
  assert.throws(() => guardar(s, { escenario: 'estable', cantidad: 82 }));
  assert.throws(() => guardar(s, { escenario: 'desconocido', cantidad: 1 }));
  const f = path.join(root, r.archivo);
  const alterado = JSON.parse(fs.readFileSync(f));
  alterado.muestras[0].lectura[0].valor = 999;
  fs.writeFileSync(f, JSON.stringify(alterado));
  const despues = listar(servicio());
  assert.equal(despues.registros.length, 1);
  assert.equal(despues.danadas, 1);
});
