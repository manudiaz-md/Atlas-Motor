'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { crearBiblioteca } = require('../ia/src/biblioteca.cjs');
const { crearHerramientas } = require('../ia/src/herramientas.cjs');
const { sha256 } = require('../ia/src/base.cjs');
function entorno(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'b03-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const biblioteca = crearBiblioteca({ env: { TITAN_DATOS: root } });
  const escribir = (f, b) => {
    const p = path.join(root, f);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, b);
    return { archivo: f, sha256: sha256(b) };
  };
  const motor = { aprendizaje: {}, codificacion: { modulos: () => [] } };
  const tools = crearHerramientas({ motor, biblioteca });
  const run = (name, a) => tools.find((x) => x.name === name).run(a, { preparar: true });
  return { biblioteca, escribir, motor, run };
}
test('B0.3 diagnóstico simulado, fallo parcial, permiso y archivo dañado', async (t) => {
  const { run, motor, escribir } = entorno(t);
  const datos = { rpm: 850 };
  const copia = escribir(
    'copias/Simulación/motor.json',
    JSON.stringify({
      formato: 'titan-copia/1',
      modo: 'demo',
      datos,
      huellaDatos: sha256(JSON.stringify(datos)),
    }),
  );
  motor.accion = async () => ({ origen: 'SIMULADO', copia });
  const r = await run('backup_module', { modulo: 'motor' });
  assert.equal(r.verificacion.simulada, true);
  assert.equal(r.restaurable, false);
  assert.equal(run('prepare_restore', { copia: copia.archivo }).restaurada, false);
  escribir(copia.archivo, '{');
  assert.equal(run('verify_backup', { copia: copia.archivo }).integra, false);
  await assert.rejects(run('backup_module', {}));
  motor.accion = async () => ({});
  await assert.rejects(run('backup_module', {}));
  motor.accion = async () => {
    throw Error('EACCES');
  };
  await assert.rejects(run('backup_module', {}), /EACCES/);
});
test('B0.3 retorno de archivos MS42 y MS43, variante y huella', async (t) => {
  const { escribir, biblioteca, run } = entorno(t);
  const rutas = [];
  for (const [familia, version, n, offset] of [
    ['MS42', '010203', 32768, 0],
    ['MS43', '430056', 65536, 0],
    ['MS43', '430056', 524288, 0x70000],
  ]) {
    const b = Buffer.alloc(n);
    b.write(version + '.DAT', offset + 66);
    const sesion = familia + n,
      dir = 'Sesiones/' + sesion + '/';
    const { archivo, sha256 } = escribir(dir + 'mapa actual.bin', b);
    rutas.push(archivo);
    assert.equal(biblioteca.verificarCopia(archivo).integra, false);
    escribir(
      dir + 'sesion.json',
      JSON.stringify({ sesion, formato: 'titan-sesion-mapa/1', familia, version, sha256 }),
    );
    const v = run('verify_backup', { copia: archivo });
    assert.equal(v.integra, true);
    assert.equal(v.variante, familia);
    assert.equal(v.restaurable, false);
    assert.match(v.clase, n === 524288 ? /firmware/ : /parcial/);
    assert.deepEqual(biblioteca.leerCopia(archivo), b);
  }
  assert.equal(run('list_backups', {}).copias.length, 3);
  await assert.rejects(run('compare_backups', { a: rutas[0], b: rutas[1] }), /incompatible/);
  assert.throws(() => biblioteca.leerCopia('Sesiones/MS42/otro.bin'));
});
test('B0.3 traza sin diferencias no restaura y bloques distintos no se igualan', async (t) => {
  const { run, biblioteca, escribir } = entorno(t);
  const { id } = biblioteca.guardar(Buffer.from('TAGFAHRLICHT\n\taktiv\n'), 'a.trc', {
    procedencia: 'importado',
  });
  const plan = run('prepare_restore', { original: id, actual: id, modulo: 'cuadro' });
  assert.equal(plan.restaurada, false);
  assert.equal(plan.cambios.length, 0);
  const [a, b] = ['01', '02'].map((datos) => {
    const cuerpo = {
      formato: 'titan-codificacion/1',
      modulo: 'cuadro',
      ficha: 'A',
      bloques: [{ datos }],
    };
    return escribir(
      'copias/' + datos + '.json',
      JSON.stringify({ ...cuerpo, huella: sha256(JSON.stringify(cuerpo)) }),
    ).archivo;
  });
  assert.equal((await run('compare_backups', { a, b })).iguales, false);
});

test('B0.3 cuadro íntegro de consulta. Distingue identidad y memoria sin revelar valores', async (t) => {
  const { run, escribir } = entorno(t);
  const [a, b] = ['A', 'B'].map((x) => {
    const v = {
      formato: 'titan-codificacion/1',
      modulo: 'cuadro',
      bloques: [],
      bruto: { palabra: x },
      identidad: { id: x },
    };
    return escribir(
      'copias/' + x + '.json',
      JSON.stringify({ ...v, huella: sha256(JSON.stringify(v)) }),
    ).archivo;
  });
  assert.equal(run('verify_backup', { copia: a }).integra, true);
  assert.deepEqual((await run('compare_backups', { a, b })).cambios, [
    { campo: 'identidad' },
    { campo: 'bruto' },
  ]);
});
test('B0.3 panel muestra ruta, estado y origen de una copia dañada', async () => {
  const elementos = {};
  const node = (tag, textContent) => ({
    tag,
    textContent,
    options: [],
    dataset: {},
    append(...x) {
      this.children = x;
    },
    replaceChildren(...x) {
      this.children = x;
    },
    addEventListener() {},
    querySelector() {
      return {};
    },
  });
  const byId = (id) => (elementos[id] ??= node(id));
  const fuente = fs.readFileSync(path.join(__dirname, '../app/copias-ui.js'), 'utf8');
  const crear = require('node:vm').runInNewContext(fuente + '\ncrearControlCopias', {
    window: { addEventListener() {} },
  });
  const estado = require('../escritorio/copias-ncs.cjs').cobertura({
    catalogo: [{ id: 'motor', nombre: 'Motor' }],
    taller: { motor: { origen: 'ARCHIVO', danada: { archivo: 'copias/error.json' } } },
  });
  crear({ node, byId, modo: () => 'fisico', destino: () => 'coche', post: async () => estado });
  await new Promise((resolve) => setImmediate(resolve));
  const tabla = JSON.stringify(byId('copias-modulos'));
  for (const s of ['ARCHIVO', 'Copia dañada', 'copias/error.json', 'integridad sin acreditar'])
    assert.ok(tabla.includes(s), s);
});
