'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { demo } = require('../paginas/banco-analisis.js');
const { abrirBanco, contract } = require('../agente/tandas.cjs');
const { createSession } = require('../agente/servidor-mcp.cjs');

function preparar(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-tandas-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const csv = demo('aceleracion');
  const otro = csv.replaceAll(';88;', ';89;');
  function add(name, data) {
    fs.writeFileSync(path.join(dir, name + '.csv'), data);
  }
  add('T0001-C001-aceleracion-98-rodillos-demo', csv);
  add('T0002-C002-aceleracion-98-rodillos-demo', otro);
  add('T0003-C002-aceleracion-95-rodillos-demo', otro);
  add('T0004-C002-aceleracion-98-rodillos-registro', otro);
  add('T0005-C002-aceleracion-98-rodillos-demo', csv);
  add('T0006-C002-aceleracion-98-ND-demo', otro);
  add('T0007-C002-aceleracion-98-rodillos-demo', 'texto privado');
  add('privado', 'texto privado');
  return { dir, add };
}
const inicio = [
  {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'prueba', version: '1' },
    },
  },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
];
const call = (name, args) => ({
  jsonrpc: '2.0',
  id: 2,
  method: 'tools/call',
  params: { name, arguments: args },
});
test('MCP por stdio devuelve solo el resumen de la prueba seleccionada', (t) => {
  const { dir } = preparar(t);
  const input =
    [...inicio, call('resumen-tanda', { tanda: 'T0001' })]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n';
  const out = execFileSync(process.execPath, [require.resolve('../agente/tandas.cjs'), dir], {
    input,
    encoding: 'utf8',
    timeout: 5000,
  });
  const result = JSON.parse(out.trim().split('\n').at(-1)).result.structuredContent;
  assert.equal(result.segmento.valido, true);
  assert.equal(result.origen, 'demo');
  assert.doesNotMatch(out, /serie|texto privado|\.csv/);
});
test('historial aislado, comparación B menos A y rechazos sin métricas diferenciales', async (t) => {
  const { dir, add } = preparar(t);
  const dispatch = createSession({ contract, invoke: abrirBanco(dir) });
  for (const msg of inicio) await dispatch(msg);
  const get = async (name, args) => (await dispatch(call(name, args))).result.structuredContent;
  assert.equal((await get('historial-tandas', {})).tandas.length, 7);
  const comp = (b) => get('comparar-tandas', { a: 'T0001', b });
  const ok = await comp('T0002');
  assert.equal(ok.comparables, true);
  assert.equal(ok.diferencias.temperaturaInicial, 1);
  for (const b of ['T0001', 'T0003', 'T0004', 'T0005', 'T0006']) {
    const r = await comp(b);
    assert.equal(r.comparables, false);
    assert.deepEqual(r.diferencias, {});
  }
  assert.equal((await dispatch(call('resumen-tanda', { tanda: '../x' }))).error.code, -32602);
  assert.equal((await dispatch(call('preparar-bin', {}))).error.code, -32602);
  const fail = await dispatch(call('resumen-tanda', { tanda: 'T0007' }));
  assert.equal(fail.result.isError, true);
  assert.doesNotMatch(JSON.stringify(fail), /texto privado/);
  add('T0001-C009-frio-98-rodillos-demo', demo('frio'));
  assert.equal((await dispatch(call('historial-tandas', {}))).result.isError, true);
});
