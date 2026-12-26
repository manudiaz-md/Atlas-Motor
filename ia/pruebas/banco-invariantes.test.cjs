'use strict';
/* Invariante 2 (superficie MCP): las ocho herramientas del banco virtual reciben coche/sesión y
   datos de cálculo, pero NUNCA bytes de un BIN ni un archivo de firmware. La IA no puede subir un
   mapa binario por el banco: trabaja sobre sesiones ya abiertas. La añade el tester; no toca los
   ficheros del implementador. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { crearServicio } = require('../src/servicio.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-banco-inv-ia-'));
const env = { ...process.env, TITAN_DATOS: path.join(tmp, 'datos'), TITAN_IA_DIR: path.join(tmp, 'ia'), TITAN_IA_PUERTO: '0' };
let servicio, base, token, cliente;
const opcionesMotor = { runCatalog: async () => { throw Error('Sin vehículo en las pruebas.'); } };

before(async () => {
  fs.mkdirSync(env.TITAN_DATOS, { recursive: true });
  fs.mkdirSync(env.TITAN_IA_DIR, { recursive: true });
  servicio = crearServicio({ env, puerto: 0, opcionesMotor });
  base = 'http://127.0.0.1:' + (await servicio.arrancar());
  token = servicio.seguridad.tokenLocal();
  cliente = new Client({ name: 'prueba-banco-inv', version: '1' });
  await cliente.connect(
    new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { Authorization: 'Bearer ' + token } } }),
  );
});
after(async () => {
  await cliente.close();
  await servicio.cerrar();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
});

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
// Palabras que delatarían la entrada de un binario o un archivo de firmware por el banco.
const PROHIBIDAS = /bin|firmware|bytes|buffer|base64|flash|eeprom|hex|\barchivo\b|\bruta\b/i;
// Nombres de entrada que el banco sí admite (identificadores y datos de cálculo, no binarios).
const PERMITIDAS = new Set([
  'coche', 'sesion', 'propuesta', 'sesionB', 'propuestaB', 'puntos', 'pedido', 'pedidos',
  'vehiculo', 'simulacion', 'prediccion', 'prueba', 'referencia', 'fecha', 'limite',
  'antes', 'despues', 'medicion', 'lado', 'aceptacion', 'condiciones',
]);

test('INV2: ninguna herramienta del banco acepta bytes de un BIN ni un archivo', async () => {
  const { tools } = await cliente.listTools();
  const por = new Map(tools.map((t) => [t.name, t]));
  for (const n of BANCO) {
    const h = por.get(n);
    assert.ok(h, 'falta ' + n);
    const props = h.inputSchema.properties ?? {};
    for (const clave of Object.keys(props)) {
      assert.ok(PERMITIDAS.has(clave), n + ' tiene una entrada inesperada: ' + clave);
      assert.doesNotMatch(clave, PROHIBIDAS, n + ': la entrada «' + clave + '» huele a binario.');
      // Tampoco el tipo ni la descripción deben pedir un BIN, firmware o base64.
      const txt = JSON.stringify(props[clave]);
      assert.doesNotMatch(
        txt,
        /\bBIN\b|firmware|base64|\bbytes\b|EEPROM|\bflash\b/i,
        n + ': la entrada «' + clave + '» menciona binarios.',
      );
    }
    // El nombre no sugiere ninguna acción de escritura o grabación.
    assert.doesNotMatch(n, /^(write|execute|flash|clear|upload|import|program)/);
  }
});
