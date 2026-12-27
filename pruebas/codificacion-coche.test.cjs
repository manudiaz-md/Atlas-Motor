'use strict';
/* Codificación directa con módulos fingidos: ningún trabajo llega a un cable. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { makeStore } = require('../escritorio/almacen-rev6.cjs');
const { crearCodificacionCoche, bufer, extraer } = require('../escritorio/codificacion-coche.cjs');
const { colocar } = require('../escritorio/daten-ncs.cjs');
const { runCodificacion } = require('../escritorio/ediabas-rev6.cjs');

// ---- Fichas DATEN mínimas, con el mismo formato que las de BMW.
const u16 = (n) => [n & 255, n >> 8],
  u32 = (n) => [...u16(n & 0xffff), ...u16(n >>> 16)],
  txt = (t) => [...Buffer.from(t, 'latin1'), 0];
function marco(tipo, carga = []) {
  const b = [carga.length, ...u16(tipo), ...carga];
  return [...b, b.reduce((a, x) => a ^ x, 0)];
}
function archivo(tablas, filas) {
  const ids = Object.keys(tablas);
  return Buffer.from([
    ...marco(0x100),
    ...marco(0x200),
    ...ids.flatMap((n, i) => [
      ...marco(0x300, [...u16(i), ...txt(n)]),
      ...marco(0x400, txt(tablas[n][0])),
      ...marco(0x500, txt(tablas[n][1])),
    ]),
    ...marco(0xff00),
    ...filas.flatMap(([n, carga]) => marco(ids.indexOf(n), carga)),
  ]);
}
const LUGAR = 'BLOCKNR,WORTADR,BYTEADR';
const TABLAS = {
  SPEICHERORG: ['SS', 'STRUKTUR,TYP'],
  CODIERDATENBLOCK: ['{L}LWS', LUGAR + ',BEZEICHNUNG'],
  RESERVIERTDATENBLOCK: ['{L}LWS', LUGAR + ',BEZEICHNUNG'],
  PARZUWEISUNG_PSW1: ['W(B)', 'PSW,DATUM'],
  PARZUWEISUNG_FSW: ['{L}LWW{B}(B){B}{B}', LUGAR + ',FSW,INDEX,MASKE,EINHEIT,INDIVID'],
};
const PALABRAS = ['LUZ_DIA', 'EINKLEMMSCHUTZ', 'TIEMPO', 'SOLAPADA', 'RESERVADA'],
  VALORES = ['nicht_aktiv', 'aktiv', '3_sec', '5_sec'];
const lugar = (bloque, dir, n) => [1, ...u32(bloque), ...u32(dir), ...u16(n)];
const fsw = (bloque, dir, clave, mascara, opciones) => [
  [
    'PARZUWEISUNG_FSW',
    [...lugar(bloque, dir, 1), ...u16(PALABRAS.indexOf(clave)), 0, ...u16(1), mascara, 1, 0x68, 0],
  ],
  ...opciones.map(([v, dato]) => [
    'PARZUWEISUNG_PSW1',
    [...u16(VALORES.indexOf(v)), ...u16(1), dato],
  ]),
];
const SI_NO = [
  ['nicht_aktiv', 0],
  ['aktiv', 1],
];
function datos(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'titan-daten-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dic = (lista) =>
    archivo(
      { SWT_EINTRAG: ['WS', 'KEYID,KEYWORD'] },
      lista.map((p, i) => ['SWT_EINTRAG', [...u16(i), ...txt(p)]]),
    );
  fs.writeFileSync(path.join(dir, 'SWTFSW01.DAT'), dic(PALABRAS));
  fs.writeFileSync(path.join(dir, 'SWTPSW01.DAT'), dic(VALORES));
  const ficha = archivo(TABLAS, [
    ['SPEICHERORG', [...txt('BYTE'), ...txt('BLOCK')]],
    ['CODIERDATENBLOCK', [...lugar(0, 0, 4), ...txt('A')]],
    ...fsw(0, 0, 'LUZ_DIA', 0x10, SI_NO),
    ...fsw(0, 1, 'EINKLEMMSCHUTZ', 0x01, SI_NO),
    ...fsw(0, 2, 'SOLAPADA', 0x03, [
      ['3_sec', 1],
      ['5_sec', 2],
    ]),
    ['CODIERDATENBLOCK', [...lugar(1, 0, 4), ...txt('B')]],
    ...fsw(1, 3, 'TIEMPO', 0x0c, [
      ['3_sec', 1],
      ['5_sec', 2],
    ]),
    ['RESERVIERTDATENBLOCK', [...lugar(2, 0, 4), ...txt('R')]],
    ...fsw(2, 0, 'RESERVADA', 0x01, SI_NO),
  ]);
  for (const n of ['LSZ.C34', 'LSZ.C28']) fs.writeFileSync(path.join(dir, n), ficha);
  return dir;
}
/* Un módulo que guarda sus bloques y contesta como los ficheros C_* de BMW. */
function modulo(indice = '34') {
  const m = {
    campos: {
      ID_BMW_NR: '6901234',
      ID_HW_NR: '01',
      ID_DIAG_INDEX: '02',
      ID_SW_NR: '03',
      ID_COD_INDEX: indice,
    },
    memoria: [Buffer.from([0xa0, 0x01, 0xf1, 0x55]), Buffer.from([1, 2, 3, 0xf7])],
    grabados: [],
    pedidos: [],
    falla: false,
  };
  m.run = async (sgbd, trabajos, { grabar } = {}) => {
    m.pedidos.push([sgbd, ...trabajos.map((x) => x.job)]);
    const hechos = [];
    for (const { job, datos: d } of trabajos) {
      if (job === 'IDENT') {
        hechos.push({ job, estado: 'OKAY', error: 0, campos: { ...m.campos } });
        continue;
      }
      const bloque = d.readUInt16LE(17) >> 8;
      if (job === 'C_C_AUFTRAG') {
        assert.equal(grabar, true);
        if (m.falla) {
          hechos.push({ job, estado: 'ERROR_VERIFY', error: 0, campos: {} });
          break;
        }
        m.memoria[bloque] = Buffer.from(d.subarray(21, -1));
        m.grabados.push(bloque);
        hechos.push({ job, estado: 'OKAY', error: 0, campos: {} });
        continue;
      }
      const r = Buffer.from(d);
      m.memoria[bloque].copy(r, 21);
      hechos.push({ job, estado: 'OKAY', error: 0, campos: {}, datos: r });
    }
    return { exit: 0, unit: sgbd, trabajos: hechos };
  };
  return m;
}
function montar(t, m) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'titan-cod-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = makeStore({ root });
  return { root, store, c: crearCodificacionCoche({ store, datos: datos(t), run: m.run }) };
}
const opcion = (l, clave) => l.funciones.find((f) => f.clave === clave);

