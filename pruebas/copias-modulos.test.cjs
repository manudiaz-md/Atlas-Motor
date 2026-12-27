'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { crearCopiasNcs, cobertura, rutaTrazaNcs } = require('../escritorio/copias-ncs.cjs');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');
const { makeWorkshop } = require('../escritorio/taller-rev6.cjs');
const { modules } = require('../escritorio/catalogo-rev6.cjs');
const start = require('../app/iniciar.cjs');

// Orden inventada: ningún dato procede de un coche.
const ZCS = { gm: '1234 5678A', sa: '0000 1111 2222 3333 B', vn: '0000 0011 11C' };
const cuadro = 'OPCION_FICTICIA_A\r\n\testado_a\r\nOPCION_FICTICIA_B\r\n\testado_b\r\n';
const luces = 'OPCION_FICTICIA_C\r\n\testado_c\r\n';

function taller(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-copias-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const rutaTraza = path.join(root, 'FSW_PSW.TRC');
  let fecha = Date.parse('2026-12-23T10:00:00Z');
  const store = makeStore({ root });
  const ncs = crearCopiasNcs({ store, rutaTraza, nombres: { cuadro: 'Cuadro' } });
  const leerEnNcs = (texto) => {
    fs.writeFileSync(rutaTraza, texto);
    fecha += 60000;
    fs.utimesSync(rutaTraza, new Date(fecha), new Date(fecha));
  };
  return { root, rutaTraza, store, ncs, leerEnNcs };
}
function guardar({ ncs, leerEnNcs }, modulo, texto) {
  ncs.esperar(modulo);
  leerEnNcs(texto);
  assert.equal(ncs.revisar().estado, 'escribiendo');
  return ncs.revisar();
}

test('la ruta de la traza sale de la instalación de NCS configurada', () => {
  assert.equal(rutaTrazaNcs, 'C:\\NCSEXPER\\WORK\\FSW_PSW.TRC');
});

test('cada lectura de NCS se guarda byte a byte y la siguiente no pisa la anterior', (t) => {
  const e = taller(t);
  const a = guardar(e, 'cuadro', cuadro),
    b = guardar(e, 'luces', luces);
  assert.equal(a.copia.opciones, 2);
  assert.equal(fs.readFileSync(path.join(e.root, a.copia.archivo), 'latin1'), cuadro);
  assert.equal(fs.readFileSync(path.join(e.root, b.copia.archivo), 'latin1'), luces);
  assert.deepEqual(e.ncs.revisar(), { estado: 'inactiva' });
  assert.equal(fs.readFileSync(e.rutaTraza, 'latin1'), luces);
});

test('una traza anterior a la espera o a medio escribir no se guarda', (t) => {
  const e = taller(t);
  e.leerEnNcs(cuadro);
  e.ncs.esperar('cuadro');
  assert.equal(e.ncs.revisar().estado, 'esperando');
  assert.equal(e.ncs.revisar().estado, 'esperando');
  e.leerEnNcs('OPCION_FICTICIA_A\r\n');
  assert.equal(e.ncs.revisar().estado, 'escribiendo');
  e.leerEnNcs(cuadro);
  assert.equal(e.ncs.revisar().estado, 'escribiendo');
  assert.equal(e.ncs.revisar().estado, 'guardada');
});

test('rechaza trazas vacías, binarias, repetidas en otro módulo y módulos sin traza', (t) => {
  const e = taller(t);
  assert.throws(() => e.ncs.esperar('ews'), /no tiene copia de codificación/);
  assert.throws(() => e.ncs.esperar('../motor'), /no tiene copia/);
  assert.throws(() => guardar(e, 'cuadro', ''), /vacía/);
  assert.throws(() => guardar(e, 'cuadro', 'A\r\n\t\x00\x01'), /no es una traza/);
  guardar(e, 'cuadro', cuadro);
  assert.throws(() => guardar(e, 'dsc', cuadro), /idéntica a la de Cuadro/);
  assert.equal(e.ncs.traza('dsc'), null);
});

test('el ZCS conserva todos sus caracteres y se compara entre EWS y cuadro', (t) => {
  const e = taller(t);
  assert.throws(() => e.ncs.guardarZcs({ origen: 'motor', ...ZCS }), /EWS o del cuadro/);
  assert.throws(() => e.ncs.guardarZcs({ origen: 'ews', ...ZCS, gm: '12345678' }), /Revisa GM/);
  const { copia, coinciden } = e.ncs.guardarZcs({ origen: 'ews', ...ZCS });
  assert.equal(coinciden, null);
  const { zcs } = JSON.parse(fs.readFileSync(path.join(e.root, copia.archivo), 'utf8'));
  assert.deepEqual(zcs, {
    gm: { codigo: '12345678', control: 'A' },
    sa: { codigo: '0000111122223333', control: 'B' },
    vn: { codigo: '0000001111', control: 'C' },
  });
  assert.equal(e.ncs.guardarZcs({ origen: 'cuadro', ...ZCS }).coinciden, true);
  assert.equal(e.ncs.guardarZcs({ origen: 'cuadro', ...ZCS, vn: '0000001112C' }).coinciden, false);
});

