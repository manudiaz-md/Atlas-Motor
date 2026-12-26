'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  crearRegistro,
  deCsv,
  lecturaDe,
  script,
  PLAN,
} = require('../escritorio/registro-marcha.cjs');
const { crearServicioAprendizaje } = require('../escritorio/aprendizaje-servicio.cjs');
const { claseDe } = require('../escritorio/trabajos-prg.cjs');
const start = require('../app/iniciar.cjs');

const carpeta = (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-reg-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
/* Una identificación REAL lleva la marca de EDIABAS; una de demo, la de grupo simulado. */
const grupo = (v) => async () => ({ exit: 0, resolvedVariant: v, variantSource: 'grupo-ediabas' });
const grupoDemo = (v) => async () => ({
  exit: 0,
  resolvedVariant: v,
  variantSource: 'grupo-simulado',
});
/* Una vuelta como la que da EDIABAS: texto, con su unidad. */
const vuelta = (t, rpm) => ({
  t,
  c: {
    STAT_MOTORDREHZAHL_MWB_WERT: rpm.toExponential(6),
    STAT_MOTORDREHZAHL_MWB_EINH: '1/min',
    STAT_PWG_WINKEL_MWB_WERT: '80,5',
    STAT_PWG_WINKEL_MWB_EINH: 'Grad',
    STAT_MOTORTEMP_MWB_WERT: '90',
  },
});

test('Grabar en marcha solo admite lecturas y las dos centralitas del motor', () => {
  for (const p of Object.values(PLAN))
    for (const j of [...p.rapidos, ...p.lentos]) assert.equal(claseDe(j), 'lectura', j);
  assert.match(script, /-cnotin @\('MS430DS0','MS420DS0'\)/);
  const permitido = /TITAN_REG -cnotmatch '\\A(.*?)\\z'/.exec(script)[1],
    re = new RegExp('^' + permitido + '$');
  for (const p of Object.values(PLAN))
    assert.match([120, p.cada, p.rapidos.join(), p.lentos.join()].join(';'), re);
  for (const malo of ['STEUERN_LUEFTER', 'FS_LOESCHEN', 'ADAPT_LOESCHEN', 'STATUS_X;FS_LOESCHEN'])
    assert.doesNotMatch(['120', '1', malo, 'STATUS_LAST'].join(';'), re);
  assert.equal((script.match(/apiJob\(/g) ?? []).length, 1);
  assert.doesNotMatch(script, /apiJobData/);
});

test('Los números de EDIABAS se leen y lo demás no pasa', () => {
  assert.deepEqual(
    lecturaDe({
      STAT_A_WERT: '1.250000E+03',
      STAT_A_EINH: '1/min',
      STAT_B_WERT: '80,5',
      STAT_C_WERT: 'abc',
      JOB_STATUS: 'OKAY',
    }),
    [
      { clave: 'STAT_A_WERT', valor: 1250, unidad: '1/min' },
      { clave: 'STAT_B_WERT', valor: 80.5 },
    ],
  );
});

test('La grabación guarda lo leído, se puede parar y no pisa nada', async (t) => {
  const root = carpeta(t);
  let fin, soltar;
  const espera = new Promise((ok) => (soltar = ok));
  const r = crearRegistro({
    root,
    tmp: root,
    runGrupo: grupo('MS430DS0'),
    run: async (x) => {
      fin = x.fin;
      for (let i = 0; i < 5; i++) x.alFila(vuelta(i * 200, 2000 + i * 100));
      await espera;
      return { exit: 0 };
    },
  });
  const p = r.iniciar({ familia: 'MS43', segundos: 60 });
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(r.progreso().activa, true);
  await assert.rejects(r.iniciar({ familia: 'MS43' }), /Ya hay una grabación/);
  assert.equal(r.parar().parando, true);
  assert.equal(fs.existsSync(fin), true);
  soltar();
  const f = await p;
  assert.equal(f.error, null);
  assert.equal(f.porSegundo, 5);
  assert.equal(fs.existsSync(fin), false);
  const g = r.abrir(f.grabacion);
  assert.equal(g.familia, 'MS43');
  assert.equal(g.muestras.length, 5);
  assert.equal(g.muestras[4].lectura[0].valor, 2400);
  assert.throws(() => r.abrir('../nube'), /no válida/);
});

test('Si se corta, queda lo grabado y se dice; con otra centralita no se graba', async (t) => {
  const root = carpeta(t);
  const cortado = crearRegistro({
    root,
    tmp: root,
    runGrupo: grupo('MS430DS0'),
    run: async ({ alFila }) => {
      alFila(vuelta(0, 1000));
      alFila(vuelta(300, 1100));
      return { exit: 6, error: 19 };
    },
  });
  const p = await cortado.iniciar({ familia: 'MS43', segundos: 10 });
  assert.match(p.error, /no responde/);
  assert.ok(p.grabacion);
  const otro = crearRegistro({
    root,
    tmp: root,
    runGrupo: grupo('MS420DS0'),
    run: () => assert.fail('no debe grabar'),
  });
  const q = await otro.iniciar({ familia: 'MS43', segundos: 10 });
  assert.match(q.error, /no lleva una MS43/);
  assert.equal(q.grabacion, null);
});

test('Un CSV de otro programa se convierte sin adivinar columnas', () => {
  const r = deCsv(
    [
      'Time (s);RPM;Coolant Temp (F);Throttle Position (%);Knock Retard Cylinder 3 (deg);AFR;Misterio',
      '0,0;2000;194;90;0;12,8;1',
      '0,2;2100;194;91;2,25;12,7;1',
      '0,4;2200;194;91;2,25;12,7;1',
    ].join('\r\n'),
    Date.parse('2026-01-01T00:00:00Z'),
  );
  assert.deepEqual(r.sinUsar, ['Misterio']);
  const m = r.muestras[1];
  assert.equal(m.fecha, '2026-01-01T00:00:00.200Z');
  const v = Object.fromEntries(m.lectura.map((x) => [x.clave, x]));
  assert.equal(Math.round(v.refrigerante.valor), 90);
  assert.equal(v.picado_3.valor, 2.25);
  assert.equal(v.lambda.unidad, 'AFR');
  assert.throws(() => deCsv('Time,X\n0,1\n1,2', 0), /vueltas/);
  assert.throws(() => deCsv('RPM,X\n0,1\n1,2', 0), /tiempo/);
  assert.throws(() => deCsv('Time,RPM,Engine Speed\n0,1,1\n1,2,2', 0), /mismo dato/);
});
test('El tiempo en milisegundos se reconoce por la cabecera o por el paso', () => {
  for (const cab of ['Time (ms)', 'Time']) {
    const r = deCsv([cab + ',RPM', '1000,2000', '1200,2100', '1400,2200'].join('\n'), 0);
    assert.equal(Date.parse(r.muestras[2].fecha), 400);
  }
});

/* Mapas de mentira: solo lo que el servicio usa de ellos. */
const SESION = '2026-01-02 030405 MS43 ABCDEF';
const mapasFalsos = {
  sesiones: () => [],
  abrirSesion: () => ({ familia: 'MS43', propuestas: [] }),
  archivo: () => Buffer.from('mapa'),
};
const FICHA = {
  nombre: 'Coche de prueba',
  motor: 'M54B30',
  familia: 'MS43',
  cambio: 'manual',
  gasolina: 98,
};
test('Una prueba solo se guarda sobre el mapa que marcó el propietario', async (t) => {
  const root = carpeta(t);
  const s = crearServicioAprendizaje({
    root,
    mapas: mapasFalsos,
    runGrupo: grupo('MS430DS0'),
    runRegistro: async ({ alFila }) => {
      for (let i = 0; i < 40; i++) alFila(vuelta(i * 150, 2000 + i * 90));
      return { exit: 0 };
    },
  });
  const { id: coche } = s.memoria.crearCoche(FICHA);
  assert.throws(() => s.grabar({ coche: 'no-existe' }), /no está/);
  const { grabacion } = await s.grabar({ coche, segundos: 10 });
  assert.equal(s.analizar({ coche, grabacion }).validas, 1);
  assert.throws(() => s.guardarPrueba({ coche, grabacion }), /Márcalo tú/);
  s.memoria.marcarPuesto({ coche, sesion: SESION, propuesta: null });
  const p = s.guardarPrueba({ coche, grabacion, condiciones: { marcha: 3 } });
  assert.equal(p.cuenta, true);
  assert.equal(p.mapa.sesion, SESION);
  assert.throws(() => s.guardarPrueba({ coche, grabacion }), /ya están guardadas/);
  assert.equal((await s.memoria.resumenIA({ coche })).mapaPuesto.sesion, SESION);
});

test('Una grabación de demo nunca se guarda como prueba REAL (#50)', async (t) => {
  const root = carpeta(t);
  const s = crearServicioAprendizaje({
    root,
    mapas: mapasFalsos,
    runGrupo: grupoDemo('MS430DS0'), // identificación simulada
    runRegistro: async ({ alFila }) => {
      // Muestras sintéticas con nombres de canal normales: ningún canal SIM_.
      for (let i = 0; i < 40; i++) alFila(vuelta(i * 150, 2000 + i * 90));
      return { exit: 0 };
    },
  });
  const { id: coche } = s.memoria.crearCoche(FICHA);
  const { grabacion } = await s.grabar({ coche, segundos: 10 });
  // La grabación nace marcada como simulada, no como del coche.
  const g = s.registro.abrir(grabacion);
  assert.equal(g.origen, 'SIMULADO');
  assert.equal(g.fuente, 'demo');
  s.memoria.marcarPuesto({ coche, sesion: SESION, propuesta: null });
  const p = s.guardarPrueba({ coche, grabacion, condiciones: { marcha: 3 } });
  // Una simulada nunca cuenta para aprender ni aparece entre las pruebas reales.
  assert.equal(p.origen, 'SIMULADO');
  assert.equal(p.cuenta, false);
  const abierto = s.memoria.abrir({ coche });
  assert.equal(abierto.pruebas.length, 0);
  assert.equal(abierto.simuladas.length, 1);
});

/* Un CSV cualquiera que importa quien lo trae: tiempo + RPM, nombres de canal normales. */
const CSV_APORTADO = 'Time (s),RPM\n0,1000\n1,1100\n2,1200';

test('Un registro importado nace APORTADO y, sin confirmar, no cuenta como REAL (B0.2)', (t) => {
  const root = carpeta(t);
  const s = crearServicioAprendizaje({
    root,
    mapas: mapasFalsos,
    runGrupo: grupo('MS430DS0'),
    runRegistro: async () => ({ exit: 0 }),
  });
  const { id: coche } = s.memoria.crearCoche(FICHA);
  s.memoria.marcarPuesto({ coche, sesion: SESION, propuesta: null });
  // Un archivo aportado no se ha verificado contra el coche: nace APORTADO, nunca REAL.
  const { grabacion } = s.registro.importar({ nombre: 'log.csv', texto: CSV_APORTADO });
  assert.equal(s.registro.abrir(grabacion).origen, 'APORTADO');
  // Sin confirmación explícita, la prueba se guarda como simulada y no cuenta para aprender.
  const p = s.guardarPrueba({ coche, grabacion, condiciones: { marcha: 3 } });
  assert.equal(p.origen, 'SIMULADO');
  assert.equal(p.cuenta, false);
  const abierto = s.memoria.abrir({ coche });
  assert.equal(abierto.pruebas.length, 0);
  assert.equal(abierto.simuladas.length, 1);
});

test('Un registro aportado solo asciende a REAL si el propietario lo confirma (B0.2)', (t) => {
  const root = carpeta(t);
  const s = crearServicioAprendizaje({
    root,
    mapas: mapasFalsos,
    runGrupo: grupo('MS430DS0'),
    runRegistro: async () => ({ exit: 0 }),
  });
  const { id: coche } = s.memoria.crearCoche(FICHA);
  s.memoria.marcarPuesto({ coche, sesion: SESION, propuesta: null });
  const { grabacion } = s.registro.importar({ nombre: 'log.csv', texto: CSV_APORTADO });
  const p = s.guardarPrueba({ coche, grabacion, condiciones: { marcha: 3 }, confirmadoReal: true });
  assert.equal(p.origen, 'REAL');
  assert.equal(p.cuenta, true);
  assert.equal(s.memoria.abrir({ coche }).pruebas.length, 1);
});

test('El estado de la grabación no afirma REAL cuando no hay lectura (B0.2)', async (t) => {
  const root = carpeta(t);
  // Grabador recién creado, inactivo: no afirma procedencia.
  const inactivo = crearRegistro({
    root,
    tmp: root,
    runGrupo: grupo('MS430DS0'),
    run: async () => ({ exit: 0 }),
  });
  assert.equal(inactivo.progreso().origen, undefined);
  // Tras una grabación real, el estado dice REAL.
  const real = crearRegistro({
    root,
    tmp: root,
    runGrupo: grupo('MS430DS0'),
    run: async ({ alFila }) => {
      for (let i = 0; i < 5; i++) alFila(vuelta(i * 200, 2000 + i * 100));
      return { exit: 0 };
    },
  });
  assert.equal((await real.iniciar({ familia: 'MS43', segundos: 10 })).origen, 'REAL');
  // Tras una grabación de demo, el estado dice SIMULADO (no REAL).
  const demo = crearRegistro({
    root,
    tmp: root,
    runGrupo: grupoDemo('MS430DS0'),
    run: async ({ alFila }) => {
      for (let i = 0; i < 5; i++) alFila(vuelta(i * 200, 2000 + i * 100));
      return { exit: 0 };
    },
  });
  assert.equal((await demo.iniciar({ familia: 'MS43', segundos: 10 })).origen, 'SIMULADO');
});

test('La pantalla crea el coche, graba y analiza; sin sesión no entra nadie', async (t) => {
  const root = carpeta(t);
  const server = start({
    root,
    runGrupo: grupo('MS430DS0'),
    runRegistro: async ({ alFila }) => {
      for (let i = 0; i < 40; i++) alFila(vuelta(i * 150, 2000 + i * 90));
      return { exit: 0 };
    },
  });
  t.after(() => server.close());
  if (!server.listening) await new Promise((ok) => server.once('listening', ok));
  const base = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /aprendizaje-ui\.js/);
  assert.equal((await fetch(base + '/app/aprendizaje-ui.js')).status, 200);
  const clave = JSON.parse(/id="rev6-session">(.*?)<\/script>/.exec(html)[1]);
  const pedir = async (ruta, body, cab = {}) => {
    const r = await fetch(base + ruta, {
      method: 'POST',
      headers: { Origin: base, 'X-Session': clave, 'Content-Type': 'application/json', ...cab },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { estado: r.status, ...(await r.json()) };
  };
  assert.equal((await pedir('/aprendizaje/inicio', {}, { 'X-Session': 'x' })).estado, 403);
  const { id: coche } = await pedir('/aprendizaje/crear', FICHA);
  assert.equal(coche, 'coche-de-prueba');
  assert.equal((await pedir('/aprendizaje/grabar', { coche: 'otro' })).estado, 404);
  assert.equal((await pedir('/aprendizaje/grabar', { coche, segundos: 10 })).estado, 202);
  let p;
  for (let i = 0; i < 50; i++) {
    p = await pedir('/aprendizaje/progreso', {});
    if (!p.activa) break;
    await new Promise((ok) => setTimeout(ok, 20));
  }
  assert.ok(p.grabacion, p.error);
  assert.equal(
    (await pedir('/aprendizaje/analizar', { coche, grabacion: p.grabacion })).validas,
    1,
  );
  const csv = 'Time (s),RPM\n0,1000\n1,1100\n2,1200';
  const i = await pedir('/aprendizaje/importar', csv, {
    'Content-Type': 'text/csv',
    'X-Nombre': 'log.csv',
  });
  assert.equal(i.muestras, 3);
  const a = await pedir('/aprendizaje/abrir', { coche });
  assert.equal(a.paso.paso, 'referencia');
});
