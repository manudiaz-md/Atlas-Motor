'use strict';
(() => {
  const el = (k) => document.getElementById('tx-' + k),
    fmt = (x) => x.toLocaleString('es-ES', { maximumFractionDigits: 2 }),
    T = Transmision;
  const campos = ['caja', 'ancho', 'perfil', 'llanta', 'medida', 'rpm', 'par', 'ef'];
  let modelo,
    serie,
    rev = 0;
  function reset() {
    rev++;
    el('estimacion').textContent = '';
    el('fijo').checked = false;
  }
  function invalidar() {
    reset();
    modelo = null;
    el('result').hidden = true;
    el('aviso').textContent = 'Pulsa Calcular y comparar para actualizar.';
  }
  function grupo(nombre = '', relacion = '', tipo = T.tipos[0]) {
    const row = document.createElement('div');
    row.className = 'grupo';
    for (const [titulo, valor] of [
      ['Nombre', nombre],
      ['Relación', relacion],
      ['Tipo', tipo],
    ]) {
      const label = document.createElement('label');
      label.textContent = titulo;
      const campo = document.createElement(titulo === 'Tipo' ? 'select' : 'input');
      if (campo.tagName === 'SELECT') campo.append(...T.tipos.map((t) => new Option(t, t)));
      campo.value = valor;
      campo.addEventListener('input', invalidar);
      label.append(campo);
      row.append(label);
    }
    const borrar = document.createElement('button');
    borrar.textContent = 'Quitar';
    borrar.onclick = () => {
      row.remove();
      invalidar();
    };
    row.append(borrar);
    el('grupos').append(row);
  }
  grupo('330Ci · A', '2,93');
  grupo('330Ci · B', '3,38');
  grupo('M3 E46', '3,62', T.tipos[3]);
  grupo('Personalizado', '4,20');
  el('add').onclick = () => {
    grupo('Personalizado');
    invalidar();
    el('grupos').lastChild.querySelectorAll('input')[1].focus();
  };
  for (const k of campos) el(k).addEventListener('input', invalidar);
  function config() {
    const grupos = [...el('grupos').children].map((r) => {
      const [nombre, relacion, tipo] = [...r.querySelectorAll('input,select')].map((e) => e.value);
      return { nombre, relacion, tipo };
    });
    return { ...Object.fromEntries(campos.map((k) => [k, el(k).value])), grupos };
  }
  function calcular() {
    try {
      const c = config();
      modelo = T.calcular(c);
      for (const id of ['a', 'b']) {
        const sel = el(id),
          prev = sel.selectedIndex;
        sel.replaceChildren(
          ...modelo.grupos.map(
            (g, i) => new Option(g.nombre + ' · ' + g.relacion.toFixed(2).replace('.', ','), i),
          ),
        );
        sel.selectedIndex =
          prev >= 0 && prev < modelo.grupos.length
            ? prev
            : id === 'b' && modelo.grupos.length > 1
              ? 1
              : 0;
      }
      const marcha = el('marcha'),
        prev = marcha.selectedIndex;
      marcha.replaceChildren(...modelo.filas.map((f) => new Option(f.marcha + '.ª', f.marcha)));
      marcha.selectedIndex = Math.min(prev >= 0 ? prev : 2, modelo.filas.length - 1);
      el('aviso').textContent = '';
      el('result').hidden = false;
      el('resumen').textContent =
        'Rodadura ' +
        (c.medida.trim() ? 'medida' : 'nominal') +
        ' · ' +
        modelo.metros.toFixed(4).replace('.', ',') +
        ' m. Comparación a ' +
        modelo.rpm +
        ' rpm y ' +
        modelo.par +
        ' Nm.';
      reset();
      pintar();
    } catch (e) {
      invalidar();
      el('aviso').textContent = e.message;
    }
  }
  function pintar() {
    if (!modelo) return;
    const [a, b] = ['a', 'b'].map((id) => Number(el(id).value));
    const ratio = modelo.grupos[b].relacion / modelo.grupos[a].relacion;
    const pct = (v) => (v > 1 ? '+' : '') + fmt(100 * (v - 1)) + ' %';
    el('delta').textContent =
      'B frente a A · ' +
      pct(ratio) +
      ' de multiplicación de par y ' +
      pct(1 / ratio) +
      ' de velocidad a iguales RPM.';
    const table = document.createElement('table');
    function fila(valores, tag) {
      const tr = table.insertRow();
      for (const v of valores) {
        const c = document.createElement(tag);
        c.textContent = v;
        tr.append(c);
      }
    }
    fila(
      ['Marcha', 'km/h A', 'km/h B', 'Nm A', 'Nm B', 'RPM a 100 A', 'RPM a 100 B', 'RPM al subir'],
      'th',
    );
    for (const f of modelo.filas) {
      const x = f.datos[a],
        y = f.datos[b];
      fila(
        [
          f.marcha + '.ª',
          fmt(x.kmh),
          fmt(y.kmh),
          fmt(x.nm),
          fmt(y.nm),
          Math.round(x.rpm100),
          Math.round(y.rpm100),
          f.siguiente ? Math.round(f.siguiente) : '—',
        ],
        'td',
      );
    }
    el('tabla').replaceChildren(table);
    const m = Number(el('marcha').value),
      par = el('eje').selectedIndex === 1;
    const datos = modelo.filas[m - 1].datos;
    const eje = par && serie ? serie.rpm : [0, modelo.rpm];
    const curvas = [a, b].map((i) =>
      eje.map((rpm, j) =>
        par
          ? (serie ? serie.par[j] : modelo.par) * datos[i].total * modelo.ef
          : (rpm * modelo.metros * 0.06) / datos[i].total,
      ),
    );
    el('fuente').textContent = par
      ? serie
        ? 'Curva proyectada · ' + serie.fuente + ' · ' + m + '.ª'
        : 'Par constante de ejemplo. Carga una curva de banco para variar el par con las RPM.'
      : 'Velocidad teórica en ' + m + '.ª';
    const svg = el('chart');
    svg.replaceChildren();
    function fig(tipo, attrs, text) {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tipo);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (text != null) e.textContent = text;
      svg.append(e);
    }
    const max = Math.max(1, ...curvas.flat()) * 1.05,
      x = (v) => 85 + ((v - eje[0]) * 680) / (eje.at(-1) - eje[0]),
      y = (v) => 265 - (240 * v) / max;
    for (let k = 0; k <= 5; k++) {
      const v = (max * k) / 5;
      fig('line', { x1: 85, x2: 765, y1: y(v), y2: y(v), stroke: '#3d5067' });
      fig('text', { x: 78, y: y(v) + 5, fill: '#b9cae0', 'text-anchor': 'end' }, fmt(v));
      fig(
        'text',
        { x: 85 + k * 136, y: 295, fill: '#b9cae0', 'text-anchor': 'middle' },
        Math.round(eje[0] + (k * (eje.at(-1) - eje[0])) / 5),
      );
    }
    curvas.forEach((v, i) =>
      fig('polyline', {
        points: v.map((n, j) => x(eje[j]) + ',' + y(n)).join(' '),
        fill: 'none',
        stroke: i ? '#ffcb78' : '#61e0ca',
        'stroke-width': 3,
      }),
    );
  }
  window.addEventListener('titan-curva', (e) => {
    serie = e.detail;
    pintar();
  });
  for (const k of ['a', 'b', 'eje', 'marcha'])
    el(k).onchange = () => {
      if (k === 'marcha') reset();
      pintar();
    };
  el('run').onclick = calcular;
  el('save').onclick = () => {
    const datos = config();
    try {
      T.calcular(datos);
    } catch (e) {
      el('aviso').textContent = e.message;
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ formato: 'titan-transmision/1', datos }, null, 2)], {
        type: 'application/json',
      }),
    );
    a.download = 'TITAN-transmision.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  el('load').onchange = async () => {
    try {
      const file = el('load').files[0];
      if (!file || file.size > 65536) throw Error();
      const { formato, datos } = JSON.parse(await file.text());
      if (
        formato !== 'titan-transmision/1' ||
        !campos.every((k) => typeof datos[k] === 'string' && datos[k].length < 200)
      )
        throw Error();
      T.calcular(datos);
      el('grupos').replaceChildren();
      for (const g of datos.grupos) grupo(g.nombre, g.relacion, g.tipo);
      for (const k of campos) el(k).value = datos[k];
      for (const k of ['a', 'b', 'marcha']) el(k).selectedIndex = -1;
      calcular();
    } catch {
      el('aviso').textContent = 'Configuración no válida. Se mantienen los valores anteriores.';
    }
  };
  el('file').onchange = reset;
  el('fijo').onchange = () => {
    rev++;
    el('estimacion').textContent = '';
  };
  el('detect').onclick = async () => {
    const actual = ++rev;
    try {
      const f = el('file').files[0];
      if (!f || f.size > 1048576) throw Error('Selecciona un registro de hasta 1 MiB.');
      const csv = await f.text();
      if (actual !== rev) return;
      const filas = TitanBanco.lecturasTransmision(csv);
      const r = T.estimar(filas, modelo, Number(el('marcha').value), el('fijo').checked);
      el('estimacion').textContent =
        fmt(r.valor) +
        ' estimado · ' +
        r.muestras +
        ' muestras. Coincidencias en ±3 % · ' +
        (r.compatibles.join(', ') || 'ninguna') +
        '. Verifica el grupo físicamente.';
    } catch (e) {
      el('estimacion').textContent = e.message;
    }
  };
  calcular();
  if (location.hash === '#transmision') document.getElementById('transmision').open = true;
})();