test('El bloque binario lleva la cabecera que pide BMW', () => {
  const b = bufer({ bloques: true, bloque: 5, direccion: 0, datos: Buffer.from([1, 2]) });
  assert.equal(
    b.toString('hex'),
    '01010001' + '00'.repeat(9) + '02000200' + '0005' + '0000' + '010203',
  );
  const p = bufer({ palabras: true, direccion: 0x1a, datos: Buffer.alloc(8) });
  assert.deepEqual([...p.subarray(0, 4), p[13], p[15], p[17]], [1, 2, 1, 0, 8, 4, 0x1a]);
  assert.deepEqual([...extraer(b, b)], [1, 2]);
  const otro = Buffer.from(b);
  otro[18] = 6;
  assert.throws(() => extraer(otro, b), /no corresponde/);
});

test('El valor de la ficha se lleva a los bits de su máscara', () => {
  assert.equal(colocar(Buffer.from([1]), Buffer.from([0x10]), 'BYTE')[0], 0x10);
  assert.equal(colocar(Buffer.from([4]), Buffer.from([0x03]), 'BYTE'), null);
  assert.deepEqual(
    [...colocar(Buffer.from([0, 3]), Buffer.from([0x07, 0]), 'WORDMSB')],
    [0x03, 0x00],
  );
});

