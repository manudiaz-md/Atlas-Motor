'use strict';
(() => {
  const q = (id) => document.getElementById(id);
  const a = q('fw-ms43-a'),
    b = q('fw-ms43-b'),
    guardar = q('fw-ms43-guardar'),
    out = q('fw-ms43-resultados'),
    estado = q('fw-ms43-estado');
  let resumen = null,
    rev = 0;
  const e = (tag, t) => {
    const a = document.createElement(tag);
    if (t !== undefined) a.textContent = t;
    return a;
  };
  function reset() {
    rev++;
    out.replaceChildren();
    guardar.disabled = true;
    resumen = null;
    estado.textContent = '';
  }
  function mostrar(r, n) {
    const c = e('article');
    c.append(e('h3', n + ' · ' + (r.version || 'No identificado')));
    if (r.tipo)
      c.append(
        e('p', (r.familia ? r.familia + ' · ' : '') + r.tipo + ' (' + r.tamano / 1024 + ' KiB).'),
      );
    if (r.nombreXdf) {
      const p = e('p', 'XDF base: '),
        link = e('a', r.nombreXdf);
      link.href = r.enlaceXdf;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      p.append(link);
      c.append(p);
    }
    c.append(e('p', r.nota));
    out.append(c);
  }
  for (const x of [a, b]) x.addEventListener('change', reset);
  q('fw-ms43-leer').addEventListener('click', async () => {
    reset();
    const i = rev;
    const files = [a.files[0], b.files[0]];
    if (files.every((x) => !x)) {
      estado.textContent = 'Selecciona al menos un archivo BIN.';
      return;
    }
    const rr = await Promise.all(
      files.map(async (f) => {
        if (!f) return null;
        try {
          return await FirmwareMS43.leer(f);
        } catch (e) {
          return { estado: 'no_identificado', nota: e.message };
        }
      }),
    );
    if (i !== rev) return;
    const [serie, modificada] = rr;
    if (serie) mostrar(serie, 'Referencia');
    if (modificada) mostrar(modificada, 'Candidata');
    const situacion = FirmwareMS43.comparar(...rr);
    estado.textContent = situacion;
    resumen = {
      formato: 'titan-dme-identidad/1',
      referencia: serie,
      candidata: modificada,
      comparacion: situacion,
    };
    guardar.disabled = false;
  });
  guardar.addEventListener('click', () => {
    if (!resumen) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(resumen, null, 2)], { type: 'application/json' }),
    );
    const a = e('a');
    a.href = url;
    a.download = 'TITÁN - Versiones MS43.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
})();
