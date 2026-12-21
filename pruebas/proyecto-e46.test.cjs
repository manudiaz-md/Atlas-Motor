'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { plan, borrador, cotejar, recuperar } = require('../paginas/proyecto-e46.js');
const { demo } = require('../paginas/codificacion-plan.js');
const mapas = require('../paginas/mapas.js');
const dyno = require('../paginas/virtual-dyno.js');
const { abrirBanco } = require('../agente/tandas.cjs');
const auto = demo().orden,
  manual = auto.replace('automática', 'manual').replace('automatik', 'schaltgetriebe');
test('manual exige mismo E46, distingue propuesta de orden física y detecta contradicciones', () => {
  const r = plan(auto, manual);
  assert.equal(r.grabable, false);
  assert.equal(r.cambios.length, 1);
  assert.equal(r.pendientes.length, 0);
  assert.throws(() => plan(auto, manual.replace('E46', 'E39')));
  assert.throws(() => plan(auto, auto));
  assert.ok(plan(auto, auto.replace('automática', 'manual')).pendientes.length > 0);
});
test('borrador separa tablas y mediciones, conserva el original y permite volver a cargar la sesión', () => {
  const base = require('../paginas/mapas-demo.js')(),
    raw = JSON.stringify(base);
  const e = { m: 0, i: 0, j: 0, valor: 1.75 };
  const r = borrador(raw, [e, { ...e, valor: 2.99 }]);
  assert.equal(r.cambios.length, 1);
  assert.equal(r.copia.muestras.length, 0);
  assert.equal(r.copia.estado, 'no_comprobado');
  assert.equal(r.copia.mapas[0].valores[0][0], 2.99);
  assert.throws(() => borrador(raw, [{ ...e, j: 99 }]));
  assert.throws(() => borrador(raw, [{ ...e, valor: Infinity }]));
  const sesion = mapas.guardarSesion(raw, JSON.stringify(r.copia));
  assert.equal(mapas.leerSesion(sesion)[0], raw);
});
test('recuperación byte a byte solo con huella válida, sin intercambio de perfiles', async () => {
  const b = Buffer.alloc(524288);
  b.write('430069', 0x70042);
  const original = new Blob([b]);
  b[0]++;
  b[524287]++;
  const alt = new Blob([b]);
  const r = await cotejar(original, original, alt);
  assert.equal(r.candidata.bytesCalibracion, 1);
  assert.equal(r.candidata.bytesFuera, 1);
  assert.equal(r.grabable, false);
  await assert.rejects(cotejar(original, alt));
  await assert.rejects(recuperar(alt, r.original));
  assert.deepEqual(await recuperar(original, r.original), await original.arrayBuffer());
  b.write('430056', 0x70042);
  await assert.rejects(cotejar(original, original, new Blob([b])));
  b.write('0110C6.DAT', 0x48042);
  b.write('0110C6123456', 0x48008);
  await assert.rejects(cotejar(new Blob([b]), original));
});
const csv = dyno.ejemplo(),
  lineas = csv.split('\n');
const control = [
  lineas[0],
  ...lineas.slice(1, 18).map((l) => {
    const f = l.split(';');
    f[7] = 'RESERVA';
    f[10] = String(Number(f[10]) + 0.75);
    return f.join(';');
  }),
].join('\n');
test('el control externo mide el residuo real y rechaza duplicados, cambios de marcha y perfiles ajenos', () => {
  const r = dyno.validar(csv, control);
  assert.ok(Math.abs(r.sesgoNm - 0.2) < 1e-6);
  assert.equal(r.fueraBanda, 0);
  assert.throws(() => dyno.validar(csv, lineas.slice(0, 18).join('\n')));
  assert.throws(() =>
    dyno.validar(csv, lineas.slice(0, 18).join('\n').replaceAll('D0R1', 'COPIA')),
  );
  assert.throws(() => dyno.validar(csv, control.replaceAll(';3;98', ';4;98')));
  assert.throws(() => dyno.validar(csv, control.replaceAll(';26;89', ';48;89')));
});
test('el perfil MCP de rodillos limita el acceso a la carpeta y omite identificadores y datos crudos', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-dyno-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'D0001.csv'), csv);
  fs.writeFileSync(path.join(root, 'D0002.csv'), control);
  const call = abrirBanco(root);
  const run = (serie) =>
    call('tools/call', { name: 'evaluar-rodillos', arguments: { serie, control: 'D0002' } });
  const r = await run('D0001');
  assert.equal(r.simulaciones, 1000);
  assert.equal(r.grabable, false);
  assert.doesNotMatch(JSON.stringify(r), /RESERVA|FICTICIA|MS43|E46/);
  await assert.rejects(run('../D0001'));
});