test('Lee el módulo, explica sus opciones y guarda la copia una sola vez', async (t) => {
  const m = modulo(),
    { c, store, root } = montar(t, m);
  const l = await c.leer({ modulo: 'luces' });
  assert.equal(l.ficha, 'LSZ.C34');
  const huella = require('node:crypto')
    .createHash('sha256')
    .update(fs.readFileSync(path.join(root, l.copia)))
    .digest('hex');
  const antes = m.pedidos.length;
  const local = c.consultarCopia({ sha256: huella });
  assert.equal(m.pedidos.length, antes);
  assert.equal(local.variante, l.ficha);
  assert.deepEqual(
    local.opciones.map((x) => [x.nombre, x.valor]),
    l.funciones.map((x) => [x.clave, x.valor]),
  );
  assert.equal(opcion(l, 'LUZ_DIA').valor, 'nicht_aktiv');
  assert.equal(opcion(l, 'TIEMPO').valor, '3_sec');
  assert.equal(opcion(l, 'EINKLEMMSCHUTZ').editable, false);
  assert.equal(opcion(l, 'RESERVADA'), undefined);
  assert.deepEqual(m.pedidos[1], ['C_LSZA', 'IDENT', 'C_C_LESEN', 'C_C_LESEN']);
  await c.leer({ modulo: 'luces' });
  assert.equal(store.codificacionesGuardadas('luces').length, 1);
  assert.deepEqual(m.grabados, []);
});

test('B0.3 rechaza la recuperación si faltan índices en ambas lecturas', async (t) => {
  const m = modulo();
  delete m.campos.ID_SW_NR;
  const { c } = montar(t, m);
  const l = await c.leer({ modulo: 'luces' });
  await c.leer({ modulo: 'luces' });
  assert.throws(() => c.prepararCopia({ modulo: 'luces', copia: l.copia }), /otro módulo/);
  assert.deepEqual(m.grabados, []);
});

test('Graba solo los bits elegidos, lo comprueba y sabe volver atrás', async (t) => {
  const m = modulo(),
    { c } = montar(t, m);
  const original = m.memoria.map((b) => b.toString('hex'));
  const l = await c.leer({ modulo: 'luces' });
  const plan = c.preparar({
    modulo: 'luces',
    lectura: l.lectura,
    cambios: [{ clave: 'LUZ_DIA', valor: 'aktiv' }],
  });
  assert.deepEqual(m.grabados, []);
  await assert.rejects(c.grabar({ plan: plan.plan }), /permiso/);
  const r = await c.grabar({ plan: plan.plan, confirmado: true });
  assert.equal(r.grabado, true);
  assert.equal(r.cambios[0].hecho, true);
  assert.deepEqual(m.grabados, [0]);
  assert.equal(m.memoria[0].toString('hex'), 'b001f155');
  assert.equal(m.memoria[1].toString('hex'), original[1]);
  await assert.rejects(c.grabar({ plan: plan.plan, confirmado: true }), /Prepara otra vez/);

  const vuelta = c.prepararCopia({ modulo: 'luces', copia: l.copia });
  assert.equal(vuelta.cambios[0].clave, 'LUZ_DIA');
  await c.grabar({ plan: vuelta.plan, confirmado: true });
  assert.deepEqual(
    m.memoria.map((b) => b.toString('hex')),
    original,
  );
});

test('No graba si el módulo ha cambiado, y dice la verdad si falla', async (t) => {
  const m = modulo(),
    { c } = montar(t, m);
  const pedir = async () => {
    const l = await c.leer({ modulo: 'luces' });
    return c.preparar({
      modulo: 'luces',
      lectura: l.lectura,
      cambios: [{ clave: 'TIEMPO', valor: '5_sec' }],
    }).plan;
  };
  let plan = await pedir();
  m.memoria[1][0] ^= 0xff;
  await assert.rejects(c.grabar({ plan, confirmado: true }), /No se ha grabado nada/);
  plan = await pedir();
  m.campos = { ...m.campos, ID_BMW_NR: '6909999' };
  await assert.rejects(c.grabar({ plan, confirmado: true }), /No se ha grabado nada/);
  assert.deepEqual(m.grabados, []);
  plan = await pedir();
  m.falla = true;
  const r = await c.grabar({ plan, confirmado: true });
  assert.equal(r.grabado, false);
  assert.equal(r.cambios[0].hecho, false);
  assert.match(r.fallo, /ERROR_VERIFY/);
});

test('Protegidas, lecturas viejas, otro módulo y módulos de consulta se rechazan', async (t) => {
  const m = modulo(),
    { c } = montar(t, m);
  const l = await c.leer({ modulo: 'luces' });
  const con = (cambios, lectura = l.lectura) => c.preparar({ modulo: 'luces', lectura, cambios });
  assert.throws(() => con([{ clave: 'EINKLEMMSCHUTZ', valor: 'nicht_aktiv' }]), /no disponible/);
  assert.throws(() => con([{ clave: 'LUZ_DIA', valor: 'inventado' }]), /no disponible/);
  assert.throws(() => con([{ clave: 'LUZ_DIA', valor: 'aktiv' }], 'otra'), /Lee otra vez/);
  assert.throws(() => con([{ clave: 'LUZ_DIA', valor: 'nicht_aktiv' }]), /ya está así/);
  await assert.rejects(c.leer({ modulo: 'airbag' }), /no se codifica/);

  m.campos.ID_COD_INDEX = '28';
  const vieja = await c.leer({ modulo: 'luces' });
  assert.match(vieja.soloConsulta, /suma de control/);
  assert.throws(() => c.prepararCopia({ modulo: 'luces', copia: l.copia }), /suma de control/);
  m.campos.ID_COD_INDEX = '33';
  await assert.rejects(c.leer({ modulo: 'luces' }), /No hay ficha/);
});

