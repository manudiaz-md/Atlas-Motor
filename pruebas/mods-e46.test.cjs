'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const start = require('../app/iniciar.cjs');
const datos = require('../escritorio/mods-e46.json');
const { catalogoMods, listarMods, obtenerMod, validar } = require('../escritorio/mods-e46.cjs');
const { crearServicio } = require('../ia/src/servicio.cjs');

const copia = () => structuredClone(datos);
const primeraCon = (d, f) => d.mods.find(f);

test('Todas las fichas están completas y cada una dice de dónde sale', () => {
  assert.deepEqual(validar(datos), []);
  assert.ok(datos.mods.length >= 20);
  for (const m of catalogoMods().mods) {
    assert.ok(m.pasos.length >= 5, m.id);
    for (const f of m.fuentes) assert.match(f.url, /^https:\/\//, m.id);
  }
  const usadas = new Set(datos.mods.flatMap((m) => m.fuentes.map((f) => f.id)));
  assert.deepEqual(
    Object.keys(datos.fuentes).filter((id) => !usadas.has(id)),
    [],
  );
});

test('No entra un cableado con una sola fuente que no sea de BMW', () => {
  const d = copia();
  const m = primeraCon(d, (x) => x.id === 'camara-trasera');
  m.conexiones = [{ punto: 'Piloto', dato: 'Cable verde', fuentes: ['dynavin-camara'] }];
  assert.match(validar(d).join(), /camara-trasera: conexión sin dos fuentes/);
  m.conexiones[0].fuentes = ['dynavin-camara', 'reformas'];
  assert.deepEqual(validar(d), []);
  m.conexiones[0].fuentes = ['bmw-aux'];
  assert.match(validar(d).join(), /no está en la ficha/);
});

test('Se rechazan enlaces inseguros, fichas sin fuentes y destinos que no existen', () => {
  const d = copia();
  d.fuentes.itv.url = 'http://ejemplo.es';
  d.mods[0].fuentes = [];
  d.mods[1].enlaces = [{ texto: 'x', destino: 'mod:no-existe' }];
  d.mods[2].estado = 'quizás';
  d.mods.push(structuredClone(d.mods[3]));
  const f = validar(d).join('\n');
  for (const r of [
    /fuente itv/,
    /sin fuentes/,
    /enlace sin destino/,
    /estado desconocido/,
    /repetida/,
  ])
    assert.match(f, r);
});

test('Las fichas delicadas avisan y no explican cómo saltarse el inmovilizador', () => {
  assert.equal(obtenerMod('arranque-distancia').estado, 'no_recomendable');
  assert.equal(obtenerMod('apertura-proximidad').estado, 'no_recomendable');
  assert.equal(obtenerMod('ojos-de-angel').estado, 'reforma');
  assert.match(obtenerMod('frenos-330').itv, /7\.1/);
  assert.match(obtenerMod('cuadro-m3').seguridad.join(), /kilómetros no se tocan/);
  assert.doesNotMatch(JSON.stringify(datos), /clonar|bypass|EWS delete|inmo off/i);
});

test('Los filtros no distinguen tildes y combinan condiciones', () => {
  assert.deepEqual(
    listarMods({ buscar: 'camara', grupo: 'multimedia' }).map((m) => m.id),
    ['camara-trasera'],
  );
  assert.ok(listarMods({ estado: 'reforma' }).every((m) => m.estado === 'reforma'));
  assert.deepEqual(listarMods({ buscar: 'zzz' }), []);
});

test('La pantalla recibe las fichas solo con sesión', async (t) => {
  const server = start({
    ventanaNativa: true,
    readState: async () => [{ pa: null, k: null }, false],
  });
  t.after(() => server.close());
  if (!server.listening) await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /<section id="mods" data-view="mods" data-hub="mods"/);
  assert.equal((await fetch(base + '/app/mods-ui.js')).status, 200);
  const clave = JSON.parse(/id="rev6-session">(.*?)<\/script>/.exec(html)[1]);
  const pedir = (sesion) =>
    fetch(base + '/mods/lista', {
      method: 'POST',
      headers: { Origin: base, 'X-Session': sesion, 'Content-Type': 'application/json' },
      body: '{}',
    });
  assert.equal((await pedir('otra')).status, 403);
  const r = await (await pedir(clave)).json();
  assert.equal(r.mods.length, datos.mods.length);
});

test('La pantalla no mete HTML y los enlaces externos van aislados', () => {
  const ui = fs.readFileSync(path.join(__dirname, '../app/mods-ui.js'), 'utf8');
  assert.doesNotMatch(ui, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(ui, /noopener noreferrer/);
});

test('La IA puede consultar las fichas y nada más', async (t) => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-mods-'));
  t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
  const env = { TITAN_DATOS: path.join(carpeta, 'datos'), TITAN_IA_DIR: path.join(carpeta, 'ia') };
  fs.mkdirSync(env.TITAN_DATOS);
  const { invocar } = crearServicio({ env, puerto: 0 });
  const pedir = (nombre, args) => invocar(nombre, args, { nombre: 'prueba' });
  const l = await pedir('list_mods', { grupo: 'luces' });
  assert.ok(l.mods.length >= 5);
  assert.equal(l.origen, 'ARCHIVO');
  const m = await pedir('get_mod', { id: 'xenon-original' });
  assert.ok(m.pasos.length && m.fuentes.every((f) => f.url));
  await assert.rejects(pedir('get_mod', { id: 'nada' }), /list_mods/);
  await assert.rejects(pedir('list_mods', { grupo: 'cohetes' }), /no válidos/);
});
