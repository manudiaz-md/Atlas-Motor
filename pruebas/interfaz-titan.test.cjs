'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { once } = require('node:events');
const start = require('../app/iniciar.cjs');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
test('menú común ordenado, estilos locales y progreso inicialmente oculto', () => {
  const panel = read('app/panel.html');
  const nav = panel.match(/<nav class="app-nav"[^>]*>[\s\S]*?<\/nav>/)[0];
  assert.deepEqual(
    [...nav.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]),
    ['inicio'],
  );
  const tabs = panel.match(/<nav class="app-tabs"[^>]*>[\s\S]*?<\/nav>/)[0];
  const pestanas = [...tabs.matchAll(/href="#([^"]+)" data-tab="([^"]+)"/g)];
  assert.deepEqual(
    pestanas.map((m) => [m[2], m[1]]),
    [
      ['inicio', 'portada'],
      ['diagnostico', 'inicio'],
      ['resultados', 'resultados'],
      ['codificacion', 'codificacion'],
      ['mapas', 'mapas'],
      ['ia', 'agente-ia'],
      ['mas', 'mas'],
    ],
  );
  for (const [, destino] of panel.matchAll(/class="icono-boton" href="#([^"]+)"/g))
    assert.ok(panel.includes('id="' + destino + '"'), 'icono sin pantalla: ' + destino);
  for (const [, pagina] of panel.matchAll(/class="icono-boton" href="\/(paginas\/[^"#]+)/g))
    assert.ok(fs.existsSync(path.join(root, pagina)), pagina);
  for (const [, destino] of nav.matchAll(/href="#([^"]+)"/g))
    assert.ok(destino === 'modulos' || panel.includes('data-view="' + destino + '"'), destino);
  for (const [, pagina] of nav.matchAll(/href="\/(paginas\/[^"]+)"/g))
    assert.ok(fs.existsSync(path.join(root, pagina)), pagina);
  assert.match(panel, /id="tarea-global" hidden/);
  assert.match(panel, /role="progressbar"/);
  assert.match(panel, /<link rel="stylesheet" href="\/escritorio\/estilo\.css">/);
  assert.doesNotMatch(panel, /<style\b|\sstyle=|(?:href|src)="https?:\/\//i);
  assert.match(read('escritorio/estilo.css'), /prefers-reduced-motion: reduce/);
});
test('la interfaz sirve solo las fuentes y hojas de estilo permitidas, sin red exterior', async (t) => {
  const server = start({
    ventanaNativa: true,
    readState: async () => [{ pa: null, k: null }, false],
  });
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const paths = [
    ['/escritorio/estilo.css', 'text/css; charset=utf-8'],
    ['/escritorio/fuentes/inter.woff2', 'font/woff2'],
    ['/escritorio/fuentes/space-grotesk.woff2', 'font/woff2'],
  ];
  for (const [url, type] of paths) {
    const response = await fetch(origin + url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), type);
    if (type === 'font/woff2')
      assert.equal(
        Buffer.from(await response.arrayBuffer())
          .subarray(0, 4)
          .toString(),
        'wOF2',
      );
  }
  for (const file of ['config.json', 'policy.cjs', 'fuentes/inter-ofl.txt'])
    assert.equal((await fetch(origin + '/escritorio/' + file)).status, 404);
  assert.equal((await fetch(origin + '/agente/panel')).status, 403);
});
function contrast(a, b) {
  function y(s) {
    return s
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((acc, x, i) => acc + x * [0.2126, 0.7152, 0.0722][i], 0);
  }
  const [l, h] = [y(a), y(b)].sort((x, y) => x - y);
  return (h + 0.05) / (l + 0.05);
}
test('los textos pequeños y los estados de la paleta cumplen contraste 4,5:1', () => {
  const css = read('escritorio/estilo.css');
  const value = (n) => css.match(new RegExp('--' + n + ':\\s*(#[\\da-f]{6})', 'i'))[1];
  for (const [text, background] of [
    ['ink', 'base'],
    ['dim', 'card'],
    ['muted', 'field'],
    ['accent', 'card'],
    ['action-ink', 'accent'],
    ['ink', 'action-secondary'],
    ['ok', 'ok-bg'],
    ['warn', 'warn-bg'],
    ['danger', 'danger-bg'],
  ])
    assert.ok(contrast(value(text), value(background)) >= 4.5, text + '/' + background);
});

test('las dos vistas presentan averías de taller traducidas y, si no hay traducción, con el texto de BMW', () => {
  const vm = require('node:vm');
  const js = read('app/rev6-ui.js');
  const isolated = js.slice(js.indexOf('const { faultStatus,'), js.indexOf('function refresh(s)'));
  class Element {
    constructor(tag, text, className) {
      this.tag = tag;
      this.textContent = text ?? '';
      this.className = className ?? '';
      this.children = [];
      this.dataset = {};
    }
    append(...items) {
      this.children.push(...items);
    }
    replaceChildren(...items) {
      this.children = items;
    }
  }
  const ops = vm.runInNewContext(isolated + ';({renderFaults,faultStatus,faultDescription})', {
    titanAverias: require('../app/averias-taller.js'),
    asText: (x) => (typeof x === 'string' ? x : ''),
    node: (tag, text, className) => new Element(tag, text, className),
  });
  const a = Object.freeze({
    codigo: '17',
    texto: 'Lambdasonde: Leitungsunterbrechung, sporadisch',
    tipo: 'sporadisch',
    orientativa: 'sonda lambda: interrupción de cableado, intermitente',
    presente: true,
    frecuencia: 2,
  });
  const b = Object.freeze({
    codigo: '19',
    texto: 'Nockenwelle: Signal unplausibel, statisch',
    tipo: 'statisch',
    presente: true,
    frecuencia: 1,
  });
  const unknown = Object.freeze({
    codigo: 'P0128',
    texto: 'Original BMW-Unbekannt Lemma',
    tipo: 'desconocido',
    orientativa: 'parcial Schubbetrieb',
  });
  const root = new Element('div');
  ops.renderFaults(root, [a, b, unknown]);
  const rendered = JSON.stringify(root);
  assert.ok(rendered.indexOf('Estática') < rendered.indexOf('Intermitente'));
  assert.match(rendered, /Sonda lambda: cable cortado o mal contacto/);
  assert.match(rendered, /Árbol de levas: señal fuera de rango o incoherente/);
  assert.match(rendered, /Texto de BMW: «Original BMW-Unbekannt Lemma»/);
  assert.match(rendered, /"Intermitente","className":"chip warning"/);
  assert.match(rendered, /"Estática","className":"chip danger"/);
  assert.doesNotMatch(rendered, /Lambdasonde|Nockenwelle|Leitungsunterbrechung|Schubbetrieb/i);
  assert.equal(ops.faultStatus(a).label, 'Intermitente');
  assert.equal(ops.faultStatus(b).label, 'Estática');
  assert.equal(a.texto, 'Lambdasonde: Leitungsunterbrechung, sporadisch');
  assert.match(js.slice(js.indexOf('function dashboard()')), /faultDescription\(fault\)/);
  assert.doesNotMatch(js, /fmt\((?:fault|f)\.texto\)|\be\.original\b|\bdata\?\.original\b/);
});
test('arranca en el coche real, sin confirmar para leer, y los programas BMW están a mano', () => {
  const panel = read('app/panel.html');
  const script = read('app/rev6-ui.js');
  assert.match(panel, /<select id="modo"><option value="fisico" __MODO_FISICO__>/);
  assert.doesNotMatch(script, /agreedPhysical|Activar diagnóstico/);
  const inicio = panel.slice(panel.indexOf('id="programas"'), panel.indexOf('id="informes"'));
  for (const app of ['inpa', 'tool32', 'ncs', 'winkfp'])
    assert.ok(inicio.includes('data-app="' + app + '"'), app);
  assert.doesNotMatch(panel, /330Ci|M54B30|chip-agente|No los uses/);
  // Una orden espera a que acabe la comprobación del cable en vez de recibir «Operación en curso».
  assert.match(script, /async function post\(route, body\) \{\s+await sondeo;/);
});
test('los informes están a mano y la pantalla de lectura no habla de tensión', () => {
  const panel = read('app/panel.html');
  assert.equal((panel.match(/data-informe="vehiculo"/g) || []).length, 1);
  assert.doesNotMatch(panel, /Próximamente/);
  assert.doesNotMatch(panel, /<a[^>]*>Informe del vehículo<\/a>/);
  assert.doesNotMatch(
    panel.match(/<section id="inicio"[\s\S]*?<\/section>/)[0],
    /tensión|batería/i,
  );
  const css = read('escritorio/estilo.css');
  assert.match(css, /@media \(min-width: 900px\)\s*\{[\s\S]+?block-size: 100dvh/);
  assert.match(css, /.dashboard-grid \{[\s\S]+?align-items: stretch/);
});

test('LSZ y GM5 separan resolución, variante y evidencia de borrado sin inferir LIN', () => {
  const script = read('app/rev6-ui.js');
  const start = script.indexOf('function semanaBorrado(');
  const end = script.indexOf('function report(s, r)', start);
  const { identidadVisible, borradoVisible } = require('node:vm').runInNewContext(
    script.slice(start, end) + ';({identidadVisible,borradoVisible})',
    { fmt: (x) => String(x), asText: (x) => (typeof x === 'string' ? x : '') },
  );
  for (const [variante, perfil] of [
    ['ZKE5_LOW', 'básico (ZKE5_LOW)'],
    ['ZKE5_HIGH', 'confort (ZKE5_HIGH)'],
    ['ZKE5_LOW_LIN', 'básico, con LIN (ZKE5_LOW_LIN)'],
    ['ZKE5_HIGH_LIN', 'confort, con LIN (ZKE5_HIGH_LIN)'],
    ['OTRA', 'No determinado'],
  ]) {
    const campos = Object.fromEntries(
      identidadVisible('confort', {
        identidad: [
          { clave: 'ID_VARIANTE', valor: variante },
          { clave: 'ID_COD_INDEX', valor: '05' },
          { clave: 'ID_SW_NR', valor: '18' },
          { clave: 'ID_DATUM_KW', valor: '32' },
          { clave: 'ID_DATUM_JAHR', valor: '2020' },
          { clave: 'ID_OTRO', etiqueta: 'ID_OTRO', valor: 'No mostrar' },
        ],
        variante: 'ZKE5',
        origenVariante: 'resolución por grupo simulada',
      }),
    );
    assert.equal(campos['Referencia de diagnóstico'], 'ZKE5');
    assert.equal(campos['Índice de codificación'], '05');
    assert.equal(campos['Versión de software'], '18');
    assert.equal(campos.Fabricación, 'semana 32 de 2020');
    assert.equal(campos['Tipo de módulo'], perfil);
    assert.doesNotMatch(Object.keys(campos).join(' '), /ID_|SGBD|LIN|Origen/);
    assert.ok(!Object.values(campos).includes('No mostrar'));
  }
  const lsz = Object.fromEntries(
    identidadVisible('luces', { variante: 'LSZ', identidad: { ID_COD_INDEX: '03' } }),
  );
  assert.deepEqual(lsz, { 'Referencia de diagnóstico': 'LSZ', 'Índice de codificación': '03' });
  assert.doesNotMatch(script, /Software sin leer|padStart\(2, '0'\)|MÓDULO '\s*\+/);
  assert.match(script, /borradoResumen\.textContent = texto/);
  assert.equal(
    borradoVisible({ semana: '04', ano: 2020 }, 'demo'),
    'Último borrado de averías: semana 4 de 2020.',
  );
  for (const meta of [
    undefined,
    { semana: 0, ano: 2020 },
    { semana: 53, ano: 2021 },
    { semana: 4, ano: 9999 },
    { semana: 4, ano: 20 },
  ]) {
    assert.equal(
      borradoVisible(meta, 'demo'),
      'Último borrado de averías: no consta una fecha válida.',
    );
  }
});

test('LSZ solo confirma respuestas físicas verificadas y lista intentos sin exponer texto BMW', () => {
  const script = read('app/rev6-ui.js');
  const start = script.indexOf('const averiasSinConfirmar');
  const end = script.indexOf('async function post', start);
  class Element {
    constructor(tag, text, className) {
      this.tag = tag;
      this.textContent = text ?? '';
      this.className = className ?? '';
      this.children = [];
    }
    append(...items) {
      this.children.push(...items);
    }
    replaceChildren(...items) {
      this.children = items;
    }
  }
  let modoVisible = 'fisico';
  const ops = require('node:vm').runInNewContext(
    script.slice(start, end) + ';({lecturaLszVerificada,pintarPruebaLsz,intentosLsz})',
    {
      node: (tag, text, className) => new Element(tag, text, className),
      currentMode: () => modoVisible,
    },
  );
  const actual = {
    modo: 'fisico',
    modulo: 'luces',
    accion: 'leer-averias',
    grupo: 'd_00d0',
    variante: 'LSZ_2',
    origenVariante: 'resolución por grupo EDIABAS',
    estadoLectura: 'verificada en el coche',
    averias: [],
  };
  assert.equal(ops.lecturaLszVerificada(actual, 'fisico', 'coche'), true);
  assert.equal(ops.lecturaLszVerificada(actual, 'fisico', 'banco'), false);
  assert.equal(ops.lecturaLszVerificada(actual, 'demo', 'coche'), false);
  for (const falso of [
    { ...actual, modo: 'demo' },
    { ...actual, origenVariante: 'resolución por grupo simulada' },
    { ...actual, variante: 'ZKE5' },
    { ...actual, estadoLectura: 'sin confirmar en el coche' },
    { ...actual, averias: null },
    { ...actual, grupo: 'd_zke_gm' },
  ])
    assert.equal(ops.lecturaLszVerificada(falso, 'fisico', 'coche'), false);
  const estado = new Element('span'),
    resultado = new Element('div');
  const ui = { lsz: { estado, resultado } };
  ops.pintarPruebaLsz(ui);
  assert.match(estado.textContent, /lectura no confirmada en este módulo/);
  assert.equal(resultado.hidden, true);
  const tries = [
    { valor: '', estado: 'error', error: 'IFH-0026 BMW Fehlermeldung' },
    { valor: 'XYZ', estado: 'error', error: 'JOB_STATUS: Unbekannt' },
    { valor: 'ja', estado: 'correcto', error: null },
    { valor: 'opción libre', estado: 'error', error: 'cadena no autorizada' },
  ];
  ops.pintarPruebaLsz(ui, ops.intentosLsz(tries), false, 'LSZ_2');
  const content = JSON.stringify(resultado);
  assert.match(content, /vacío: error \(IFH-0026\)/);
  assert.match(content, /XYZ: error \(estado de trabajo no válido\)/);
  assert.match(content, /ja: correcto/);
  assert.doesNotMatch(content, /Fehlermeldung|Unbekannt|opción libre/);
  assert.match(estado.textContent, /lectura no confirmada en este módulo/);
  ops.pintarPruebaLsz(ui, tries, true, 'LSZ_2');
  assert.match(estado.textContent, /verificada en el coche/);
  modoVisible = 'demo';
  ops.pintarPruebaLsz(ui);
  assert.match(estado.textContent, /^Averías: lectura no confirmada en este módulo$/);
});

test('la pantalla aplica la misma lectura del informe sin leer otro escenario ni otro modo', () => {
  const script = read('app/rev6-ui.js');
  const start = script.indexOf('const etiquetasInmo');
  const end = script.indexOf('async function pedirInforme', start);
  const luz = { lsz: true, result: {}, history: {} },
    motor = { result: {} },
    srs = { notice: {} };
  const states = new Map([
    ['luces', luz],
    ['motor', motor],
    ['airbag', srs],
  ]);
  const actualizaciones = [];
  const ctx = {
    states,
    byId: () => ({}),
    currentMode: () => 'demo',
    target: { value: 'coche' },
    lastRead: null,
    tensionEjemploInforme: null,
    lszVerificada: 'verificada en el coche',
    limpiarLectura: (s) => {
      s.estadoInforme = null;
      s.limpio = true;
    },
    report: (s, r) => {
      s.estadoInforme = r.estadoInforme;
      actualizaciones.push(r);
    },
    pintarPruebaLsz: (_s, _i, ok) => {
      luz.comprobada = ok;
    },
    dashboard: () => {},
  };
  const usar = require('node:vm').runInNewContext(
    script.slice(start, end) + ';aplicarLecturaInforme',
    ctx,
  );
  const copia = { verificada: true, archivo: 'copias/demo.json', sha256: 'a'.repeat(64) };
  const modulos = [
    {
      id: 'luces',
      estado: 'parcial',
      averias: [],
      identidadLeida: true,
      identificacion: { variante: 'LSZ' },
      copia,
    },
    { id: 'motor', estado: 'ok', averias: [{ codigo: '1' }] },
    { id: 'airbag', estado: 'sin respuesta' },
  ];
  usar({ modo: 'fisico', destino: 'coche', modulos });
  assert.equal(actualizaciones.length, 0);
  usar({ modo: 'demo', destino: 'coche', modulos, fecha: '2026-12-20T23:00:00.000Z' });
  assert.equal(luz.estadoInforme, 'parcial');
  assert.equal(luz.comprobada, false);
  assert.equal(motor.estadoInforme, 'ok');
  assert.equal(srs.estadoInforme, 'sin respuesta');
  assert.equal(actualizaciones[0].copia.sha256, copia.sha256);
  assert.match(luz.result.textContent, /misma lectura/);
});

test('un resultado no confirmado no aporta averías ni cero a la pantalla de la sesión', () => {
  const script = read('app/rev6-ui.js');
  const start = script.indexOf('function semanaBorrado(');
  const end = script.indexOf('function report(s, r)', start);
  const { datosAveriasVisibles, nombreCanal } = require('node:vm').runInNewContext(
    script.slice(start, end) + ';({datosAveriasVisibles,nombreCanal})',
    {
      asText: (x) => (typeof x === 'string' ? x : ''),
      lszVerificada: 'verificada en el coche',
    },
  );
  for (const averias of [[], [{ codigo: '16' }]]) {
    assert.equal(datosAveriasVisibles('luces', { modo: 'demo', averias }), null);
    assert.equal(datosAveriasVisibles('dsc', { estadoInforme: 'sin respuesta', averias }), null);
    assert.equal(
      datosAveriasVisibles('dsc', { estadoLectura: 'sin confirmar en el coche', averias }),
      null,
    );
    assert.equal(datosAveriasVisibles('luces', { modo: 'fisico', averias }), null);
    assert.equal(
      datosAveriasVisibles('luces', {
        modo: 'fisico',
        estadoLecturaAverias: 'verificada en el coche',
        averias,
      }),
      averias,
    );
    assert.equal(datosAveriasVisibles('motor', { modo: 'demo', averias }), averias);
  }
  assert.equal(datosAveriasVisibles('cuadro', {}), null);
  assert.equal(
    nombreCanal({ etiqueta: 'Rueda delantera izquierda' }),
    'Velocidad de la rueda delantera izquierda',
  );
});

test('declaración del inmovilizador local, sin botones que no hacen nada', () => {
  const panel = read('app/panel.html');
  const script = read('app/rev6-ui.js').replaceAll('\r\n', '\n');
  const ajustes = panel.match(/<select id="inmovilizador"[^>]*>(.*?)<\/select>/s)[1];
  assert.match(ajustes, /value="sin-dato" selected/);
  assert.match(ajustes, /value="serie"/);
  assert.match(ajustes, /value="inmo-off"/);
  assert.match(panel, /No cambia nada en el coche/);
  const accion = script.slice(
    script.indexOf('function payload('),
    script.indexOf('function errText('),
  );
  assert.doesNotMatch(accion, /inmovilizador/);
  const informe = script.slice(script.indexOf('async function pedirInforme'));
  assert.match(informe, /inmovilizador: valorInmo\(declaracionInmo\.value\)/);
  assert.doesNotMatch(script, /declaracionInmo\.addEventListener|localStorage|sessionStorage/);
  assert.doesNotMatch(script, /Aplicar Inmo off|Preguntar a la IA|aún sin datos de referencia/);
});
test('el informe muestra las tres declaraciones y distingue el EWS sin respuesta', () => {
  const script = read('app/rev6-ui.js');
  const start = script.indexOf('const etiquetasInmo');
  const end = script.indexOf('async function pedirInforme', start);
  const { notaInmo, pintarMotivoInforme, valorInmo } = require('node:vm').runInNewContext(
    script.slice(start, end) + ';({notaInmo,pintarMotivoInforme,valorInmo})',
  );
  for (const [valor, texto] of [
    ['sin-dato', 'Sin dato'],
    ['serie', 'De serie (EWS activo)'],
    ['inmo-off', 'Inmo off'],
  ]) {
    const s = { notice: {} };
    const inmo = { valor, ewsNoAplica: true };
    assert.ok(notaInmo(inmo).includes(texto));
    assert.match(notaInmo(inmo), /No es una comprobación/);
    pintarMotivoInforme(s, { id: 'ews', estado: 'sin respuesta' }, inmo);
    if (valor === 'inmo-off')
      assert.match(
        s.notice.textContent,
        /No aplica: coche con Inmo off \(ajuste declarado; el EWS no respondió\)/,
      );
    else assert.equal(s.notice.textContent, 'Sin respuesta en esta lectura.');
  }
  assert.equal(valorInmo('desconocido'), 'sin-dato');
  assert.match(
    notaInmo({ valor: 'inmo-off', contradiccion: true }),
    /contradice el ajuste declarado/,
  );
  assert.match(script, /if \(f\.esperableInmoOff === true\)/);
  assert.match(script, /if \(fault\.esperableInmoOff === true\)/);
});

test('una lectura confirmada sin fallos y una no confirmada se renderizan sin excepción', () => {
  const script = read('app/rev6-ui.js');
  const start = script.indexOf('function renderFaults(');
  const end = script.indexOf('function refresh(', start);
  const mensaje = 'Averías: lectura no confirmada en este módulo';
  const render = require('node:vm').runInNewContext(script.slice(start, end) + ';renderFaults', {
    node: (_tag, text) => text,
    averiasSinConfirmar: mensaje,
  });
  const vista = {
    replaceChildren() {},
    append(s) {
      this.text = s;
    },
  };
  render(vista, []);
  assert.match(vista.text, /Sin averías devueltas/);
  render(vista, null);
  assert.equal(vista.text, mensaje);
});

test('leer todo sigue con los demás módulos si uno no responde y para si falta el cable', async () => {
  const script = read('app/rev6-ui.js').replaceAll('\r\n', '\n');
  const start = script.indexOf('const falloDeCable');
  const end = script.indexOf('let arranqueTimer', start);
  async function leer(motivo) {
    const aviso = {
      lineas: [],
      replaceChildren() {
        this.lineas = [];
      },
      append(x) {
        this.lineas.push(x);
      },
    };
    const vistos = [];
    const modulo = (nombre) => ({ item: { nombre }, notice: { textContent: '' } });
    const readAll = require('node:vm').runInNewContext(
      'let activeRead = null, busy = false, agreedPhysical = true;' +
        script.slice(start, end) +
        ';readAllModules',
      {
        currentMode: () => 'fisico',
        availableReads: () => ['Motor', 'Luces', 'Confort'].map(modulo),
        byId: () => aviso,
        syncHeader() {},
        showTask() {},
        dashboard() {},
        comprobarConexion: async () => {},
        node: (_, texto) => texto,
        location: { hash: '' },
        allowedInView: () => true,
        action: async (s, id) => {
          vistos.push(s.item.nombre + ':' + id);
          if (s.item.nombre !== 'Luces') return true;
          s.notice.textContent = motivo;
          return false;
        },
      },
    );
    await readAll();
    return { aviso: aviso.lineas.join('|'), vistos };
  }
  const silencio = await leer('La centralita no responde.');
  assert.ok(silencio.vistos.includes('Confort:leer-averias'));
  assert.equal(silencio.aviso, 'Luces: La centralita no responde.');
  const { motivoSinDatos } = require('../escritorio/lsz-lectura.cjs');
  for (const exit of [2, 3]) {
    const cable = await leer(motivoSinDatos({ exit }));
    assert.ok(!cable.vistos.some((v) => v.startsWith('Confort')));
  }
});