test('El puente solo admite sus ficheros y no graba sin pedirlo', async () => {
  const d = bufer({ bloques: true, bloque: 0, direccion: 0, datos: Buffer.alloc(4) });
  await assert.rejects(runCodificacion('MS430DS0', [{ job: 'IDENT' }]), /fuera de lista/);
  await assert.rejects(
    runCodificacion('C_LSZA', [{ job: 'C_C_AUFTRAG', datos: d }]),
    /fuera de lista/,
  );
  await assert.rejects(
    runCodificacion('C_LSZA', [{ job: 'SOFTWARE_RESET', datos: d }], { grabar: true }),
    /fuera de lista/,
  );
});

test('Luces C28 explica solo consulta y C34 conserva opciones sin escribir', async (t) => {
  for (const indice of ['28', '34']) {
    const m = modulo(indice),
      { c } = montar(t, m),
      l = await c.leer({ modulo: 'luces' });
    assert.equal(l.ficha, 'LSZ.C' + indice);
    assert.equal(opcion(l, 'LUZ_DIA').editable, indice === '34');
    if (indice === '28')
      for (const f of l.funciones) {
        assert.match(f.motivoConsulta, /suma de control/);
        assert.deepEqual(f.opciones, []);
      }
    assert.deepEqual(m.grabados, []);
  }
});