const respuesta = (job, campos) => ({
  unit: 'MS430DS0',
  reportedVariant: 'MS430DS0',
  variantSource: 'sgbd-fijo',
  job,
  statuses: [{ set: 2, valor: 'OKAY' }],
  rows: [
    { set: 0, campos: { VARIANTE: 'MS430DS0' } },
    { set: 2, campos: { JOB_STATUS: 'OKAY', ...campos } },
  ],
  complete: true,
  exit: 0,
  error: 0,
});
const lectura = {
  modo: 'fisico',
  destino: 'coche',
  modulo: 'motor',
  accion: 'leer-averias',
  tension: 12.4,
  confirmado: true,
};

test('leer averías sin identificar guarda una sola copia de diagnóstico, que no sustituye al permiso', async (t) => {
  const { root, store } = taller(t);
  const w = makeWorkshop({
    catalog: modules,
    store,
    runCatalog: (_m, a) =>
      a === 'identificar'
        ? respuesta('IDENT', { ID_BMW_NR: '7500255', ID_HW_NR: '19' })
        : respuesta('FS_LESEN', { F_ANZ_NR: '0' }),
  });
  const primera = await w.action(lectura),
    segunda = await w.action(lectura);
  assert.ok(fs.statSync(path.join(root, primera.copia.archivo)).isFile());
  assert.equal(segunda.copia.archivo, primera.copia.archivo);
  const { motor, cuadro: sinLeer } = w.estadoCopias({ modo: 'fisico', destino: 'coche' });
  assert.deepEqual(
    [motor.leido, motor.copia.archivo, motor.codificacion],
    [true, primera.copia.archivo, false],
  );
  assert.deepEqual(sinLeer, {
    modo: 'fisico',
    destino: 'coche',
    origen: 'ARCHIVO',
    danada: null,
    leido: false,
    copia: null,
    codificacion: false,
  });
  await assert.rejects(
    w.action({ ...lectura, accion: 'borrar-averias', confirmado: false }),
    /onfirma/,
  );
  fs.appendFileSync(path.join(root, primera.copia.archivo), ' ');
  assert.equal(w.estadoCopias({ modo: 'fisico', destino: 'coche' }).motor.copia, null);
});

test('la cobertura distingue archivos reunidos, solo diagnóstico y sin copia', (t) => {
  const e = taller(t);
  const catalogo = Object.values(modules);
  const vacio = { leido: false, copia: null, codificacion: false };
  const estado = Object.fromEntries(catalogo.map((m) => [m.id, vacio]));
  estado.motor = { leido: true, copia: { archivo: 'a', sha256: 'b' }, codificacion: false };
  const ver = () => {
    const c = cobertura({ catalogo, taller: estado, ncs: e.ncs });
    return { ...c, tipo: Object.fromEntries(c.modulos.map((m) => [m.id, m.tipo])) };
  };
  assert.equal(ver().tipo.motor, 'solo diagnóstico');
  assert.equal(ver().tipo.dsc, 'sin copia');
  guardar(e, 'cuadro', cuadro);
  assert.equal(ver().modulos.find((m) => m.id === 'cuadro').falta, 'Falta ZCS.');
  e.ncs.guardarZcs({ origen: 'cuadro', ...ZCS });
  e.ncs.guardarZcs({ origen: 'ews', ...ZCS });
  assert.deepEqual([ver().tipo.cuadro, ver().tipo.ews], ['traza NCS', 'orden ZCS']);
  assert.equal(ver().completa, false);
  for (const id of ['motor', 'dsc', 'clima', 'luces', 'confort', 'airbag'])
    guardar(e, id, 'OPCION_' + id.toUpperCase() + '\r\n\testado\r\n');
  assert.deepEqual(
    [ver().completa, ver().componentesReunidos, ver().zcsCoinciden],
    [false, true, true],
  );
});

test('el panel gestiona las copias por rutas locales y la simulación no cuenta como coche', async (t) => {
  const e = taller(t);
  const server = start({
    root: e.root,
    rutaTrazaNcs: e.rutaTraza,
    ventanaNativa: true,
    readState: async () => [{ pa: null, k: null }, false],
  });
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const key = (await (await fetch(origin)).text()).match(/id="rev6-session">"([^"]+)"/)[1];
  const post = async (ruta, datos, sesion = key) => {
    const r = await fetch(origin + ruta, {
      method: 'POST',
      headers: { origin, 'X-Session': sesion, 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    });
    return { status: r.status, ...(await r.json()) };
  };
  assert.equal((await post('/copias/ncs/esperar', { modulo: 'cuadro' }, '')).status, 403);
  assert.equal((await post('/copias/ncs/esperar', { modulo: 'cuadro' })).estado, 'esperando');
  e.leerEnNcs(cuadro);
  await post('/copias/ncs/revisar', {});
  assert.equal((await post('/copias/ncs/revisar', {})).estado, 'guardada');
  const zcs = await post('/copias/zcs', { origen: 'cuadro', ...ZCS, sa: 'corto' });
  assert.deepEqual([zcs.status, /Revisa SA/.test(zcs.error)], [422, true]);
  const fila = async (modo) =>
    (await post('/copias/estado', { modo, destino: 'coche' })).modulos.find(
      (m) => m.id === 'cuadro',
    );
  assert.ok((await fila('fisico')).codificacion);
  assert.equal((await fila('demo')).codificacion, null);
  assert.equal((await post('/copias/estado', { modo: 'otro', destino: 'coche' })).status, 422);
});
