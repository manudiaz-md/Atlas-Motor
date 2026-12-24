'use strict';
/* Dibujos de una tabla de la centralita: relieve, curva y casillas con su valor. */
(() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const AHORA = '#1f6fc4',
    NUEVO = '#cf4f0c',
    TINTA = '#17181a',
    TENUE = '#5a5b5e',
    REJILLA = '#d9d8d5';
  const numero = (v, d = 1) =>
    typeof v === 'number'
      ? new Intl.NumberFormat('es-ES', { maximumFractionDigits: d }).format(v)
      : String(v ?? '');
  const mezclar = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  // Un solo tono, de claro a intenso; las diferencias, azul o rojo desde el gris.
  const BAJO = [255, 240, 224],
    ALTO = [196, 74, 0],
    GRIS = [238, 238, 236],
    MENOS = [31, 111, 196],
    MAS = [206, 55, 52];
  const escala = (v, a, z) => mezclar(BAJO, ALTO, z > a ? (v - a) / (z - a) : 0);
  const escalaDiferencia = (v, tope) =>
    mezclar(GRIS, v < 0 ? MENOS : MAS, tope ? Math.min(1, Math.abs(v) / tope) : 0);
  const css = (c) => 'rgb(' + c.join(',') + ')';
  const tintaSobre = (c) => (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] > 125 ? '#141414' : '#f5f5f5');
  const extremos = (filas) => {
    const v = filas.flat();
    return [Math.min(...v), Math.max(...v)];
  };
  const titulo = (e, otro) =>
    [e?.nombre || otro, e?.unidad]
      .filter(Boolean)
      .join(', ')
      .replace(/^./, (c) => c.toUpperCase());
  const ejeDe = (e, n) =>
    e?.valores?.length === n ? e.valores : Array.from({ length: n }, (_, i) => i + 1);
  // Los ejes de voltios o segundos necesitan decimales; los de vueltas, no.
  const cota = (eje) => {
    const n = eje.filter((v) => typeof v === 'number');
    const d = n.length && Math.max(...n) - Math.min(...n) < 20 ? 1 : 0;
    return (v) => numero(v, d);
  };
  const diferencia = (t) => t.valores.map((f, i) => f.map((v, j) => t.propuesta[i][j] - v));

  /* ---------- Casillas ---------- */
  function casillas(t, modo, { editar, texto } = {}) {
    const z =
      modo === 'diferencia' ? diferencia(t) : modo === 'propuesta' ? t.propuesta : t.valores;
    const [a, b] = extremos(z);
    const tope = Math.max(Math.abs(a), Math.abs(b));
    const x = ejeDe(t.columnas, z[0].length),
      y = ejeDe(t.filas, z.length);
    const tabla = document.createElement('table');
    tabla.className = 'mapa-casillas';
    const cab = tabla.createTHead().insertRow();
    const esquina = document.createElement('th');
    esquina.textContent = [titulo(t.filas, ''), titulo(t.columnas, '')].filter(Boolean).join(' / ');
    cab.append(esquina);
    for (const v of x) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = cota(x)(v);
      cab.append(th);
    }
    const cuerpo = tabla.createTBody();
    z.forEach((fila, i) => {
      const tr = cuerpo.insertRow(),
        th = document.createElement('th');
      th.scope = 'row';
      th.textContent = cota(y)(y[i]);
      tr.append(th);
      fila.forEach((v, j) => {
        const td = tr.insertCell(),
          c = modo === 'diferencia' ? escalaDiferencia(v, tope) : escala(v, a, b);
        td.style.background = css(c);
        td.style.color = tintaSobre(c);
        td.textContent =
          (modo === 'diferencia' && v > 0 ? '+' : '') + numero(v, t.paso < 0.05 ? 2 : 1);
        if (t.propuesta && t.propuesta[i][j] !== t.valores[i][j]) td.classList.add('cambia');
        td.title = texto(i, j);
        if (editar) {
          td.tabIndex = 0;
          const abrir = () => editar(i, j, td);
          td.addEventListener('dblclick', abrir);
          td.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target === td) abrir();
          });
        }
      });
    });
    return tabla;
  }

  /* ---------- Relieve ---------- */
  function relieve(lienzo, t, modo, giro) {
    const z =
      modo === 'diferencia' ? diferencia(t) : modo === 'propuesta' ? t.propuesta : t.valores;
    const ancho = lienzo.clientWidth || 640,
      alto = lienzo.clientHeight || 380,
      dpr = globalThis.devicePixelRatio || 1;
    lienzo.width = ancho * dpr;
    lienzo.height = alto * dpr;
    const g = lienzo.getContext('2d');
    g.scale(dpr, dpr);
    g.clearRect(0, 0, ancho, alto);
    const filas = z.length,
      cols = z[0].length;
    // La misma escala antes y después: si no, un cambio pequeño parecería un mapa distinto.
    const [a, b] =
      modo === 'diferencia' || !t.propuesta
        ? extremos(z)
        : extremos([...t.valores, ...t.propuesta]);
    const tope = Math.max(Math.abs(a), Math.abs(b));
    const seno = Math.sin(giro.vuelta),
      coseno = Math.cos(giro.vuelta),
      lado = Math.min(
        ancho * 0.66,
        (alto * 0.5 - 34) / (0.71 * Math.sin(giro.altura) + 0.23 * Math.cos(giro.altura)),
      );
    const punto = (i, j, v) => {
      const px = j / (cols - 1) - 0.5,
        py = i / (filas - 1) - 0.5,
        h = b > a ? (v - a) / (b - a) - 0.5 : 0;
      const rx = px * coseno - py * seno,
        ry = px * seno + py * coseno;
      return [
        ancho / 2 + rx * lado,
        alto * 0.48 + ry * lado * Math.sin(giro.altura) - h * lado * 0.46 * Math.cos(giro.altura),
        ry,
      ];
    };
    const caras = [];
    for (let i = 0; i < filas - 1; i++)
      for (let j = 0; j < cols - 1; j++) {
        const p = [
          punto(i, j, z[i][j]),
          punto(i, j + 1, z[i][j + 1]),
          punto(i + 1, j + 1, z[i + 1][j + 1]),
          punto(i + 1, j, z[i + 1][j]),
        ];
        const v = (z[i][j] + z[i][j + 1] + z[i + 1][j + 1] + z[i + 1][j]) / 4;
        caras.push({ p, v, fondo: (p[0][2] + p[2][2]) / 2 });
      }
    g.strokeStyle = REJILLA;
    g.lineWidth = 1;
    const suelo = [
      punto(0, 0, a),
      punto(0, cols - 1, a),
      punto(filas - 1, cols - 1, a),
      punto(filas - 1, 0, a),
    ];
    g.beginPath();
    suelo.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.stroke();
    caras.sort((p, q) => p.fondo - q.fondo);
    for (const c of caras) {
      g.beginPath();
      c.p.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
      g.fillStyle = css(modo === 'diferencia' ? escalaDiferencia(c.v, tope) : escala(c.v, a, b));
      g.fill();
      g.strokeStyle = 'rgba(60,40,25,.35)';
      g.stroke();
    }
    // Cada eje se rotula en el borde que queda delante.
    g.fillStyle = TENUE;
    g.font = '12px system-ui, sans-serif';
    g.textAlign = 'center';
    const x = ejeDe(t.columnas, cols),
      y = ejeDe(t.filas, filas);
    const delante = (p, q) => (p[2] > q[2] ? p : q);
    const rotulo = (texto, p) => {
      const dx = p[0] - ancho / 2,
        largo = g.measureText(texto).width / 2 + 4;
      g.fillText(
        texto,
        Math.min(ancho - largo, Math.max(largo, p[0] + Math.sign(dx) * 16)),
        Math.min(alto - 6, p[1] + 18),
      );
    };
    const filaDelante =
      punto(0, 0, a)[2] + punto(0, cols - 1, a)[2] >
      punto(filas - 1, 0, a)[2] + punto(filas - 1, cols - 1, a)[2]
        ? 0
        : filas - 1;
    const colDelante =
      punto(0, 0, a)[2] + punto(filas - 1, 0, a)[2] >
      punto(0, cols - 1, a)[2] + punto(filas - 1, cols - 1, a)[2]
        ? 0
        : cols - 1;
    for (const j of [0, Math.floor(cols / 2), cols - 1])
      if (j !== colDelante) rotulo(cota(x)(x[j]), punto(filaDelante, j, a));
    for (const i of [0, Math.floor(filas / 2), filas - 1])
      if (i !== filaDelante) rotulo(cota(y)(y[i]), punto(i, colDelante, a));
    const esquina = delante(punto(filaDelante, colDelante, a), punto(filaDelante, colDelante, a));
    rotulo(cota(x)(x[colDelante]) + ' / ' + cota(y)(y[filaDelante]), esquina);
  }

  /* ---------- Curva ---------- */
  function curva(t, corte) {
    const dos = t.valores.length > 1 && t.valores[0].length > 1;
    const dePie = t.valores.length > 1;
    const eje = dePie ? t.filas : t.columnas;
    const serie = (z) => (dePie ? z.map((f) => f[dos ? corte : 0]) : z[0]);
    const antes = serie(t.valores),
      despues = t.propuesta ? serie(t.propuesta) : null;
    const x = ejeDe(eje, antes.length).map((v, i) => (typeof v === 'number' ? v : i));
    const W = 720,
      H = 340,
      M = { i: 58, d: 20, a: 16, b: 46 };
    const todos = [...t.valores.flat(), ...(t.propuesta?.flat() ?? [])];
    let a = Math.min(...todos),
      b = Math.max(...todos);
    if (a === b) ((a -= 1), (b += 1));
    const px = (v) => M.i + ((v - x[0]) / (x.at(-1) - x[0] || 1)) * (W - M.i - M.d);
    const py = (v) => H - M.b - ((v - a) / (b - a)) * (H - M.a - M.b);
    const crear = (n, atr, texto) => {
      const e = document.createElementNS(SVG, n);
      for (const [k, v] of Object.entries(atr)) e.setAttribute(k, v);
      if (texto !== undefined) e.textContent = texto;
      return e;
    };
    const svg = crear('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      role: 'img',
      class: 'mapa-curva',
      'aria-label': t.titulo + '. Los valores están en la tabla de casillas.',
    });
    for (let k = 0; k <= 4; k++) {
      const v = a + ((b - a) * k) / 4;
      svg.append(
        crear('line', { x1: M.i, x2: W - M.d, y1: py(v), y2: py(v), stroke: REJILLA }),
        crear(
          'text',
          { x: M.i - 8, y: py(v) + 4, 'text-anchor': 'end' },
          numero(v, b - a < 5 ? 2 : 0),
        ),
      );
    }
    let ultimo = -99;
    x.forEach((v) => {
      if (px(v) - ultimo < 52) return;
      ultimo = px(v);
      svg.append(crear('text', { x: px(v), y: H - M.b + 18, 'text-anchor': 'middle' }, cota(x)(v)));
    });
    svg.append(
      crear('text', { x: (M.i + W - M.d) / 2, y: H - 6, 'text-anchor': 'middle' }, titulo(eje, '')),
    );
    const linea = (v, color) =>
      crear('polyline', {
        points: v.map((n, i) => px(x[i]) + ',' + py(n)).join(' '),
        fill: 'none',
        stroke: color,
        'stroke-width': 2,
        'stroke-linejoin': 'round',
      });
    svg.append(linea(antes, AHORA));
    if (despues) svg.append(linea(despues, NUEVO));
    const guia = crear('line', {
        y1: M.a,
        y2: H - M.b,
        stroke: TINTA,
        'stroke-opacity': 0.5,
        visibility: 'hidden',
      }),
      marcas = [antes, despues].filter(Boolean).map((_, k) =>
        crear('circle', {
          r: 4.5,
          fill: k ? NUEVO : AHORA,
          stroke: '#ffffff',
          'stroke-width': 2,
          visibility: 'hidden',
        }),
      );
    svg.append(guia, ...marcas);
    const lectura = document.createElement('p');
    lectura.className = 'muted';
    const reposo = 'Pasa el ratón por la curva para ver los valores.';
    lectura.textContent = reposo;
    const mostrar = (visible) =>
      [guia, ...marcas].forEach((e) => e.setAttribute('visibility', visible));
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect(),
        en = ((e.clientX - r.left) / r.width) * W;
      let i = 0;
      x.forEach((v, k) => Math.abs(px(v) - en) < Math.abs(px(x[i]) - en) && (i = k));
      guia.setAttribute('x1', px(x[i]));
      guia.setAttribute('x2', px(x[i]));
      [antes, despues].filter(Boolean).forEach((s, k) => {
        marcas[k].setAttribute('cx', px(x[i]));
        marcas[k].setAttribute('cy', py(s[i]));
      });
      mostrar('visible');
      lectura.textContent =
        cota(x)(x[i]) +
        ' ' +
        (eje?.unidad || '') +
        ' · ahora ' +
        numero(antes[i], 2) +
        (despues ? ' · propuesta ' + numero(despues[i], 2) : '') +
        ' ' +
        t.unidad;
    });
    svg.addEventListener('pointerleave', () => {
      mostrar('hidden');
      lectura.textContent = reposo;
    });
    const caja = document.createElement('div');
    if (despues) {
      const leyenda = document.createElement('p');
      leyenda.className = 'mapa-leyenda';
      for (const [color, texto] of [
        [AHORA, 'Ahora'],
        [NUEVO, 'Propuesta'],
      ]) {
        const e = document.createElement('span');
        e.style.setProperty('--color', color);
        e.textContent = texto;
        leyenda.append(e);
      }
      caja.append(leyenda);
    }
    caja.append(svg, lectura);
    return caja;
  }
  globalThis.titanGrafica = { casillas, relieve, curva, numero, ejeDe, titulo };
})();
