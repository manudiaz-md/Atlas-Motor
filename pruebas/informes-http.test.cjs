'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const iniciar = require('../app/iniciar.cjs');

async function prueba(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-informes-http-'));
  const server = iniciar({
    root,
    ventanaNativa: true,
    runCatalog: () => assert.fail('No tocar hardware.'),
    readState: async () => [{ k: null, ftdi: [{ puerto: 'COM3', codigo: 0 }] }, false],
    ...opts,
  });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (
      path.dirname(root) === os.tmpdir() &&
      path.basename(root).startsWith('titan-informes-http-') &&
      fs.realpathSync(root) === root
    )
      fs.rmSync(root, { recursive: true, force: true });
  });
  if (!server.listening) await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const home = await (await fetch(url)).text();
  const key = JSON.parse(home.match(/id="rev6-session">([^<]+)/)[1]);
  const post = (route, body, session = key) =>
    fetch(url + route, {
      method: 'POST',
      headers: {
        Origin: url,
        'X-Session': session,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { root, url, post, home };
}
test('primer arranque local sirve guía y PDF offline, no anuncia IA sin conexión comprobada', async (t) => {
  const { url, post, home } = await prueba(t);
  const arranque = await (await post('/primeros-pasos/estado')).json();
  assert.equal(arranque.iaConectada, false);
  assert.equal(arranque.receta, null);
  assert.match(home, /Guía sin conexión/);
  const guida = await fetch(url + arranque.guia);
  assert.equal(guida.status, 200);
  const text = await guida.text();
  assert.equal((text.match(/comprobar en tu coche/gi) || []).length, 1);
  assert.match(text, /posición que une los pines 7 y 8/);
  assert.match(text, /#17618f/i);
  assert.doesNotMatch(text, /si tu versión lo ofrece|en las versiones con asistente/i);
  assert.doesNotMatch(text, /(?:src|href)=["']https?:\/\//i);
  const pdf = await fetch(url + '/Primeros%20pasos.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
});
test('el asistente y el informe de conexión muestran COM alternativo sin inventar contacto o tensión', async (t) => {
  const { post } = await prueba(t);
  const r = await (await post('/estado')).json();
  assert.equal(r.asistente.puertoDetectado, 'COM3');
  assert.match(r.asistente.pasos.find((p) => p.id === 'cable').detalle, /COM3/);
  assert.equal(r.asistente.pasos.find((p) => p.id === 'contacto').estado, 'pendiente');
  assert.deepEqual(r.tension, { valor: null, origen: 'desconocida' });
  const result = await (await post('/informes/conexion')).json();
  const html = await (await post('/informes/archivo', { archivo: result.html })).text();
  assert.match(html, /Informe de conexión/);
  assert.match(html, /COM3/);
});
test('informe de vehículo en HTML y PDF protege sesión y no expone bastidor ni archivos arbitrarios', async (t) => {
  const { root, post, home } = await prueba(t);
  const catalogo = JSON.parse(home.match(/id="rev6-catalog">([^<]+)/)[1]);
  const nombres = new Map(catalogo.map(({ id, nombre }) => [id, nombre]));
  assert.deepEqual(Object.fromEntries(nombres), {
    motor: 'Motor M54B30 · DME Siemens MS43',
    cuadro: 'Cuadro · IKE',
    dsc: 'Frenos · DSC MK60',
    clima: 'Climatización · IHKA',
    luces: 'Luces · LSZ',
    confort: 'Confort · GM5',
    airbag: 'Airbag · MRS',
    ews: 'Inmovilizador · EWS',
  });
  for (const [id, nombre] of nombres) {
    const mapa = home.match(new RegExp('data-map-module="' + id + '"[^>]*>(.*?)<small>'))?.[1];
    assert.equal(mapa?.replace(/<[^>]+>/g, ''), nombre, id);
  }
  assert.match(
    home,
    /Motor M54B30<span class="rotulo-centralita"><span class="separador"> · <\/span>DME Siemens MS43/,
  );
  assert.equal((await post('/informes/vehiculo', { modo: 'fisico' })).status, 403);
  assert.equal(
    (await post('/informes/vehiculo', { modo: 'fisico', confirmado: true, tension: 12.1 })).status,
    422,
  );
  assert.equal(
    (await post('/informes/vehiculo', { modo: 'demo', accion: 'borrar-averias' })).status,
    400,
  );
  assert.equal((await post('/informes/vehiculo', { modo: 'demo' }, '0'.repeat(64))).status, 403);
  assert.equal(
    (await post('/informes/vehiculo', { modo: 'demo', inmovilizador: 'INMO-OFF' })).status,
    400,
  );
  assert.equal(
    (await post('/informes/vehiculo', { modo: 'demo', inmovilizador: null })).status,
    400,
  );
  assert.equal(
    (
      await post('/informes/vehiculo', {
        modo: 'demo',
        inmovilizador: 'serie',
        perfilInmovilizadorSimulado: 'inmo-off',
      })
    ).status,
    400,
  );
  const r = await post('/informes/vehiculo', { modo: 'demo' });
  assert.equal(r.status, 200);
  const ref = await r.json();
  assert.match(ref.html, /Informe del vehículo\.html$/);
  assert.equal(ref.lecturaPanel.modo, 'demo');
  assert.equal(ref.lecturaPanel.modulos.filter((m) => m.estado === 'ok').length, 4);
  const muestraLsz = ref.lecturaPanel.modulos.find((m) => m.id === 'luces');
  assert.deepEqual(muestraLsz.averias, []);
  assert.equal(muestraLsz.estadoLecturaAverias, 'sin confirmar en el coche');
  const html = await (await post('/informes/archivo', { archivo: ref.html })).text();
  assert.match(html, /Datos simulados/);
  assert.match(html, /Referencia BMW: [0-9]/);
  const [principal, ...anexos] = html.split('<section class="tecnica">');
  const anexo = anexos.join('');
  assert.match(principal, /Referencia de diagnóstico: LSZ/);
  assert.match(principal, /Fabricación: semana 24 de 2001/);
  assert.match(principal, /Fabricación: semana 37 de 2001/);
  assert.match(principal, /Versión de software: 17/);
  assert.match(principal, /Versión de software: 32/);
  assert.match(principal, /Referencia de diagnóstico: ZKE5\b/);
  assert.match(principal, /Tipo de módulo: básico, con LIN/);
  assert.match(principal, /Índice de codificación: 01/);
  assert.doesNotMatch(principal, /Origen de la variante|ID_VARIANTE|ID_COD_INDEX|Presente según/);
  assert.match(anexo, /ID_VARIANTE: ZKE5_LOW_LIN/);
  assert.match(anexo, /ID_COD_INDEX: 01/);
  assert.match(principal, /Último borrado de averías: semana 5 de 2024/);
  assert.match(
    principal,
    /Tensión de batería: 13,8 V, leída por la centralita del motor \(simulada\)/,
  );
  assert.match(
    principal,
    /2 averías en Motor M54B30 \(1 estática, 1 intermitente\) · 1 avería en Confort · GM5 \(intermitente\) · 4 de 8 módulos leídos · 2 lecturas parciales · 2 sin respuesta/,
  );
  assert.match(
    principal,
    /Sonda lambda: cable cortado o mal contacto.*Intermitente.*Frecuencia: 2/,
  );
  assert.match(
    principal,
    /Árbol de levas: señal fuera de rango o incoherente.*Estática.*Frecuencia: 1/,
  );
  assert.doesNotMatch(principal, /Lambdasonde|Nockenwelle|No disponible/);
  assert.match(anexo, /Texto original de BMW.*Lambdasonde/);
  const secciones = new Map(
    Array.from(principal.matchAll(/<section><h2>(.*?)<\/h2>(.*?)<\/section>/g), (m) => [
      m[1],
      m[2],
    ]),
  );
  const leidos = [...secciones.entries()].filter(([, dato]) =>
    /Estado: (?:Respondió|Respuesta parcial)/.test(dato),
  );
  assert.equal(leidos.length, 6);
  for (const [nombre, bloque] of leidos)
    assert.match(bloque, /Copia guardada: [a-f0-9]{12}<\/li>/, nombre);
  const luces = secciones.get('Luces · LSZ');
  assert.match(luces, /Averías: lectura no confirmada en este módulo/);
  assert.doesNotMatch(luces, /Sin averías registradas/);
  const huella = /Luces · LSZ · Copia guardada \(SHA-256\): ([a-f0-9]{64})/.exec(anexo)[1];
  const { createHash } = require('node:crypto');
  const copias = fs
    .readdirSync(path.join(root, 'copias'), { recursive: true })
    .filter((rel) => rel.endsWith('.json'))
    .map((rel) => fs.readFileSync(path.join(root, 'copias', rel)));
  const copiaLsz = copias.find(
    (bytes) => createHash('sha256').update(bytes).digest('hex') === huella,
  );
  assert.ok(copiaLsz, 'La huella de Luces tiene que corresponder a una copia real guardada');
  assert.equal(muestraLsz.copia.sha256, huella);
  const datosLsz = JSON.parse(copiaLsz);
  assert.equal(datosLsz.modulo, 'luces');
  assert.equal(datosLsz.modo, 'demo');
  assert.ok(datosLsz.datos.identificacion.length);
  assert.ok(datosLsz.datos.averias.length);
  const repetir = await post('/taller/accion', {
    modo: 'demo',
    destino: 'coche',
    modulo: 'luces',
    accion: 'leer-averias',
  });
  assert.equal(repetir.status, 200);
  const copiaRepetida = (await repetir.json()).copia;
  assert.equal(copiaRepetida.cambios, 'Igual que la copia anterior.');
  assert.equal(copiaRepetida.archivo, muestraLsz.copia.archivo);
  assert.equal(copiaRepetida.sha256, huella);
  assert.doesNotMatch(principal, /falta confirmar ALL_BLOCKS/);
  for (const [nombre, referencia] of [
    ['Cuadro · IKE', 'KOMBI46'],
    ['Frenos · DSC MK60', 'DSC_MK60'],
    ['Climatización · IHKA', 'IHKA46'],
  ]) {
    assert.ok(secciones.get(nombre)?.includes('Referencia de diagnóstico: ' + referencia));
    assert.ok(secciones.has(nombre), nombre);
    assert.match(secciones.get(nombre), /Sin averías registradas/);
    assert.doesNotMatch(
      secciones.get(nombre),
      /Sonda lambda|Árbol de levas|Régimen del motor|refrigerante/,
    );
  }
  assert.equal((principal.match(/Régimen del motor/g) || []).length, 1);
  assert.match(secciones.get('Motor M54B30 · DME Siemens MS43'), /Régimen del motor/);
  assert.match(secciones.get('Pendiente'), /Inmovilizador · EWS: Sin respuesta/);
  assert.match(html, /Inmovilizador/);
  assert.doesNotMatch(html, /\b[A-HJ-NPR-Z0-9]{17}\b/i);
  const pdf = await post('/informes/archivo', { archivo: ref.pdf });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    '%PDF-',
  );
  assert.equal((await post('/informes/archivo', { archivo: '../package.json' })).status, 404);
  assert.equal(
    (await post('/informes/archivo', { archivo: ref.html }, 'f'.repeat(64))).status,
    403,
  );
  assert.deepEqual(fs.readdirSync(path.join(root, 'informes')).sort(), [ref.html, ref.pdf].sort());
  const perfil = await post('/informes/vehiculo', { modo: 'demo', inmovilizador: 'serie' });
  assert.equal(perfil.status, 200);
  assert.deepEqual((await perfil.json()).lecturaPanel.inmovilizador, {
    valor: 'serie',
    etiqueta: 'De serie (EWS activo)',
    contradiccion: false,
    ewsNoAplica: false,
  });
});
test('ningún segundo trabajo comienza mientras el informe ocupa el vehículo', async (t) => {
  let release, signal;
  const started = new Promise((resolve) => {
    signal = resolve;
  });
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const { post } = await prueba(t, {
    workshop: {
      action: async ({ accion, modo, modulo }) => {
        calls++;
        if (calls === 1) {
          signal();
          await wait;
        }
        if (accion === 'identificar')
          return { modo, modulo, accion, identidad: [{ clave: 'ID_SW_NR', valor: '1000' }] };
        return {
          modo,
          modulo,
          accion,
          ...(accion === 'leer-averias' ? { averias: [] } : { lectura: [] }),
        };
      },
    },
  });
  const p = post('/informes/vehiculo', { modo: 'demo' });
  await started;
  try {
    const overlap = await post('/taller/accion', {
      modo: 'demo',
      modulo: 'motor',
      accion: 'identificar',
      destino: 'coche',
    });
    assert.equal(overlap.status, 409);
    assert.equal(calls, 1);
  } finally {
    release();
  }
  assert.equal((await p).status, 200);
});
