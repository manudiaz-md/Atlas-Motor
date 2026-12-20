'use strict';
(() => {
  const q = (id) => document.getElementById(id);
  const input = q('testo-archivo'),
    tipo = q('testo-tipo'),
    out = q('testo-salida'),
    estado = q('testo-estado'),
    save = q('testo-guardar');
  const n = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 });
  const e = (tag, t) => {
    const a = document.createElement(tag);
    if (t !== undefined) a.textContent = t;
    return a;
  };
  let rev = 0,
    informe = null;
  function reset() {
    rev++;
    out.replaceChildren();
    estado.textContent = '';
    informe = null;
    save.disabled = true;
  }
  function tabla(det, rows) {
    const sc = e('div');
    sc.className = 'tabla-scroll';
    sc.tabIndex = 0;
    const t = e('table');
    t.createCaption().textContent = 'Primeras ' + rows.length + ' parejas de muestras';
    const h = t.createTHead().insertRow();
    ['Tiempo (s)', 'RPM', 'Posición real', 'Consigna', 'Error (°CRK)'].forEach((x) => {
      const th = e('th', x);
      th.scope = 'col';
      h.append(th);
    });
    const b = t.createTBody();
    rows.forEach((x) => {
      const row = b.insertRow();
      [x.t, x.rpm, x.actual, x.consigna, x.error].forEach(
        (y) => (row.insertCell().textContent = n.format(y)),
      );
    });
    sc.append(t);
    det.append(sc);
  }
  function presentar(raw, fuente, clase) {
    const x = Testo.importar(raw),
      r = Testo.evaluar(x);
    if (raw.replace(/\r\n/g, '\n').trim() === demoTesto.trim()) clase = 'simulado';
    informe = { ...x, fuente, clase, resumen: r };
    const et = {
      simulado: 'Muestra simulada',
      real: 'Clasificado como real por el usuario',
      sin_clasificar: 'Origen sin clasificar',
    };
    estado.textContent =
      et[clase] +
      ' · ' +
      x.canales.length +
      ' canales, ' +
      r.n +
      ' muestras · ' +
      n.format(r.segundos) +
      ' s.';
    out.append(
      e('p', 'Régimen registrado: ' + n.format(r.rpmMin) + '–' + n.format(r.rpmMax) + ' rpm.'),
    );
    if (r.saltos.length)
      out.append(
        e('p', r.saltos.length + ' pausas superiores a 0,5 s: no se rellenan por interpolación.'),
      );
    if (x.omitidas.length)
      out.append(e('p', x.omitidas.length + ' columnas no reconocidas; no se han usado.'));
    for (const [k, titulo] of [
      ['admision', 'Admisión'],
      ['escape', 'Escape'],
    ]) {
      const a = r[k],
        card = e('article');
      card.append(e('h3', 'VANOS · ' + titulo));
      if (!a.pares)
        card.append(
          e('p', 'Sin parejas válidas de posición real y consigna. No se calcula desviación.'),
        );
      else {
        card.append(
          e(
            'p',
            a.pares +
              '/' +
              r.n +
              ' parejas · raíz del error cuadrático medio (RMSE): ' +
              n.format(a.rmse) +
              ' °CRK · error absoluto medio: ' +
              n.format(a.mae) +
              ' °CRK.',
          ),
        );
        card.append(
          e(
            'p',
            'Mayor desviación: ' +
              n.format(Math.abs(a.pico.error)) +
              ' °CRK a los ' +
              n.format(a.pico.t) +
              ' s (' +
              n.format(a.pico.rpm) +
              ' rpm).',
          ),
        );
        const d = e('details');
        d.append(e('summary', 'Ver posición, consigna y diferencia'));
        tabla(d, a.series.slice(0, 100));
        card.append(d);
      }
      out.append(card);
    }
    out.append(e('p', r.limite));
    save.disabled = false;
  }
  input.addEventListener('change', reset);
  tipo.addEventListener('change', reset);
  q('testo-demo').addEventListener('click', () => {
    input.value = '';
    reset();
    presentar(demoTesto, 'Muestra simulada, Excel MS43 v2', 'simulado');
  });
  q('testo-importar').addEventListener('click', async () => {
    reset();
    const i = rev;
    try {
      const a = input.files[0];
      if (!a) throw Error('Selecciona un archivo CSV.');
      if (a.size > 1048576) throw Error('CSV demasiado grande. Límite: 1 MiB.');
      const raw = await a.text();
      if (i === rev) presentar(raw, a.name, tipo.value);
    } catch (err) {
      if (i === rev) estado.textContent = err.message;
    }
  });
  save.addEventListener('click', () => {
    if (!informe) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(informe, null, 2)], { type: 'application/json' }),
    );
    const a = e('a');
    a.href = url;
    a.download = 'TITÁN - Informe TestO.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
})();
