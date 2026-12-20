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
