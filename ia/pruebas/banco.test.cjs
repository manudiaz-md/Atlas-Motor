'use strict';
/* Herramientas MCP del banco virtual. No hay coche ni firmware de BMW: se comprueba la superficie
   (esquemas, origen ARCHIVO, autorizaEscritura:false) y que las entradas inválidas se rechazan.
   La física está cubierta en pruebas/banco-virtual.test.cjs y la orquestación en
   pruebas/banco-servicio.test.cjs. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { crearServicio } = require('../src/servicio.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-banco-ia-'));
const env = { ...process.env, TITAN_DATOS: path.join(tmp, 'datos'), TITAN_IA_DIR: path.join(tmp, 'ia'), TITAN_IA_PUERTO: '0' };
let servicio, base, token, cliente;
const opcionesMotor = { runCatalog: async () => { throw Error('Sin vehículo en las pruebas.'); } };

before(async () => {
  fs.mkdirSync(env.TITAN_DATOS, { recursive: true });
  fs.mkdirSync(env.TITAN_IA_DIR, { recursive: true });
  servicio = crearServicio({ env, puerto: 0, opcionesMotor });
  base = 'http://127.0.0.1:' + (await servicio.arrancar());
  token = servicio.seguridad.tokenLocal();
  cliente = new Client({ name: 'prueba-banco', version: '1' });
  await cliente.connect(
    new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { Authorization: 'Bearer ' + token } } }),
  );
});
after(async () => {
  await cliente.close();
  await servicio.cerrar();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
});

const usar = async (nombre, args = {}) => {
  const r = await cliente.callTool({ name: nombre, arguments: args });
  return { error: r.isError === true, texto: r.content[0].text, datos: r.structuredContent };
};
const bien = async (nombre, args) => {
  const r = await usar(nombre, args);
  assert.equal(r.error, false, nombre + ': ' + r.texto);
  return r.datos;
};

const BANCO = [
  'get_virtual_bench',
  'evaluate_map',
  'calibrate_engine_model',
  'update_engine_model',
  'simulate_map_change',
  'find_map_variants',
  'freeze_prediction',
  'contrast_prediction',
  'estimate_wheel_power',
  'add_dyno_measurement',
  'contrast_with_dyno',
  'calibrate_absolute_from_dyno',
];

test('las ocho herramientas del banco están, con esquema de entrada y de salida', async () => {
  const { tools } = await cliente.listTools();
  const por = new Map(tools.map((t) => [t.name, t]));
  for (const n of BANCO) {
    assert.ok(por.has(n), 'falta ' + n);
    assert.equal(por.get(n).inputSchema.type, 'object');
    assert.equal(por.get(n).outputSchema.type, 'object');
    assert.doesNotMatch(n, /^(write|execute|flash|clear)/);
  }
});

test('get_virtual_bench da el estado de un coche con origen ARCHIVO y sin autorizar escritura', async () => {
  await bien('create_learning_car', {
    nombre: 'Banco IA',
    motor: 'M52TUB25',
    familia: 'MS42',
    cambio: 'manual',
    gasolina: 98,
  });
  const coches = (await bien('list_learning_cars')).coches;
  const coche = coches[0].id;
  const b = await bien('get_virtual_bench', { coche });
  assert.equal(b.origen, 'ARCHIVO');
  assert.equal(b.calibrado, false);
  assert.equal(b.autorizaEscritura, false);
  assert.equal(b.coche, coche);
  assert.ok(Array.isArray(b.avisos) && b.avisos.length);
});

test('entradas inválidas o sin mapa de referencia se rechazan sin inventar datos', async () => {
  // Coche inexistente.
  assert.equal((await usar('get_virtual_bench', { coche: 'no-existe' })).error, true);
  // calibrate exige vehiculo (con la masa).
  assert.equal((await usar('calibrate_engine_model', { coche: 'no-existe' })).error, true);
  // evaluate_map sin puntos: lo rechaza el esquema.
  assert.equal((await usar('evaluate_map', { sesion: 'x' })).error, true);
  // Sin sesión válida ni mapa puesto no se puede evaluar.
  const r = await usar('evaluate_map', { sesion: '..', puntos: [{ rpm: 3000, carga: 450 }] });
  assert.equal(r.error, true);
  // add_dyno_measurement rechaza una medición sin «lugar».
  assert.equal(
    (await usar('add_dyno_measurement', { coche: 'no-existe', medicion: { puntos: [] } })).error,
    true,
  );
});

test('las herramientas de validación nuevas responden con origen ARCHIVO y sin autorizar escritura', async () => {
  const coche = (await bien('list_learning_cars')).coches[0]?.id;
  assert.ok(coche, 'debe existir el coche creado antes');
  // Sin masa ni pruebas, las lanzadas no estiman, pero responden sin inventar cifras.
  const r = await bien('estimate_wheel_power', { coche });
  assert.equal(r.origen, 'ARCHIVO');
  assert.equal(r.autorizaEscritura, false);
  assert.ok(['sin datos', 'sin tiradas', 'estimado'].includes(r.estado));
});
