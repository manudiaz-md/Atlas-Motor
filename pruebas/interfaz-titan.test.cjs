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
    [
      'inicio',
      'modulos',
      'datos-en-vivo',
      'codificacion',
      'reprogramacion',
      'banco',
      'informes',
      'agente-ia',
      'programas',
      'ajustes',
    ],
  );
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

test('las dos vistas presentan averías de taller sin copiar el texto BMW ni publicar traducciones parciales', () => {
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
  assert.match(rendered, /Sin descripción confirmada en castellano/);
  assert.match(rendered, /"Intermitente","className":"chip warning"/);
  assert.match(rendered, /"Estática","className":"chip danger"/);
  assert.doesNotMatch(
    rendered,
    /Lambdasonde|Nockenwelle|Leitungsunterbrechung|Unbekannt|Schubbetrieb/i,
  );
  assert.equal(ops.faultStatus(a).label, 'Intermitente');
  assert.equal(ops.faultStatus(b).label, 'Estática');
  assert.equal(a.texto, 'Lambdasonde: Leitungsunterbrechung, sporadisch');
  assert.match(js.slice(js.indexOf('function dashboard()')), /faultDescription\(fault\)/);
  assert.doesNotMatch(js, /fmt\((?:fault|f)\.texto\)|\be\.original\b|\bdata\?\.original\b/);
});
test('Inicio ofrece el informe local y no presenta una tensión declarada como verificada', () => {
  const panel = read('app/panel.html');
  assert.equal((panel.match(/data-informe="vehiculo"/g) || []).length, 2);
  assert.doesNotMatch(panel, /Próximamente/);
  assert.doesNotMatch(panel, /<a[^>]*>Informe del vehículo<\/a>/);
  assert.match(panel, /id="dashboard-bateria">Sin medición verificada/);
  assert.match(panel, /id="dashboard-cable" role="status">Sin comprobar/);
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
    { fmt: (x) => String(x) },
  );
  for (const [variante, perfil] of [
    ['ZKE5_LOW', 'Básico'],
    ['ZKE5_HIGH', 'Confort'],
    ['ZKE5_LOW_LIN', 'Básico con LIN'],
    ['ZKE5_HIGH_LIN', 'Confort con LIN'],
    ['OTRA', 'No determinado'],
  ]) {
    const campos = Object.fromEntries(
      identidadVisible('confort', {
        identidad: [
          { clave: 'ID_VARIANTE', valor: variante },
          { clave: 'ID_COD_INDEX', valor: '05' },
        ],
        variante: 'ZKE5',
        origenVariante: 'resolución por grupo simulada',
      }),
    );
    assert.equal(campos['SGBD resuelto'], 'ZKE5');
    assert.equal(campos['Variante del módulo (ID_VARIANTE)'], variante);
    assert.equal(campos['Índice de codificación (ID_COD_INDEX)'], '05');
    assert.equal(campos['Perfil de GM5'], perfil);
    assert.equal(
      campos.LIN,
      variante.endsWith('_LIN') ? 'Presente según ID_VARIANTE' : 'No consta en la lectura',
    );
  }
  const lsz = Object.fromEntries(
    identidadVisible('luces', { variante: 'LSZ', identidad: { ID_COD_INDEX: '03' } }),
  );
  assert.deepEqual(lsz, { 'SGBD resuelto': 'LSZ', 'Índice de codificación (ID_COD_INDEX)': '03' });
  assert.equal(
    borradoVisible({ semana: '04', ano: 2020 }, 'demo'),
    'Último borrado de averías: semana 4 de 2020 · simulación.',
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
