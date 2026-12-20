'use strict';
(() => {
  const q = (id) => document.getElementById(id);
  const a = q('binmap-a'),
    b = q('binmap-b'),
    d = q('binmap-xdf'),
    btn = q('binmap-leer'),
    out = q('binmap-res'),
    status = q('binmap-estado');
  const save = [q('binmap-plantilla-a'), q('binmap-plantilla-b')];
  const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 });
  let data = null,
    rev = 0;
  function reset() {
    rev++;
    data = null;
    out.replaceChildren();
    status.textContent = '';
    save.forEach((x) => (x.disabled = true));
  }
  function tag(t, s) {
    const e = document.createElement(t);
    e.textContent = s;
    return e;
  }
  function plantilla(n, r) {
    const sha = n ? r.shaDespues : r.shaAntes;
    return {
      formato: 'titan-mapas/1',
      datos: 'real',
      vehiculo: 'Identificador local por completar',
      centralita: 'Siemens MS43',
      firmware: r.firmware,
      calibracion: (n ? 'Candidata ' : 'Referencia ') + sha,
      origenTabla: 'BIN de 512 KiB; SHA256 ' + sha,
      origenRegistro: 'Sin captura asociada',
      unidadCarga: r.unidadCarga,
      estado: 'no_comprobado',
      condiciones: {
        protocolo: 'No comprobado',
        combustible: 'No comprobado',
        marcha: 'No comprobado',
        temperatura: 'No comprobado',
        hardware: 'No comprobado',
        adquisicion: 'No comprobado',
      },
      mapas: n ? r.despues : r.antes,
      muestras: [],
    };
  }
  function descargar(n) {
    if (!data) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(plantilla(n, data), null, 2)], { type: 'application/json' }),
    );
    const a = tag('a', '');
    a.href = url;
    a.download = n ? 'TITÁN - Mapas BIN candidata.json' : 'TITÁN - Mapas BIN referencia.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function cambioTabla(m) {
    if (!m.celdas?.length) return;
    const d = tag('details', ''),
      wrap = tag('div', ''),
      table = tag('table', '');
    wrap.className = 'tabla-scroll';
    wrap.tabIndex = 0;
    d.append(tag('summary', 'Ver ' + m.celdas.length + ' puntos modificados'));
    table.createCaption().textContent = 'Diferencias en ' + m.unidad;
    const h = table.createTHead().insertRow();
    for (const label of ['RPM', 'Carga (mg/stk)', 'Antes', 'Después', 'Δ']) {
      const th = tag('th', label);
      th.scope = 'col';
      h.append(th);
    }
    const rows = table.createTBody();
    for (const c of m.celdas) {
      const tr = rows.insertRow();
      for (const v of [c.rpm, c.carga, c.antes, c.despues, c.delta])
        tr.insertCell().textContent = nf.format(v);
    }
    wrap.append(table);
    d.append(wrap);
    out.append(d);
  }
  const reglas = {
    Encendido:
      'Contrastar avance real, temperatura y correcciones por detonación. Un cambio de avance no acredita una mejora.',
    Mezcla:
      'La tabla es tiempo de inyección nominal, no lambda. Contrastar medición por banco y correcciones de combustible; no confundir cambio de duración con cambio de mezcla medido.',
    VANOS:
      'Contrastar posición solicitada y posición real del árbol correspondiente. No interpretar un desvío de seguimiento como una mejora de calibración.',
  };
  function render(r) {
    const ev = Mapas.evaluar(
      Mapas.leer(JSON.stringify(plantilla(0, r))),
      Mapas.leer(JSON.stringify(plantilla(1, r))),
    );
    status.textContent =
      'MS430069: ' +
      ev.mapas.length +
      ' tablas leídas de ambos BIN. Comparación de tablas, sin registros asociados.';
    if (r.shaAntes === r.shaDespues)
      out.append(tag('p', 'Los dos archivos son idénticos según SHA-256.'));
    for (let i = 0; i < ev.mapas.length; i++) {
      const m = ev.mapas[i],
        base = r.antes[i];
      out.append(
        tag('h3', m.tipo + ' · ' + m.id),
        tag('p', base.rpm.length + ' × ' + base.carga.length + ' puntos. ' + m.veredicto),
        tag('p', reglas[m.tipo]),
      );
      cambioTabla(m);
    }
    save.forEach((x) => (x.disabled = false));
  }
  for (const input of [a, b, d]) input.addEventListener('change', reset);
  save.forEach((v, n) => v.addEventListener('click', () => descargar(n)));
  btn.addEventListener('click', async () => {
    reset();
    const i = rev;
    try {
      const fa = a.files[0],
        fb = b.files[0],
        fd = d.files[0];
      if (!fa || !fb || !fd) throw Error('Selecciona dos BIN completos y su definición XDF.');
      if (fa.size !== 524288 || fb.size !== 524288 || fd.size > 4194304)
        throw Error('Tamaño no admitido. BIN completos de 512 KiB y XDF hasta 4 MiB.');
      status.textContent = 'Verificando código y definición…';
      const r = await BinMapas.comparar(
        ...(await Promise.all([fd.arrayBuffer(), fa.arrayBuffer(), fb.arrayBuffer()])),
      );
      if (i !== rev) return;
      render(r);
      data = r;
    } catch (e) {
      if (i === rev) {
        status.textContent = e.message || 'Lectura no disponible.';
        save.forEach((x) => (x.disabled = true));
      }
    }
  });
})();
