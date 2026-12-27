'use strict';
(() => {
  const modelo = globalThis.TitanRegistro;
  const by = (id) => document.getElementById(id);
  const items = new Map(modelo.escenarios.map(({ id }) => [id, modelo.ejemplo(id)]));
  const formato = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
  const seg = (ms) => formato.format(ms / 1000) + ' s';
  const lados = ['a', 'b'];
  const rango = (lado) => [Number(by('inicio-' + lado).value), Number(by('fin-' + lado).value)];
  const registro = (lado) => items.get(by('registro-' + lado).value);
  let simulando = null;
  let almacen = null;
  let tick = null;

  function select(select, registros, valor) {
    select.replaceChildren(...registros.map(([id, nombre]) => new Option(nombre, id)));
    select.value = valor;
  }
  function cargarOpciones(a = 'estable', b = 'escalon') {
    const registros = [...items].map(([id, traza]) => [id, traza.nombre]);
    select(by('registro-a'), registros, a);
    select(by('registro-b'), registros, b);
  }
  function prepararRango(lado) {
    const max = registro(lado).filas.length - 1;
    for (const [id, valor] of [
      ['inicio', 0],
      ['fin', max],
    ]) {
      const campo = by(id + '-' + lado);
      campo.min = 0;
      campo.max = max;
      campo.value = valor;
    }
  }
  function svg(tag, atributos = {}, texto = '') {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
    if (texto) el.textContent = texto;
    return el;
  }
  function graficar(filas, canal) {
    const ancho = 860,
      alto = 240,
      izq = 69,
      der = 20,
      arriba = 14,
      abajo = 41;
    const [, nombre, , unidad] = canal;
    const modeloSvg = svg('svg', {
      viewBox: '0 0 ' + ancho + ' ' + alto,
      role: 'img',
      'aria-label': 'Comparación A y B de ' + nombre + ' en ' + unidad,
    });
    const vals = filas.flatMap((xs) => xs.map((x) => x[canal[0]]).filter(Number.isFinite));
    if (!vals.length) {
      by('grafica').replaceChildren(modeloSvg);
      return;
    }
    const minVal = Math.min(...vals),
      maxVal = Math.max(...vals);
    const margen = (maxVal - minVal || Math.max(1, Math.abs(minVal) / 10)) * 0.12;
    const min = minVal - margen,
      max = maxVal + margen;
    const tope = Math.max(250, ...filas.map((xs) => xs.at(-1).t - xs[0].t));
    const x = (t) => izq + (t / tope) * (ancho - izq - der);
    const y = (v) => arriba + ((max - v) / (max - min)) * (alto - arriba - abajo);
    for (let i = 0; i < 5; i++) {
      const n = min + ((max - min) * i) / 4;
      modeloSvg.append(
        svg('line', { x1: izq, y1: y(n), x2: ancho - der, y2: y(n), stroke: '#d6e0e9' }),
      );
      modeloSvg.append(
        svg(
          'text',
          { x: izq - 8, y: y(n) + 5, fill: '#354b64', 'text-anchor': 'end', 'font-size': 14 },
          formato.format(n),
        ),
      );
      const t = (tope * i) / 4;
      modeloSvg.append(
        svg(
          'text',
          {
            x: x(t),
            y: alto - 14,
            fill: '#354b64',
            'text-anchor': i === 4 ? 'end' : i === 0 ? 'start' : 'middle',
            'font-size': 14,
          },
          seg(t),
        ),
      );
    }
    for (const [i, xs] of filas.entries()) {
      const color = i === 0 ? '#17618f' : '#a74414';
      const p = xs.map((f) => x(f.t - xs[0].t) + ',' + y(f[canal[0]]));
      if (p.length === 1) {
        const [cx, cy] = p[0].split(',');
        modeloSvg.append(svg('circle', { cx, cy, r: 4, fill: color }));
      } else {
        const atributos = { points: p.join(' '), fill: 'none', stroke: color, 'stroke-width': 3 };
        if (i === 1) atributos['stroke-dasharray'] = '8 5';
        modeloSvg.append(svg('polyline', atributos));
      }
    }
    by('grafica').replaceChildren(modeloSvg);
  }
  function dibujar() {
    const canal = modelo.canales.find(([id]) => id === by('canal').value);
    const filas = lados.map((lado) => {
      const r = registro(lado);
      const [desde, hasta] = rango(lado);
      by('inicio-' + lado + '-texto').textContent = seg(r.filas[desde].t);
      by('fin-' + lado + '-texto').textContent = seg(r.filas[hasta].t);
      const xs = modelo.tramo(r, desde, hasta);
      by('segmento-' + lado).textContent =
        xs.length +
        ' muestras · ' +
        seg(xs.at(-1).t - xs[0].t) +
        ' de duración.' +
        (r.archivo ? ' SIMULADO · ' + r.archivo : '');
      return xs;
    });
    graficar(filas, canal);
    by('estadisticas').replaceChildren(
      ...filas.map((f, i) => {
        const tr = document.createElement('tr');
        const stat = modelo.estadistica(f, canal[0]);
        const valores = stat
          ? [stat.min, stat.media, stat.max].map((n) => formato.format(n) + ' ' + canal[3])
          : ['Sin dato', 'Sin dato', 'Sin dato'];
        for (const val of [i === 0 ? 'A' : 'B', ...valores]) {
          const td = document.createElement('td');
          td.textContent = val;
          tr.append(td);
        }
        return tr;
      }),
    );
  }
  function incorporar(r) {
    if (r.origen !== 'SIMULADO') throw Error('Origen de ejemplo no válido.');
    items.set(r.id, { ...r, origen: 'simulado', nombre: 'Grabación · ' + r.nombre + ' · ' + r.id });
  }
  globalThis.conectarRegistro = async (api) => {
    by('grabar').disabled = true;
    try {
      almacen = api;
      const { registros, danadas } = await api.listar();
      registros.forEach(incorporar);
      cargarOpciones(registros[0]?.id);
      for (const lado of lados) prepararRango(lado);
      dibujar();
      by('registro-estado').textContent = danadas
        ? 'Grabaciones dañadas o no legibles: ' + danadas
        : registros.length
          ? 'Grabaciones simuladas recuperadas: ' + registros.length
          : '';
    } catch (e) {
      by('registro-estado').textContent = 'No se pudieron recuperar las grabaciones. ' + e.message;
    } finally {
      by('grabar').disabled = false;
    }
  };
  async function guardarGrabacion() {
    if (!simulando) return;
    clearInterval(tick);
    const [traza, cant] = simulando;
    simulando = null;
    by('detener').disabled = true;
    const anterior = by('registro-b').value;
    try {
      const r = almacen
        ? await almacen.guardar(traza.id, cant)
        : {
            ...traza,
            id: 'temporal-' + Date.now(),
            origen: 'SIMULADO',
            filas: traza.filas.slice(0, cant),
          };
      incorporar(r);
      cargarOpciones(r.id, anterior);
      for (const lado of lados) prepararRango(lado);
      dibujar();
      by('registro-estado').textContent = r.archivo
        ? 'Grabación simulada guardada · ' + cant + ' muestras · ' + r.archivo
        : 'Solo en esta página. Abre el registro desde TITÁN para guardar.';
    } catch (e) {
      by('registro-estado').textContent = 'No se guardó la grabación. ' + e.message;
    } finally {
      by('grabar').disabled = false;
    }
  }
  by('grabar').addEventListener('click', () => {
    const traza = modelo.ejemplo(by('grabar-escenario').value);
    simulando = [traza, 1];
    by('grabar').disabled = true;
    by('detener').disabled = false;
    by('registro-estado').textContent = 'Grabando datos de ejemplo a velocidad acelerada…';
    tick = setInterval(() => {
      simulando[1] = Math.min(traza.filas.length, simulando[1] + 4);
      if (simulando[1] === traza.filas.length) guardarGrabacion();
    }, 85);
  });
  by('detener').addEventListener('click', guardarGrabacion);
  for (const lado of lados) {
    by('registro-' + lado).addEventListener('change', () => {
      prepararRango(lado);
      dibujar();
    });
    for (const id of ['inicio', 'fin']) {
      by(id + '-' + lado).addEventListener('input', () => {
        const [a, b] = rango(lado);
        if (a > b)
          by((id === 'inicio' ? 'fin' : 'inicio') + '-' + lado).value = id === 'inicio' ? a : b;
        dibujar();
      });
    }
    by('csv-' + lado).addEventListener('click', () => {
      const archivo = 'TITAN Registro simulado ' + lado.toUpperCase() + '.csv';
      const data = modelo.csvRomRaider(registro(lado), ...rango(lado));
      const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = archivo;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      by('registro-estado').textContent =
        'CSV del tramo ' + lado.toUpperCase() + ' preparado para descargar.';
    });
  }
  if (location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname))
    by('volver-panel').hidden = false;
  select(
    by('canal'),
    modelo.canales.map(([id, nombre, , unidad]) => [id, nombre + ' (' + unidad + ')']),
    'rpm',
  );
  by('canal').addEventListener('change', dibujar);
  cargarOpciones();
  for (const lado of lados) prepararRango(lado);
  dibujar();
})();
