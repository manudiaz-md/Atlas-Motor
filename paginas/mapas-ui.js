'use strict';
(() => {
  const q = (id) => document.getElementById(id);
  const a = q('mapas-antes'),
    b = q('mapas-despues'),
    out = q('mapas-resultado'),
    estado = q('mapas-estado');
  const descargar = q('mapas-descargar'),
    comparar = q('mapas-comparar'),
    demo = q('mapas-demo');
  const guardar = q('mapas-guardar'),
    abrir = q('mapas-abrir');
  let reporte = null,
    sesion = null,
    revision = 0;
  const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 8 });
  const fmt = (v) => nf.format(v);
  function nodo(tag, t) {
    const p = document.createElement(tag);
    p.textContent = t;
    return p;
  }
  function limpiar() {
    revision++;
    reporte = null;
    sesion = null;
    descargar.disabled = true;
    guardar.disabled = true;
    out.replaceChildren();
    estado.textContent = '';
  }
  function tabla(parent, caption, titulos, filas) {
    const sc = document.createElement('div');
    sc.className = 'tabla-scroll';
    sc.tabIndex = 0;
    const t = document.createElement('table'),
      head = t.createTHead().insertRow(),
      body = t.createTBody();
    t.createCaption().textContent = caption;
    for (const i of titulos) {
      const th = nodo('th', i);
      th.scope = 'col';
      head.append(th);
    }
    for (const fila of filas) {
      const row = body.insertRow();
      for (const dato of fila) row.insertCell().textContent = dato;
    }
    sc.append(t);
    parent.append(sc);
  }
  function presentar(a, b) {
    reporte = Mapas.evaluar(Mapas.leer(a), Mapas.leer(b));
    sesion = [a, b];
    const r = reporte;
    estado.textContent =
      (r.datos === 'ficticio' ? 'Ejemplo ficticio · ' : 'Datos declarados reales · ') +
      r.estado +
      '.';
    out.append(
      nodo(
        'p',
        r.referencia.calibracion +
          ' → ' +
          r.candidata.calibracion +
          ' · ' +
          r.centralita +
          ' / ' +
          r.firmware,
      ),
    );
    out.append(
      nodo(
        'p',
        'Registros: ' + r.referencia.origenRegistro + ' / ' + r.candidata.origenRegistro + '.',
      ),
    );
    if (r.condicionesDistintas.length)
      out.append(nodo('p', 'Condiciones distintas: ' + r.condicionesDistintas.join(', ') + '.'));
    for (const m of r.mapas) {
      const se = document.createElement('article');
      se.append(
        nodo('h3', m.tipo + ' · ' + m.id),
        nodo('p', m.veredicto),
        nodo('p', 'Siguiente paso: ' + m.siguientePaso),
      );
      if (m.celdas?.length) {
        se.append(
          nodo(
            'p',
            m.celdas.length +
              ' puntos de tabla modificados · ' +
              m.cobertura +
              '/' +
              m.totalZonas +
              ' zonas con señal comparable.',
          ),
        );
        const d = document.createElement('details');
        d.append(nodo('summary', 'Ver cambios de tabla'));
        tabla(
          d,
          'Cambio por punto (' + m.unidad + ')',
          ['RPM', 'Carga (' + r.unidadCarga + ')', 'Antes', 'Después', 'Δ'],
          m.celdas.map((c) => [
            fmt(c.rpm),
            fmt(c.carga),
            fmt(c.antes),
            fmt(c.despues),
            fmt(c.delta),
          ]),
        );
        se.append(d);
      }
      if (m.zonas?.length) {
        const d = document.createElement('details');
        d.append(nodo('summary', 'Ver evidencia y cobertura'));
        tabla(
          d,
          m.senal + ' (' + m.unidadSenal + '), mediana antes y después',
          ['RPM', 'Carga (' + r.unidadCarga + ')', 'Muestras A / B', 'Antes', 'Después', 'Δ'],
          m.zonas.map((z) => [
            z.rpm.map(fmt).join(' a '),
            z.carga.map(fmt).join(' a '),
            z.nAntes + ' / ' + z.nDespues,
            ...(Object.hasOwn(z, 'delta')
              ? [fmt(z.medianaAntes), fmt(z.medianaDespues), fmt(z.delta)]
              : ['—', '—', 'Sin cobertura']),
          ]),
        );
        se.append(d);
      }
      out.append(se);
    }
    out.append(nodo('p', r.limite));
    descargar.disabled = false;
    guardar.disabled = false;
  }
  function error(e) {
    estado.textContent = e.message || 'No se pudo leer el archivo.';
  }
  for (const node of [a, b]) node.addEventListener('change', limpiar);
  comparar.addEventListener('click', async () => {
    limpiar();
    const i = revision,
      A = a.files[0],
      B = b.files[0];
    try {
      if (!A || !B) throw Error('Selecciona los dos archivos: serie y candidata.');
      if (A.size > 1048576 || B.size > 1048576)
        throw Error('Cada archivo debe ocupar como máximo 1 MiB.');
      const x = await Promise.all([A.text(), B.text()]);
      if (revision === i) presentar(...x);
    } catch (e) {
      if (revision === i) error(e);
    }
  });
  demo.addEventListener('click', () => {
    a.value = '';
    b.value = '';
    limpiar();
    try {
      presentar(JSON.stringify(demoMapas()), JSON.stringify(demoMapas(true)));
    } catch (e) {
      error(e);
    }
  });
  abrir.addEventListener('change', async () => {
    const archivo = abrir.files[0];
    abrir.value = '';
    if (!archivo) return;
    a.value = '';
    b.value = '';
    limpiar();
    const activo = revision;
    try {
      if (archivo.size > 13 * 1048576) throw Error('Tamaño de sesión no admitido.');
      const x = Mapas.leerSesion(await archivo.text());
      if (activo === revision) presentar(...x);
    } catch (e) {
      if (activo === revision) error(e);
    }
  });
  function bajar(datos, nombre) {
    const url = URL.createObjectURL(new Blob([datos], { type: 'application/json' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  descargar.addEventListener('click', () => {
    if (reporte) bajar(JSON.stringify(reporte, null, 2), 'TITÁN - Evaluación de mapas.json');
  });
  guardar.addEventListener('click', () => {
    if (sesion) bajar(Mapas.guardarSesion(...sesion), 'TITÁN - Sesión de mapas.json');
  });
})();
