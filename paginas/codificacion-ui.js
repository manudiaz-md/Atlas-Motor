'use strict';
(() => {
  const api = globalThis.TitanCodificacion;
  const el = (id) => document.getElementById(id);
  const read = el('cod-leer'),
    demo = el('cod-demo'),
    reset = el('cod-reset'),
    notice = el('cod-aviso');
  const result = el('cod-resultado'),
    origin = el('cod-origen'),
    summary = el('cod-resumen'),
    tbl = el('cod-tabla'),
    rows = el('cod-filas');
  const count = el('cod-estado-diff');
  const fields = ['cod-orden', 'cod-actual', 'cod-ref'];
  const moduleField = el('cod-modulo');
  const moduleLabels = Object.freeze({
    confort: 'Confort',
    cuadro: 'Cuadro',
    luces: 'Luces',
    clima: 'Climatización',
  });
  const max = 256 * 1024;
  let ficticio = false,
    version = 0,
    incoming = Object.create(null);
  function localText(value) {
    return String(value ?? '')
      .split(/\r?\n/)
      .filter(
        (line) =>
          !/^\s*(?:VIN|BASTIDOR|FAHRGESTELL(?:NUMMER)?|FG(?:[_. -]?NR)?|FIN)\s*[:=;\t ]/i.test(
            line,
          ),
      )
      .join('\n')
      .replace(/\b(?=[A-HJ-NPR-Z0-9]{0,16}\d)[A-HJ-NPR-Z0-9]{17}\b/gi, '[Bastidor omitido]');
  }
  const clean = (v) => localText(v).trim();
  const show = (v) => clean(v) || 'No consta';
  function n(t, value) {
    const node = document.createElement(t);
    if (value != null) node.textContent = String(value);
    return node;
  }
  function closeResult() {
    result.hidden = true;
    origin.textContent = '';
    summary.replaceChildren();
    rows.replaceChildren();
    tbl.hidden = true;
    count.textContent = '';
  }
  function fail(message) {
    closeResult();
    notice.textContent = message;
  }
  function renderOrder(order) {
    const dl = n('dl');
    for (const [label, value] of [
      ['Formato declarado', order.formato],
      ['Modelo declarado', order.modelo],
      ['Caja declarada', order.caja],
    ]) {
      dl.append(n('dt', label), n('dd', show(value)));
    }
    summary.append(n('h3', 'Orden leída'), dl);
    if (Array.isArray(order.opciones) && order.opciones.length) {
      const list = n('ul');
      for (const opt of order.opciones) list.append(n('li', show(opt)));
      summary.append(n('h3', 'Opciones declaradas'), list);
    } else summary.append(n('p', 'No constan opciones en el extracto.'));
  }
  function report(diff, labels) {
    const changed = diff.filter((row) => row.cambia === true).length;
    count.textContent = changed
      ? changed +
        (changed === 1 ? ' diferencia de texto de ' : ' diferencias de texto de ') +
        diff.length +
        ' opciones.'
      : diff.length +
        ' opciones sin diferencias de texto; no implica compatibilidad ni equivalencia binaria.';
    for (const d of diff) {
      const tr = n('tr'),
        property = n('td');
      if (d.cambia) tr.className = 'cod-cambio';
      property.append(n('code', show(d.nombre)));
      tr.append(property);
      for (const v of [d.actual, d.referencia]) {
        const td = n('td');
        td.append(n('code', show(v)));
        tr.append(td);
      }
      const spanish = clean(d.traduccion ?? labels.get(d.nombre)).replace(
        /^traducci[oó]n orientativa\s*:\s*/i,
        '',
      );
      tr.append(n('td', spanish || 'Sin equivalencia en el glosario.'));
      rows.append(tr);
    }
    tbl.hidden = !diff.length;
  }
  function getText(id) {
    const field = el(id),
      txt = localText(field.value);
    if (field.value !== txt) field.value = txt;
    if (txt.length > max) throw Error('El texto supera el límite local de 256 KiB.');
    return txt;
  }
  function checked(label, fn) {
    try {
      return fn();
    } catch (e) {
      throw Error(label + ': ' + (clean(e?.message).slice(0, 240) || 'Formato no reconocido.'), {
        cause: e,
      });
    }
  }
  function review() {
    if (!api) return fail('Módulo de lectura local no disponible.');
    closeResult();
    notice.textContent = '';
    try {
      const orderText = getText('cod-orden'),
        actualText = getText('cod-actual'),
        refText = getText('cod-ref');
      if (![orderText, actualText, refText].some((t) => t.trim()))
        throw Error('Añade una orden normalizada, dos trazas o ambas.');
      const modulo = Object.hasOwn(moduleLabels, moduleField.value) ? moduleField.value : 'confort';
      const order = orderText.trim()
        ? checked('Orden FA/ZCS', () => api.leerOrden(orderText))
        : null;
      const actual = actualText.trim()
        ? checked('Traza actual', () => api.leerTraza(actualText, modulo))
        : null;
      const reference = refText.trim()
        ? checked('Traza de referencia', () => api.leerTraza(refText, modulo))
        : null;
      const labels = new Map(
        [...(reference || []), ...(actual || [])].map((p) => [p.nombre, p.traduccion]),
      );
      const diff =
        actual && reference
          ? checked('Comparación', () => api.compararTrazas(actual, reference))
          : null;
      origin.textContent = ficticio
        ? 'EJEMPLO FICTICIO — No usar para codificar. No validado en coche.'
        : 'Exportaciones cargadas localmente, sin validación en coche. Se comparan textos, no se autoriza ningún cambio.';
      summary.append(n('p', 'Módulo declarado: ' + moduleLabels[modulo] + '.'));
      if (order) renderOrder(order);
      else summary.append(n('p', 'No se ha cargado ninguna orden FA/ZCS.'));
      if (diff) {
        report(diff, labels);
        const omitted = (actual.omitidas || 0) + (reference.omitidas || 0);
        if (omitted)
          count.textContent +=
            ' Se omitieron ' + omitted + ' pares identificativos, de seguridad o no legibles.';
      } else if (actual || reference) {
        const one = actual || reference;
        report(
          one.map((x) => ({
            nombre: x.nombre,
            actual: actual ? x.valor : null,
            referencia: reference ? x.valor : null,
            traduccion: x.traduccion,
          })),
          labels,
        );
        count.textContent =
          one.length + ' opciones legibles en una única traza. Para comparar, carga la segunda.';
      } else count.textContent = 'Para comparar, carga las dos trazas FSW_PSW.';
      result.hidden = false;
      el('resultado-title').focus();
    } catch (e) {
      fail(clean(e?.message) || 'No se pudo leer la exportación.');
    }
  }
  for (const id of fields) {
    const field = el(id),
      input = el(id + '-file');
    field.addEventListener('input', () => {
      incoming[id] = (incoming[id] || 0) + 1;
      closeResult();
      notice.textContent = ficticio
        ? 'La sesión aún contiene datos de un ejemplo ficticio. Limpia la sesión antes de revisar datos reales.'
        : 'Pulsa «Leer y comparar» para revisar estas entradas.';
    });
    input.addEventListener('change', async () => {
      const f = input.files?.[0],
        ticket = ++version;
      incoming[id] = ticket;
      if (!f) return;
      if (f.size > max) {
        fail('El archivo de texto supera el límite local de 256 KiB.');
        input.value = '';
        return;
      }
      try {
        const content = (await f.text()).replace(/\r\n/g, '\n');
        if (incoming[id] !== ticket) return;
        const valid = localText(content);
        field.value = valid;
        input.value = '';
        closeResult();
        notice.textContent =
          (valid !== content
            ? 'Archivo cargado; se han omitido identificadores o etiquetas de bastidor.'
            : 'Archivo cargado en memoria. Pulsa «Leer y comparar».') +
          (ficticio ? ' La sesión aún contiene datos de un ejemplo ficticio.' : '');
      } catch {
        if (incoming[id] === ticket) fail('No se pudo leer el archivo de texto.');
      }
    });
  }
  moduleField.addEventListener('change', () => {
    closeResult();
    notice.textContent =
      'Etiqueta de módulo modificada. Pulsa «Leer y comparar» para revisar la selección.';
  });
  read.addEventListener('click', review);
  demo.addEventListener('click', () => {
    try {
      const example = api.demo();
      version++;
      incoming = Object.create(null);
      ficticio = true;
      moduleField.value = 'confort';
      for (const [idx, id] of fields.entries()) {
        el(id).value = localText(example[['orden', 'actual', 'referencia'][idx]]);
        el(id + '-file').value = '';
      }
      review();
    } catch {
      fail('No se pudo cargar el ejemplo ficticio.');
    }
  });
  reset.addEventListener('click', () => {
    version++;
    incoming = Object.create(null);
    ficticio = false;
    moduleField.value = 'confort';
    for (const id of fields) {
      el(id).value = '';
      el(id + '-file').value = '';
    }
    closeResult();
    notice.textContent = 'Sesión limpia. No se ha guardado ningún dato.';
  });
  if (location.protocol === 'http:' && location.hostname === '127.0.0.1')
    el('panel-codificacion').hidden = false;
  if (!api) {
    read.disabled = demo.disabled = true;
    notice.textContent = 'No está disponible el módulo local de lectura de TITÁN.';
  }
})();
