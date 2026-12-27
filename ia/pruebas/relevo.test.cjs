'use strict';
const { test } = require('node:test'),
  a = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { abrirCola } = require('../src/relevo.cjs');
const { piloto, politicas } = require('../src/relevo-gm5.cjs');
const { servidorRelevo } = require('../src/relevo-mcp.cjs');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const ficha = piloto(
  Array.from({ length: 154 }, (_, i) => ({ clave: 'TEST_' + i, aleman: 'Beispiel ' + i })),
);
const { id } = ficha;
const entrega = {
  propuesta: ficha.entradas.map((x) => ({
    ...x,
    espanol: 'Sin traducción verificada',
    fuente: 'Ensayo ficticio',
    confianza: 'pendiente',
  })),
  pruebas: [{ comando: 'node --test', prueba: 'Validar lista', resultado: 'PENDIENTE' }],
  relevo: 'Revisar manualmente las fuentes',
};
const rol = (alias, rol = 'autor') => ({ alias, rol, sujeto: alias, tareas: [id] });
const permisos = new Map([
  ['uno', rol('muse')],
  ['dos', rol('codex')],
  ['leer', rol('visor', 'lector')],
]);
const revisor = rol('local', 'revisor');
function entorno(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-piloto-')));
  const colas = [];
  t.after(() => {
    for (const c of colas) c.cerrar();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return {
    abrir: () => {
      const c = abrirCola(dir, politicas);
      colas.push(c);
      return c;
    },
    reiniciar: () => colas.pop().cerrar(),
  };
}
async function conectar(c, cred) {
  const s = servidorRelevo(c, () => cred, permisos);
  const cli = new Client({ name: 'nombre-no-fiable', version: '1' });
  const [l, r] = InMemoryTransport.createLinkedPair();
  await s.connect(l);
  await cli.connect(r);
  return {
    cli,
    call: (name, args = { id }) => cli.callTool({ name, arguments: args }),
    close: async () => {
      await cli.close();
      await s.close();
    },
  };
}
test('MCP en memoria, dos conexiones SQLite, único titular y revisión local tras reiniciar', async (t) => {
  const e = entorno(t),
    c = e.abrir();
  c.crear(ficha);
  const x = await conectar(c, { id: 'uno' }),
    y = await conectar(e.abrir(), { id: 'dos' });
  a.equal((await x.cli.listTools()).tools.length, 4);
  a.equal((await x.call('list_tasks', {})).structuredContent.tareas.length, 1);
  a.deepEqual((await x.call('list_tasks')).structuredContent.entradas, ficha.entradas);
  const resultados = await Promise.all([x.call('claim_task'), y.call('claim_task')]);
  a.equal(resultados.filter((r) => r.isError).length, 1);
  const [autor, otro] = resultados[0].isError ? [y, x] : [x, y];
  a.ok((await otro.call('submit_proposal', { id, entrega })).isError);
  a.equal(
    (await autor.call('submit_proposal', { id, entrega })).structuredContent.estado,
    'entregada',
  );
  a.ok((await autor.call('submit_proposal', { id, entrega })).isError);
  await x.close();
  await y.close();
  e.reiniciar();
  e.reiniciar();
  const nuevo = e.abrir();
  a.deepEqual(nuevo.revisar(id, revisor).entrega, entrega);
  a.throws(() => nuevo.revisar(id, rol('muse')));
  nuevo.revisar(id, revisor, { estado: 'rechazada', motivo: 'Faltan fuentes verificadas' });
  a.throws(() => nuevo.revisar(id, revisor, { estado: 'aceptada', motivo: 'Duplicado' }));
  const z = await conectar(nuevo, { id: 'uno' });
  a.equal((await z.call('get_review')).structuredContent.revision.estado, 'rechazada');
  await z.close();
});
test('Permisos sin confiar en el nombre, rutas, revocación y denegación por defecto', async (t) => {
  const c = entorno(t).abrir();
  c.crear(ficha);
  const cred = { id: 'leer', nombre: 'muse' },
    x = await conectar(c, cred);
  a.ok((await x.call('claim_task')).isError);
  a.ok((await x.call('list_tasks', { id: '../datos' })).isError);
  a.ok((await x.call('claim_task', { id, rol: 'autor' })).isError);
  a.ok((await x.call('get_review', { id: 'otra' })).isError);
  cred.revocado = true;
  a.ok((await x.call('list_tasks', {})).isError);
  await x.close();
  const y = await conectar(c, { nombre: 'muse' });
  a.ok((await y.call('list_tasks', {})).isError);
  await y.close();
});
test('Esquema cerrado, rechazo de datos privados y aprobación sin ejecución', (t) => {
  const c = entorno(t).abrir(),
    autor = rol('muse');
  a.throws(() => c.crear(piloto([])));
  c.crear(ficha);
  a.throws(() => c.crear(ficha));
  c.operar('claim_task', { id }, autor);
  a.throws(() => c.operar('submit_proposal', { id, entrega }, { ...autor, sujeto: 'otro' }));
  const enviar = (entrega) => c.operar('submit_proposal', { id, entrega }, autor);
  for (const cambio of [
    { clave: 'OTRA' },
    { aleman: 'Otro' },
    { espanol: 'wert_01' },
    { valor: 'dato' },
    { fuente: '../ruta' },
    { fuente: 'token inventado' },
    { fuente: 'TEST1234567890123' },
  ]) {
    const mal = structuredClone(entrega);
    Object.assign(mal.propuesta[0], cambio);
    a.throws(() => enviar(mal));
  }
  a.throws(() => enviar({ ...entrega, propuesta: [] }));
  a.throws(() => enviar({ ...entrega, relevo: 'C:\\privado' }));
  enviar(entrega);
  c.revisar(id, revisor, { estado: 'aceptada', motivo: 'Solo prueba estructural' });
  a.equal(c.operar('get_review', { id }, autor).estado, 'aceptada');
  a.throws(() => c.operar('claim_task', { id }, autor));
});
