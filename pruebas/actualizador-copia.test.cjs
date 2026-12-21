'use strict';
const fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { crearCopias } = require('../escritorio/actualizador-copia.cjs');
async function caso(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'Titan update fixture '));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const root = path.join(base, 'app'),
    data = path.join(base, 'estado');
  await fs.mkdir(root);
  await fs.mkdir(path.join(root, 'capturas'));
  await fs.writeFile(path.join(root, 'TITAN.exe'), 'versión ficticia anterior');
  await fs.writeFile(path.join(root, 'capturas', 'registro demo'), 'diagnóstico simulado');
  return { root, data, a: crearCopias({ root, data }) };
}
test('restaura código en dos árboles Windows ficticios, conserva datos posteriores e instalación desplazada', async (t) => {
  const { root, a } = await caso(t);
  const backupId = await a.backup({ version: '1.0.0' });
  await fs.writeFile(path.join(root, 'TITAN.exe'), 'candidata ficticia rota');
  await fs.writeFile(path.join(root, 'capturas', 'registro nuevo'), 'nuevo dato simulado');
  const r = await a.restore({ backupId, version: '1.0.0' });
  assert.equal(
    await fs.readFile(path.join(root, 'TITAN.exe'), 'utf8'),
    'versión ficticia anterior',
  );
  assert.equal(
    await fs.readFile(path.join(root, 'capturas', 'registro nuevo'), 'utf8'),
    'nuevo dato simulado',
  );
  assert.equal(
    await fs.readFile(path.join(r.conservado, 'TITAN.exe'), 'utf8'),
    'candidata ficticia rota',
  );
});
test('una copia alterada no reemplaza el árbol activo', async (t) => {
  const { root, data, a } = await caso(t);
  const backupId = await a.backup({ version: '1.0.0' });
  await fs.writeFile(path.join(data, 'Respaldos', backupId, 'app', 'TITAN.exe'), 'modificada');
  await assert.rejects(a.restore({ backupId, version: '1.0.0' }), /no coincide/);
  assert.equal(
    await fs.readFile(path.join(root, 'TITAN.exe'), 'utf8'),
    'versión ficticia anterior',
  );
});
test('si se interrumpe el intercambio antes de colocar la candidata, repone el árbol desplazado', async (t) => {
  const { root, data, a } = await caso(t),
    proceso = 'ab'.repeat(16);
  const dir = path.join(data, 'Transacciones', proceso);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(data, 'Intercambio pendiente.json'), JSON.stringify({ proceso }));
  await fs.rename(root, path.join(dir, 'Conservar'));
  assert.equal(await a.recuperarIntercambio(), true);
  assert.equal(
    await fs.readFile(path.join(root, 'TITAN.exe'), 'utf8'),
    'versión ficticia anterior',
  );
  assert.equal(await a.recuperarIntercambio(), false);
});

test('rollback conserva copias, informes y datos ficticios externos si el respaldo falla y si se restaura', async (t) => {
  const { root, data, a } = await caso(t);
  const external = path.join(path.dirname(root), 'datos del coche ficticios.json');
  const copias = path.join(root, 'copias'),
    informes = path.join(root, 'informes');
  const files = [path.join(copias, 'motor.json'), path.join(informes, 'revision.html'), external];
  await fs.mkdir(copias);
  await fs.mkdir(informes);
  const bytes = [
    Buffer.from('copia anterior'),
    Buffer.from('informe anterior'),
    Buffer.from('datos ficticios externos'),
  ];
  for (const [i, file] of files.entries()) await fs.writeFile(file, bytes[i]);
  const backupId = await a.backup({ version: '1.0.0' });
  const respaldo = path.join(data, 'Respaldos', backupId, 'app', 'TITAN.exe');
  await fs.writeFile(path.join(root, 'TITAN.exe'), 'candidata ficticia rota');
  bytes[0] = Buffer.from('copia posterior');
  bytes[1] = Buffer.from('informe posterior');
  for (const i of [0, 1]) await fs.writeFile(files[i], bytes[i]);
  const anterior = await fs.readFile(respaldo);
  await fs.writeFile(respaldo, 'alteración');
  await assert.rejects(a.restore({ backupId, version: '1.0.0' }), /no coincide/);
  assert.deepEqual(await Promise.all(files.map((file) => fs.readFile(file))), bytes);
  assert.equal(await fs.readFile(path.join(root, 'TITAN.exe'), 'utf8'), 'candidata ficticia rota');
  await fs.writeFile(respaldo, anterior);
  const r = await a.restore({ backupId, version: '1.0.0' });
  assert.deepEqual(await Promise.all(files.map((file) => fs.readFile(file))), bytes);
  assert.deepEqual(await fs.readFile(path.join(root, 'TITAN.exe')), anterior);
  assert.equal(
    await fs.readFile(path.join(r.conservado, 'TITAN.exe'), 'utf8'),
    'candidata ficticia rota',
  );
});
