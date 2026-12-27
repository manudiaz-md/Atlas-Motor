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
  a.equal((await x.cli.listTools()).tools.length, 7);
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

test('Lista local exacta, separadores literales y rechazo de rutas', () => {
  const { crearPoliticas } = require('../src/relevo-gm5.cjs');
  const lista = structuredClone(ficha.entradas);
  const par = (clave) => ({ clave, aleman: clave });
  lista[0] = par('TEST_A/B');
  lista[1] = par('TEST_0.2_S');
  const validar = (items) => crearPoliticas(items.map(x => x.clave)).get(ficha.tipo);
  const p = validar(lista);
  p.validarEntradas(lista);
  a.throws(() => politicas.get(ficha.tipo).validarEntradas(lista));
  for (const clave of ['TEST_A/C', 'TEST_0.3_S', 'OTRA', '../A', 'A/../B', 'A..B', 'A\\B']) {
    const mal = [par(clave), ...lista.slice(1)];
    a.throws(() => p.validarEntradas(mal));
    if (clave.includes('..') || clave.includes('\\'))
      a.throws(() => validar(mal).validarEntradas(mal));
  }
});

test('MCP devolución exclusiva, historial persistente y cuota de novedades independiente', async (t) => {
  const e = entorno(t), c = e.abrir();
  c.crear(ficha);
  const x = await conectar(c, { id: 'uno' }), y = await conectar(e.abrir(), { id: 'dos' });
  const nota = { id, relevo: 'Revisar contexto' };
  await x.call('claim_task');
  a.ok((await y.call('get_task')).isError);
  a.ok((await y.call('release_task', nota)).isError);
  a.ok((await x.call('release_task', { id, relevo: '../ruta' })).isError);
  const carrera = await Promise.all([x.call('release_task', nota), x.call('release_task', nota)]);
  a.equal(carrera.filter(r => r.isError).length, 1);
  a.ok((await x.call('get_task')).isError);
  await x.close();
  await y.close();
  e.reiniciar();
  e.reiniciar();
  const z = await conectar(e.abrir(), { id: 'dos' });
  await z.call('claim_task');
  const detalle = (await z.call('get_task')).structuredContent;
  a.equal(detalle.historial.at(-2).relevo, nota.relevo);
  const consultar = (desde) => z.call('task_updates', { id, desde });
  const cambios = (await consultar(0)).structuredContent;
  a.deepEqual(cambios.eventos.map(x => x.estado), ['libre', 'reclamada', 'libre', 'reclamada']);
  a.ok(!JSON.stringify(cambios).includes(nota.relevo));
  for (let i = 1; i < 30; i++)
    a.deepEqual((await consultar(cambios.cursor)).structuredContent.eventos, []);
  a.ok((await consultar(0)).isError);
  a.equal((await z.call('submit_proposal', { id, entrega })).structuredContent.estado, 'entregada');
  a.ok((await z.call('release_task', nota)).isError);
  await z.close();
});

test('Identidades dedicadas, sin heredar taller ni exponer revisión por MCP', async (t) => {
  const { prepararPiloto } = require('../src/relevo-mcp.cjs');
  const c = entorno(t).abrir();
  c.crear(ficha);
  const muse = { id: 'autor-1', canal: 'oauth', recurso: 'atlas-relevos',
    scope: 'relevos', tarea: id, caduca: Date.now() + 60000, revocado: false };
  const local = { ...muse, id: 'local-1', canal: 'local' };
  const config = { autorId: muse.id, revisorId: local.id,
    verificarOAuth: () => muse, verificarLocal: () => local };
  a.throws(() => prepararPiloto(c, { ...config, revisorId: muse.id }));
  const p = prepararPiloto(c, config), s = p.servidorAutor();
  const cli = new Client({ name: 'codex', version: '1' });
  const [l, r] = InMemoryTransport.createLinkedPair();
  await s.connect(l);
  await cli.connect(r);
  t.after(async () => { await cli.close(); await s.close(); });
  const call = (name, args = { id }) => cli.callTool({ name, arguments: args });
  const base = { ...muse };
  for (const cambio of [{ scope: 'titan' }, { recurso: 'titan' }, { id: local.id },
    { canal: 'local' }, { tarea: 'otra' }, { caduca: 1 }, { revocado: true }]) {
    Object.assign(muse, cambio);
    a.ok((await call('claim_task')).isError);
    Object.assign(muse, base);
  }
  a.equal((await call('claim_task')).structuredContent.estado, 'reclamada');
  a.ok((await call('revisar')).isError);
  a.equal((await call('submit_proposal', { id, entrega })).structuredContent.estado, 'entregada');
  local.canal = 'oauth';
  a.throws(() => p.revisarLocal());
  local.canal = 'local';
  a.deepEqual(p.revisarLocal().entrega, entrega);
  local.revocado = true;
  a.throws(() => p.revisarLocal({ estado: 'aceptada', motivo: 'Prueba' }));
  local.revocado = false;
  p.revisarLocal({ estado: 'rechazada', motivo: 'Revisar fuentes' });
  a.equal((await call('get_review')).structuredContent.revision.revisor, 'codex');
  muse.revocado = true;
  a.ok((await call('get_review')).isError);
});
