'use strict';
(() => {
  const api = globalThis.TitanBanco;
  const $ = (id) => document.getElementById(id);
  const result = $('banco-resultado'),
    message = $('banco-aviso'),
    graph = $('banco-grafica'),
    meter = $('banco-medida');
  const protocol = $('protocolo'),
    compareBox = $('banco-compara'),
    types = ['a', 'b'];
  const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }),
    max = 1024 * 1024;
  const units = {
    rpmMedia: ['Régimen medio', 'rpm'],
    rpmMax: ['Régimen máximo', 'rpm'],
    velocidadMedia: ['Velocidad media', 'km/h'],
    temperaturaMedia: ['Temperatura media', '°C'],
    temperaturaInicial: ['Temperatura inicial', '°C'],
    tensionMin: ['Tensión mínima', 'V'],
    tensionMedia: ['Tensión media', 'V'],
    duracionSegmentoS: ['Duración del tramo', 's'],
  };
  const helps = {
    ralenti: 'Ralentí en caliente: se busca un tramo estable con refrigerante a 80 °C o más.',
    crucero90:
      'Crucero a 90 km/h: requiere velocidad estable y los datos de las condiciones del protocolo.',
    crucero120:
      'Crucero a 120 km/h: usa únicamente capturas de un entorno donde esa velocidad esté permitida.',
    aceleracion:
      'Solo recinto controlado o banco de rodillos. No realices esta prueba en una vía pública.',
    frio: 'Arranque en frío: el resultado depende de la temperatura inicial y del registro desde antes del arranque.',
  };
  const ns = 'http://www.w3.org/2000/svg';
  let records = null,
    ficticio = false,
    version = 0,
    incoming = Object.create(null);
  function n(tag, txt) {
    const el = document.createElement(tag);
    if (txt != null) el.textContent = String(txt);
    return el;
  }
  function svg(tag, attrs = {}, txt) {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (txt != null) node.textContent = String(txt);
    return node;
  }
  const fmt = (v) => (Number.isFinite(v) ? number.format(v) : 'No consta');
  function describe(pairs) {
    const dl = n('dl');
    for (const [k, v] of pairs) dl.append(n('dt', k), n('dd', v));
    return dl;
  }
  function warnings(w) {
    if (!Array.isArray(w) || !w.length) return null;
    const ul = n('ul');
    for (const x of w) ul.append(n('li', x));
    const box = n('div');
    box.className = 'note';
    box.append(n('strong', 'Avisos'), ul);
    return box;
  }
  function resetOutput() {
    records = null;
    result.hidden = true;
    graph.replaceChildren();
    compareBox.replaceChildren();
    $('res-a').replaceChildren();
    $('res-b').replaceChildren();
  }
  function displayCapture(id, d) {
    const node = $('res-' + id);
    if (!d) {
      node.append(n('p', 'No se ha cargado esta captura.'));
      return;
    }
    const s = d.segmento;
    node.append(
      describe([
        ['Muestras', fmt(d.muestras)],
        ['Duración', fmt(d.duracionS) + ' s'],
        ['Frecuencia real', fmt(d.frecuenciaHz) + ' Hz'],
        [
          'Tramo del protocolo',
          s?.valido
            ? 'De ' + fmt(s.inicioS) + ' a ' + fmt(s.finS) + ' s · ' + fmt(s.muestras) + ' muestras'
            : 'No validado',
        ],
        ['Combustible declarado', d.condiciones?.combustible || 'No consta'],
        ['Entorno declarado', d.condiciones?.entorno || 'No consta'],
        ['Huella declarada', d.condiciones?.sha256 || 'No consta'],
      ]),
    );
    const pairs = Object.entries(d.metricas || {}).map(([k, v]) => [
      (units[k] || [k])[0],
      Number.isFinite(v) ? fmt(v) + ' ' + (units[k]?.[1] || '') : 'No consta',
    ]);
    if (pairs.length) node.append(n('h3', 'Medidas del tramo'), describe(pairs));
    const warn = warnings(d.avisos);
    if (warn) node.append(warn);
  }
  function displayComparison(d) {
    compareBox.append(n('h3', 'Comparación A / B'));
    const indication = n(
      'p',
      d.comparables
        ? 'Las condiciones declaradas permiten comparar estas capturas.'
        : 'Las capturas no cumplen las condiciones de comparación.',
    );
    indication.className = d.comparables ? 'success' : 'note';
    compareBox.append(indication);
    const warn = warnings(d.avisos);
    if (warn) compareBox.append(warn);
    const diffs = Object.entries(d.diferencias || {}).filter(([, v]) => Number.isFinite(v));
    if (!diffs.length) {
      compareBox.append(n('p', 'No hay diferencias numéricas comparables para mostrar.'));
      return;
    }
    const wrap = n('div');
    wrap.className = 'table-wrap';
    const table = n('table'),
      head = n('thead'),
      caption = n('caption', 'Diferencias de la captura B respecto de A'),
      tbody = n('tbody'),
      row = n('tr');
    for (const label of ['Medida', 'Diferencia B − A']) {
      const th = n('th', label);
      th.scope = 'col';
      row.append(th);
    }
    head.append(row);
    table.append(caption, head, tbody);
    for (const [k, v] of diffs) {
      const tr = n('tr');
      tr.append(
        n('td', units[k]?.[0] || k),
        n('td', (v > 0 ? '+' : '') + fmt(v) + ' ' + (units[k]?.[1] || '')),
      );
      tbody.append(tr);
    }
    wrap.append(table);
    compareBox.append(wrap);
  }
  function toSegments(c, key) {
    const t0 = c?.serie?.find((p) => Number.isFinite(p.t))?.t;
    if (!Number.isFinite(t0)) return [];
    const limit =
      Number.isFinite(c.frecuenciaHz) && c.frecuenciaHz > 0 ? 2.5 / c.frecuenciaHz : Infinity;
    const segments = [];
    let current = [],
      last = null;
    const flush = () => {
      if (current.length) segments.push(current);
      current = [];
      last = null;
    };
    for (const sample of c.serie) {
      if (!Number.isFinite(sample.t) || !Number.isFinite(sample[key]) || sample.t < t0) {
        flush();
        continue;
      }
      if (last !== null && (sample.t <= last || sample.t - last > limit)) flush();
      current.push([sample.t - t0, sample[key]]);
      last = sample.t;
    }
    flush();
    return segments;
  }
  function reduce(points) {
    if (points.length <= 900) return points;
    const out = [points[0]],
      n = points.length - 2,
      size = Math.ceil(n / 440);
    for (let i = 1; i < points.length - 1; i += size) {
      let lo = i,
        hi = i,
        until = Math.min(points.length - 1, i + size);
      for (let j = i + 1; j < until; j++) {
        if (points[j][1] < points[lo][1]) lo = j;
        if (points[j][1] > points[hi][1]) hi = j;
      }
      if (lo === hi) out.push(points[lo]);
      else out.push(points[Math.min(lo, hi)], points[Math.max(lo, hi)]);
    }
    out.push(points[points.length - 1]);
    return out;
  }
  function draw() {
    graph.replaceChildren();
    if (!records) return;
    const key = meter.value === 'velocidad' ? 'velocidad' : 'rpm',
      lines = records.map((d) => toSegments(d, key));
    if (lines.every((l) => !l.length)) {
      graph.append(n('p', 'No hay muestras de esta variable en las capturas abiertas.'));
      return;
    }
    const w = Math.min(900, Math.max(260, graph.clientWidth || 720)),
      h = 240;
    const margin = { left: 53, right: 14, top: 25, bottom: 40 },
      pw = w - margin.left - margin.right,
      ph = h - margin.top - margin.bottom;
    let xmax = 0,
      ymax = 0,
      ymin = 0;
    for (const l of lines)
      for (const part of l)
        for (const p of part) {
          xmax = Math.max(xmax, p[0]);
          ymax = Math.max(ymax, p[1]);
          ymin = Math.min(ymin, p[1]);
        }
    xmax = Math.max(1, xmax);
    ymax = Math.max(1, ymax);
    const xp = (x) => margin.left + (x / xmax) * pw,
      yp = (y) => margin.top + (1 - (y - ymin) / (ymax - ymin)) * ph;
    const chart = svg('svg', {
      viewBox: '0 0 ' + w + ' ' + h,
      role: 'img',
      'aria-label':
        key === 'rpm'
          ? 'Gráfica de régimen en rpm de las capturas'
          : 'Gráfica de velocidad en kilómetros por hora de las capturas',
    });
    chart.append(svg('title', {}, 'Superposición de la captura A y B'));
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const x = (xmax * i) / ticks,
        y = ymin + ((ymax - ymin) * i) / ticks;
      chart.append(
        svg('line', {
          x1: margin.left,
          x2: margin.left + pw,
          y1: yp(y),
          y2: yp(y),
          class: 'gridlines',
        }),
      );
      chart.append(
        svg(
          'text',
          { x: margin.left - 7, y: yp(y) + 4, class: 'axes', 'text-anchor': 'end' },
          fmt(y),
        ),
      );
      chart.append(
        svg(
          'text',
          {
            x: xp(x),
            y: margin.top + ph + 20,
            class: 'axes',
            'text-anchor': i === 0 ? 'start' : i === ticks ? 'end' : 'middle',
          },
          fmt(x),
        ),
      );
    }
    chart.append(
      svg('text', { x: margin.left, y: 14, class: 'axes' }, key === 'rpm' ? 'rpm' : 'km/h'),
    );
    chart.append(
      svg(
        'text',
        { x: margin.left + pw / 2, y: h - 3, class: 'axes', 'text-anchor': 'middle' },
        'Tiempo (s)',
      ),
    );
    for (const [i, segments] of lines.entries()) {
      if (!segments.length) continue;
      const commands = segments.map((l) => {
        if (l.length === 1)
          return 'M' + (xp(l[0][0]) - 0.6).toFixed(2) + ',' + yp(l[0][1]).toFixed(2) + 'h1.2';
        return reduce(l)
          .map((p, j) => (j ? 'L' : 'M') + xp(p[0]).toFixed(2) + ',' + yp(p[1]).toFixed(2))
          .join('');
      });
      chart.append(svg('path', { d: commands.join(''), class: 'line-' + (i ? 'b' : 'a') }));
    }
    graph.append(chart);
  }
  function inputFor(id) {
    const text = $('texto-' + id).value,
      sha256 = $('hash-' + id).value.trim();
    if (text.length > max || new TextEncoder().encode(text).byteLength > max)
      throw Error('El CSV supera el límite local de 1 MiB.');
    if (sha256 && !/^[a-f0-9]{64}$/i.test(sha256))
      throw Error('La huella declarada debe tener exactamente 64 caracteres hexadecimales.');
    return {
      text,
      conditions: {
        combustible: $('comb-' + id).value.trim(),
        entorno: $('ent-' + id).value.trim(),
        sha256: sha256.toLowerCase(),
      },
    };
  }
  function analyze(focus = true) {
    if (!api) return;
    resetOutput();
    message.textContent = '';
    try {
      const arr = types.map((id) => {
        try {
          const x = inputFor(id);
          return x.text.trim() ? api.analizar(x.text, protocol.value, x.conditions) : null;
        } catch (e) {
          throw Error('Captura ' + id.toUpperCase() + ': ' + (e?.message || 'CSV no reconocido.'), {
            cause: e,
          });
        }
      });
      if (arr.every((d) => !d)) throw Error('Abre o pega al menos una captura CSV.');
      records = arr;
      $('banco-origen').textContent = ficticio
        ? 'EJEMPLO FICTICIO — No procede del vehículo.'
        : 'Capturas aportadas. Ningún resultado acredita un ensayo en coche ni la correspondencia física de la huella declarada.';
      for (const [i, id] of types.entries()) displayCapture(id, arr[i]);
      if (arr.every(Boolean)) displayComparison(api.comparar(...arr));
      else compareBox.append(n('p', 'Para comparar diferencias, abre las dos capturas.'));
      result.hidden = false;
      draw();
      if (focus) $('resultado-title').focus();
    } catch (e) {
      resetOutput();
      message.textContent = String(e?.message || 'No se pudo analizar el CSV.').slice(0, 320);
    }
  }
  function updateProtocol() {
    $('protocolo-ayuda').textContent = helps[protocol.value] || '';
  }
  function changed(id) {
    if (id) incoming[id] = (incoming[id] || 0) + 1;
    resetOutput();
    message.textContent = ficticio
      ? 'Esta sesión aún contiene datos ficticios. Limpia la sesión antes de cargar capturas reales.'
      : 'Pulsa «Analizar capturas» para actualizar los resultados.';
  }
  for (const id of types) {
    const file = $('csv-' + id);
    for (const pre of ['texto', 'comb', 'ent', 'hash'])
      $(pre + '-' + id).addEventListener('input', () => changed(id));
    file.addEventListener('change', async () => {
      const selected = file.files?.[0],
        ticket = ++version;
      incoming[id] = ticket;
      if (!selected) return;
      if (selected.size > max) {
        message.textContent = 'El CSV supera el límite local de 1 MiB.';
        file.value = '';
        return;
      }
      try {
        const txt = await selected.text();
        if (incoming[id] !== ticket) return;
        $('texto-' + id).value = txt;
        file.value = '';
        changed(id);
      } catch {
        if (incoming[id] === ticket) message.textContent = 'No se pudo leer el CSV.';
      }
    });
  }
  function demoB(csv) {
    const rows = csv.replace(/\r\n/g, '\n').split('\n');
    if (rows.length < 5) return csv;
    return rows
      .map((r, i) => {
        if (i < 3 || i >= rows.length - 2) return r;
        const cols = r.split(';'),
          rpm = Number(cols[1]);
        if (Number.isFinite(rpm) && rpm > 0) cols[1] = String(rpm + 8);
        return cols.join(';');
      })
      .join('\n');
  }
  protocol.addEventListener('change', () => {
    updateProtocol();
    changed();
  });
  updateProtocol();
  meter.addEventListener('change', draw);
  let redraw;
  window.addEventListener('resize', () => {
    clearTimeout(redraw);
    redraw = setTimeout(draw, 80);
  });
  $('banco-leer').addEventListener('click', () => analyze());
  $('banco-demo').addEventListener('click', () => {
    try {
      const csv = api.demo(protocol.value);
      version++;
      incoming = Object.create(null);
      ficticio = true;
      for (const id of types) {
        $('csv-' + id).value = '';
        $('texto-' + id).value = id === 'a' ? csv : demoB(csv);
        $('comb-' + id).value = 'gasolina';
        $('ent-' + id).value = 'rodillos';
        $('hash-' + id).value = '';
      }
      analyze();
    } catch {
      resetOutput();
      message.textContent = 'No se pudo cargar el ejemplo ficticio local.';
    }
  });
  const reportText = (v, maxLength = 250) =>
    String(v ?? '')
      .replace(/\b(?=[A-HJ-NPR-Z0-9]{0,16}\d)[A-HJ-NPR-Z0-9]{17}\b/gi, '[Bastidor omitido]')
      .slice(0, maxLength);
  function publicSummary(d) {
    if (!d) return null;
    const number = (v) => (Number.isFinite(v) ? v : null);
    const s = d.segmento;
    return {
      muestras: number(d.muestras),
      duracionS: number(d.duracionS),
      frecuenciaHz: number(d.frecuenciaHz),
      segmento: s
        ? {
            valido: s.valido === true,
            inicioS: number(s.inicioS),
            finS: number(s.finS),
            duracionS: number(s.duracionS),
            muestras: number(s.muestras),
          }
        : null,
      condicionesDeclaradas: {
        combustible: reportText(d.condiciones?.combustible, 60),
        entorno: reportText(d.condiciones?.entorno, 80),
        sha256: /^[a-f0-9]{64}$/i.test(d.condiciones?.sha256 || '') ? d.condiciones.sha256 : null,
        huellaVerificadaContraFirmware: false,
      },
      metricas: Object.fromEntries(
        Object.keys(units)
          .filter((k) => Object.hasOwn(d.metricas || {}, k))
          .map((k) => [k, number(d.metricas[k])]),
      ),
      avisos: Array.isArray(d.avisos) ? d.avisos.map((v) => reportText(v)) : [],
    };
  }
  $('banco-informe').addEventListener('click', () => {
    if (!records) return;
    const cmp = records.every(Boolean) ? api.comparar(...records) : null;
    const info = {
      protocolo: protocol.value,
      origen: ficticio ? 'ejemplo ficticio' : 'aportado por el usuario',
      validadoEnVehiculo: false,
      capturaA: publicSummary(records[0]),
      capturaB: publicSummary(records[1]),
      comparacion: cmp
        ? {
            comparables: cmp.comparables === true,
            avisos: Array.isArray(cmp.avisos) ? cmp.avisos.map((v) => reportText(v)) : [],
            diferenciasBmenosA: Object.fromEntries(
              Object.entries(cmp.diferencias || {}).filter(
                ([k, v]) => Object.hasOwn(units, k) && Number.isFinite(v),
              ),
            ),
          }
        : null,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(info, null, 2) + '\n'], { type: 'application/json' }),
    );
    const when = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Atlantic/Canary',
      dateStyle: 'short',
      timeStyle: 'short',
    })
      .format(new Date())
      .replace(':', '');
    const a = n('a');
    a.href = url;
    a.download =
      when +
      ' TITÁN informe ' +
      protocol.options[protocol.selectedIndex].text.split(' · ')[0] +
      '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  $('banco-reset').addEventListener('click', () => {
    version++;
    incoming = Object.create(null);
    ficticio = false;
    for (const id of types)
      for (const field of ['csv', 'texto', 'comb', 'ent', 'hash']) $(field + '-' + id).value = '';
    resetOutput();
    message.textContent = 'Sesión limpia. No se han guardado datos.';
  });
  if (location.protocol === 'http:' && location.hostname === '127.0.0.1')
    $('panel-banco').hidden = false;
  if (!api) {
    $('banco-leer').disabled = $('banco-demo').disabled = true;
    message.textContent = 'No está disponible el analizador local de TITÁN.';
  }
})();
