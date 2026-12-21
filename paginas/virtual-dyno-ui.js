'use strict';
(() => {
  const el = (id) => document.getElementById(id);
  const fmt = (x) => x.toLocaleString('es-ES', { maximumFractionDigits: 2 });
  const { evaluar, cabecera, ejemplo, mezclar, cv } = TitanDyno;
  let serie,
    controlId = 0;
  let modelo,
    revision = 0;
  function descargar(nombre, s) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff', s], { type: 'text/plain;charset=utf-8' }));
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  el('plantilla').onclick = () => descargar('TITAN-plantilla.csv', cabecera + '\n');
  el('ejemplo').onclick = () => descargar('TITAN-demostracion.csv', ejemplo());
  el('informe').onclick = () =>
    descargar(
      'TITAN-' + modelo.contexto[0] + '-informe.json',
      JSON.stringify(
        {
          ...modelo,
          metodo:
            'Interpolación lineal de par por niveles · v1. Solo análisis. No acredita seguridad ni causalidad.',
        },
        null,
        2,
      ),
    );
  function dibujar() {
    const { eje, grupos, simulaciones } = modelo;
    const n = Number(el('cursor').value);
    const j = grupos.findIndex((g) => g.nivel >= n);
    const medido = grupos[j].nivel === n;
    const punto = medido ? grupos[j] : { par: mezclar(grupos[j - 1], grupos[j], n) };
    window.dispatchEvent(
      new CustomEvent('titan-curva', {
        detail: {
          rpm: eje,
          par: punto.par,
          fuente:
            (modelo.contexto[0] === 'demo' ? 'Ejemplo ficticio' : 'Banco declarado') +
            ' · nivel ' +
            fmt(n) +
            (medido ? ' observado' : ' interpolado'),
        },
      }),
    );
    const potencia = el('magnitud').selectedIndex === 1;
    const valores = (g) => g.par.map((v, i) => (potencia ? cv(v, eje[i]) : v));
    const a = valores(grupos[0]),
      b = valores(punto);
    const max = Math.ceil(Math.max(...a, ...b) / 20) * 20;
    const svg = el('grafica');
    svg.replaceChildren();
    function fig(tipo, attrs, text) {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tipo);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (text != null) e.textContent = text;
      svg.append(e);
    }
    const x = (i) => 65 + (i * 720) / (eje.length - 1),
      y = (v) => 275 - (245 * v) / max;
    for (let k = 0; k <= 5; k++) {
      const i = Math.round(((eje.length - 1) * k) / 5),
        v = (max * k) / 5;
      fig('line', { x1: 65, x2: 785, y1: y(v), y2: y(v), stroke: '#3d5067' });
      fig('text', { x: 52, y: y(v) + 5, fill: '#b9cae0', 'text-anchor': 'end' }, fmt(v));
      fig('text', { x: x(i), y: 304, fill: '#b9cae0', 'text-anchor': 'middle' }, eje[i]);
    }
    for (const [serie, color] of [
      [a, '#bcc9db'],
      [b, '#61e0ca'],
    ])
      fig('polyline', {
        points: serie.map((v, i) => x(i) + ',' + y(v)).join(' '),
        fill: 'none',
        stroke: color,
        'stroke-width': 3,
      });
    el('nivel').textContent = fmt(n) + (medido ? ' · observado' : ' · interpolado');
    const p = Math.max(...b);
    el('picos').textContent =
      'Máximo en el tramo · ' +
      fmt(p) +
      (potencia ? ' CV' : ' Nm') +
      ' a ' +
      eje[b.indexOf(p)] +
      ' rpm.';
  }
  function iniciar() {
    controlId++;
    el('control').value = '';
    el('contraste').textContent = '';
    window.dispatchEvent(new CustomEvent('titan-curva', { detail: null }));
    modelo = null;
    el('resultado').hidden = true;
    el('estado').textContent = 'Leyendo…';
    return ++revision;
  }
  function cargar(csv) {
    try {
      modelo = evaluar(csv);
      serie = csv;
      el('validar').hidden = !modelo.simulaciones;
      const { contexto, eje, ensayos, simulaciones, faltas, grupos, candidatos } = modelo;
      el('estado').textContent =
        (contexto[0] === 'demo' ? 'DEMOSTRACIÓN FICTICIA' : 'Datos de banco declarados') +
        ' · ' +
        ensayos +
        ' pasadas · ' +
        simulaciones +
        ' escenarios interpolados';
      el('titulo').textContent =
        contexto.slice(1, 4).join(' · ') + ' · Marcha ' + contexto[4] + ' · ' + contexto[5];
      el('calidad').textContent =
        eje[0] +
        '–' +
        eje.at(-1) +
        ' rpm · ' +
        grupos.length +
        ' niveles. ' +
        (contexto.length > 6
          ? 'Marcha × grupo · ' +
            contexto[6] +
            ' × ' +
            contexto[7] +
            ' · Rodadura ' +
            contexto[8] +
            ' m. '
          : '') +
        faltas.join(' ');
      const cursor = el('cursor');
      cursor.max = grupos.at(-1).nivel || 1;
      cursor.disabled = !simulaciones;
      cursor.value = 0;
      const cards = el('candidatos');
      cards.replaceChildren();
      for (const c of candidatos) {
        const box = document.createElement('article');
        const h = document.createElement('h3');
        h.textContent = c.objetivo;
        const p = document.createElement('p');
        p.textContent = c.distingue
          ? 'Nivel ' +
            fmt(c.nivel) +
            ' · +' +
            fmt(c.mejora) +
            ' ' +
            c.unidad +
            ' frente a la referencia.'
          : 'Mantener referencia. Sin mejora distinguible.';
        const btn = document.createElement('button');
        btn.textContent = 'Ver curva';
        btn.onclick = () => {
          cursor.value = c.nivel;
          el('magnitud').selectedIndex = c.unidad === 'CV' ? 1 : 0;
          dibujar();
        };
        const small = document.createElement('small');
        small.textContent = 'Umbral exploratorio · ' + fmt(c.umbral) + ' ' + c.unidad;
        box.append(h, p, small, document.createElement('br'), btn);
        cards.append(box);
      }
      el('criterio').textContent = simulaciones
        ? 'Hipótesis de ensayo. El nivel es una posición en la serie documentada, no un ajuste de la ECU. Par en medias usa solo los puntos comunes entre 2.500 y 4.500 rpm.'
        : 'Solo referencia. Completa las condiciones antes de comparar.';
      dibujar();
      el('resultado').hidden = false;
    } catch (e) {
      el('estado').textContent = e.message;
    }
  }
  el('control').onchange = async () => {
    const actual = ++controlId,
      f = el('control').files[0];
    delete modelo.control;
    el('contraste').textContent = '';
    if (!f) return;
    try {
      if (f.size > 2000000) throw Error('Control demasiado grande.');
      const contenido = await f.text();
      if (controlId !== actual) return;
      const r = TitanDyno.validar(serie, contenido);
      modelo.control = r;
      el('contraste').textContent =
        'Error absoluto medio · ' +
        fmt(r.errorMedioNm) +
        ' Nm. Sesgo observado menos previsto · ' +
        fmt(r.sesgoNm) +
        ' Nm. Mayor desviación · ' +
        fmt(r.maximoNm) +
        ' Nm a ' +
        r.rpmMaximo +
        ' rpm. ' +
        r.fueraBanda +
        ' de ' +
        r.puntos +
        ' puntos fuera de la banda exploratoria. ' +
        (r.fueraBanda
          ? 'Revisa la serie antes de usar las hipótesis.'
          : 'Repite la validación. Un control no demuestra fiabilidad general.');
    } catch (e) {
      if (controlId === actual) el('contraste').textContent = e.message;
    }
  };
  el('cursor').oninput = dibujar;
  el('magnitud').onchange = dibujar;
  el('demo').onclick = () => {
    iniciar();
    el('archivo').value = '';
    cargar(ejemplo());
  };
  el('archivo').onchange = async () => {
    const actual = iniciar(),
      f = el('archivo').files[0];
    if (!f || f.size > 2000000) {
      el('estado').textContent = 'Selecciona un CSV de hasta 2 MB.';
      return;
    }
    try {
      const csv = await f.text();
      if (actual === revision) cargar(csv);
    } catch {
      if (actual === revision) el('estado').textContent = 'No se ha podido abrir el archivo.';
    }
  };
})();