for (const [modulo, ficha] of Object.entries({
  confort: 'GM5.C05',
  luces: 'LSZ.C28',
  clima: 'IHK_E46.C14',
  cuadro: 'KMB_E46.C05',
})) {
  test('MCP copia ' + ficha + ' sin cable ni importación implícita', async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-copia-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = datos(t);
    if (ficha !== 'LSZ.C28') fs.copyFileSync(path.join(dir, 'LSZ.C28'), path.join(dir, ficha));
    const store = makeStore({ root });
    let llamadas = 0;
    const negar = () => {
      llamadas++;
      throw Error('Cable prohibido');
    };
    const codificacion = crearCodificacionCoche({ store, datos: dir, run: negar, runGrupo: negar });
    const biblioteca = require('../ia/src/biblioteca.cjs').crearBiblioteca({
      env: { TITAN_DATOS: root },
    });
    const mudo = () => new Proxy(() => [], { get: () => mudo() });
    const motor = mudo();
    const lista = require('../ia/src/herramientas.cjs').crearHerramientas({
      motor: new Proxy(motor, { get: (_, k) => (k === 'codificacion' ? codificacion : mudo()) }),
      biblioteca,
      sesiones: mudo(),
      operaciones: mudo(),
      seguridad: mudo(),
    });
    const usar = async (n, a) => lista.find((h) => h.name === n).run(a, {});
    const registro = {
      modulo,
      ficha,
      origen: 'REAL',
      identidad: { ID_COD_INDEX: ficha.slice(-2), privado: 'NO_DIVULGAR' },
      bloques: [0, 1].map((bloque) => ({ bloque, direccion: 0, datos: '00000104' })),
    };
    const copia = store.guardarCodificacion(registro),
      sha256 = copia.sha256;
    const file = path.join(root, copia.archivo),
      bytes = fs.readFileSync(file);
    const args = { archivo: sha256, modulo };
    for (const n of ['read_coding', 'get_coding_parameters'])
      await assert.rejects(usar(n, args), /desconocido/);
    const leer = () => usar('read_backup_coding', { sha256 });
    const capturar = async (fn) => {
      try {
        return await fn();
      } catch (e) {
        return e.message;
      }
    };
    const inventario = await usar('list_backups', {});
    assert.ok(inventario.copias.some((x) => x.sha256 === sha256 && x.integra));
    const primera = await capturar(leer);
    assert.equal(biblioteca.listar().length, 0);
    biblioteca.guardar(bytes, 'copia.json');
    const resultados = await Promise.all(
      ['read_coding', 'get_coding_parameters'].map((n) => capturar(() => usar(n, args))),
    );
    assert.deepEqual(
      resultados.map((r) => r.variante || r),
      [ficha, ficha],
    );
    assert.equal(primera.sha256, sha256);
    assert.equal(primera.origen, 'APORTADO');
    assert.ok(primera.opciones.some((o) => o.nombre === 'LUZ_DIA'));
    assert.ok(!JSON.stringify(primera).includes('NO_DIVULGAR'));
    for (const r of resultados) assert.deepEqual(r.opciones, primera.opciones);
    const otro = structuredClone(registro);
    otro.origen = 'SIMULADO';
    otro.bloques[0].datos = '10000104';
    const sim = await usar('read_backup_coding', {
      sha256: store.guardarCodificacion(otro).sha256,
    });
    assert.equal(sim.origen, 'SIMULADO');
    assert.deepEqual(
      sim.opciones.filter((x, i) => x.valor !== primera.opciones[i].valor).map((x) => x.nombre),
      ['LUZ_DIA'],
    );
    await assert.rejects(usar('read_backup_coding', { sha256, modulo: '../' }));
    const incompleta = store.guardarCodificacion({
      ...registro,
      bloques: registro.bloques.slice(1),
    });
    await assert.rejects(usar('read_backup_coding', { sha256: incompleta.sha256 }), /incompletos/);
    if (process.env.TITAN_PRUEBA_MCP_LOCAL === '1') {
      const { crearServidorMcp } = require('../ia/src/mcp.cjs');
      const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
      const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
      const [a, b] = InMemoryTransport.createLinkedPair();
      const servicio = require('../ia/src/servicio.cjs').crearServicio({
        env: { TITAN_DATOS: root, TITAN_IA_DIR: path.join(root, 'ia-ficticia') },
        opcionesMotor: {
          runCodificacion: negar,
          runGrupo: negar,
          runCatalog: negar,
          runTrabajo: negar,
        },
      });
      servicio.motor.codificacion = codificacion;
      const invocar = (nombre, input) =>
        servicio.invocar(nombre, input, { nombre: 'local', lecturaReal: false, preparar: false });
      await assert.rejects(invocar('read_backup_coding', { sha256, ruta: '../' }));
      const server = crearServidorMcp({ listar: () => servicio.herramientas, invocar });
      const cliente = new Client({ name: 'prueba-local', version: '1' });
      try {
        await server.connect(a);
        await cliente.connect(b);
        const tools = (await cliente.listTools()).tools;
        assert.ok(tools.some((x) => x.name === 'read_backup_coding'));
        for (const name of ['read_backup_coding', 'read_coding', 'get_coding_parameters']) {
          const r = await cliente.callTool({
            name,
            arguments: name === 'read_backup_coding' ? { sha256 } : args,
          });
          assert.equal(r.isError, undefined, r.content[0].text.slice(0, 120));
          assert.deepEqual(r.structuredContent.opciones, primera.opciones);
        }
      } finally {
        await cliente.close();
        await server.close();
      }
    }
    assert.notDeepEqual(sim.opciones, (await leer()).opciones);
    assert.deepEqual(await leer(), primera);
    assert.deepEqual(fs.readFileSync(file), bytes);
    for (const id of ['../', '0'.repeat(64), (sha256[0] === '0' ? '1' : '0') + sha256.slice(1)])
      await assert.rejects(usar('read_backup_coding', { sha256: id }));
    const traza = biblioteca.guardar(Buffer.from('LUZ_DIA\n    aktiv\n'), 'ejemplo.trc');
    for (const nombre of ['read_coding', 'get_coding_parameters']) {
      const r = await usar(nombre, { archivo: traza.id, modulo });
      assert.equal(r.opciones[0].valor, 'aktiv');
    }
    const mala = store.guardarCodificacion({ ...registro, ficha: 'LSZ.C99' });
    await assert.rejects(usar('read_backup_coding', { sha256: mala.sha256 }));
    const roto = Buffer.from(bytes.toString().replace('00000104', '10000104'));
    fs.writeFileSync(file, roto);
    await assert.rejects(leer());
    await assert.rejects(
      usar('read_backup_coding', {
        sha256: require('crypto').createHash('sha256').update(roto).digest('hex'),
      }),
    );
    assert.equal(llamadas, 0);
  });
}
