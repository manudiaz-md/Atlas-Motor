'use strict';
(() => {
  const E = Taller,
    q = (id) => document.getElementById(id);
  const f = q('taller-form'),
    grupo = q('taller-pasos'),
    movil = q('taller-estado'),
    fl = q('taller-abrir'),
    pct = q('taller-potencia'),
    next = q('taller-siguiente');
  const e = (type, t) => {
    const a = document.createElement(type);
    if (t !== undefined) a.textContent = t;
    return a;
  };
  const n = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
  const data = { x: E.inicial(), dirty: false, rev: 0 };
  const pasoLinks = {
    identificar: [['Identificar BIN MS42 o MS43', 'Performance.html#firmware-ms43']],
    diagnostico: [
      ['Escaneo y comparación de fallos', 'TIT%C3%81N.html#sesiones'],
      ['Codificación y trazas', 'TIT%C3%81N.html#codificar'],
    ],
    referencia: [['Importar TestO', 'Performance.html#testo']],
    estudio: [
      ['Evaluar mapas', 'Performance.html#mapas'],
      ['Leer tablas del BIN MS43', 'Performance.html#leer-bin'],
    ],
    validacion: [
      ['Comparar registros', 'TIT%C3%81N.html#registros'],
      ['Controles de programación', 'TIT%C3%81N.html#programacion'],
    ],
    itv: [['Abrir Preparación ITV', 'Preparacion.html']],
  };
  const cont = new Map();
  function enlace(t, href) {
    const a = e('a', t);
    a.href = href;
    return a;
  }
  function opciones(a, m) {
    for (const [v, t] of Object.entries(m)) {
      const o = e('option', t);
      o.value = v;
      a.append(o);
    }
  }
  function campo(t, ctrl) {
    const l = e('label', t);
    l.append(ctrl);
    return l;
  }
  opciones(q('taller-perfil'), E.perfiles);
  opciones(q('taller-medida'), E.medidas);
  for (const [id, p] of Object.entries(E.pasos)) {
    const box = e('section');
    box.id = 'taller-' + id;
    const h = e('h2', p.titulo),
      help = e('p', p.requisito),
      st = e('select'),
      ta = e('textarea'),
      adj = e('input'),
      li = e('ul'),
      links = e('nav');
    opciones(st, E.estados);
    ta.rows = 2;
    ta.maxLength = 700;
    adj.type = 'file';
    adj.accept = '.json,application/json';
    box.append(
      h,
      help,
      campo('Estado', st),
      campo('Nota o referencia de evidencia', ta),
      campo('Añadir resumen JSON de TITÁN', adj),
      li,
      links,
    );
    grupo.append(box);
    cont.set(id, { st, ta, li, links });
    st.addEventListener('change', () => {
      data.x.pasos[id].estado = st.value;
      actualizar();
    });
    ta.addEventListener('input', () => {
      data.x.pasos[id].nota = ta.value;
      actualizar();
    });
    adj.addEventListener('change', async () => {
      const file = adj.files[0],
        rev = data.rev;
      adj.value = '';
      if (!file) return;
      try {
        if (file.size > 5 * 1048576) throw Error('El informe supera 5 MiB.');
        const info = E.evi(await file.text(), file.name);
        if (rev !== data.rev) return;
        if (info.tipo === 'motor' && data.x.perfil !== 'propio')
          throw Error(
            'Esa evaluación está configurada para el 330Ci M54B30, no para el perfil abierto.',
          );
        E.guardarEvidencia(data.x, id, info);
        st.value = data.x.pasos[id].estado;
        verEvidencias(id);
        actualizar();
        movil.textContent = 'Referencia añadida. Conserva también el informe original.';
      } catch (err) {
        if (rev === data.rev) movil.textContent = err.message;
      }
    });
  }
  function verEvidencias(id) {
    const v = cont.get(id),
      list = data.x.pasos[id].evidencias;
    v.li.replaceChildren();
    for (const [i, d] of list.entries()) {
      const l = e(
        'li',
        E.tipos[d.tipo] + ' · ' + E.clases[d.clase] + ' · ' + d.detalle + ' (' + d.archivo + ') ',
      );
      const b = e('button', 'Quitar referencia');
      b.type = 'button';
      b.addEventListener('click', () => {
        list.splice(i, 1);
        verEvidencias(id);
        actualizar();
      });
      l.append(b);
      v.li.append(l);
    }
  }
  function actualizar(marca = true) {
    if (marca) data.dirty = true;
    const s = E.siguiente(data.x);
    next.replaceChildren(e('p', s.mensaje));
    if (s.paso) next.append(enlace('Ir a ' + E.pasos[s.paso].titulo, '#taller-' + s.paso));
    const p = data.x.potencia,
      r = E.resultadoPotencia(p);
    q('taller-pot-res').textContent = r
      ? 'Diferencia registrada: ' +
        (r.delta > 0 ? '+' : '') +
        n.format(r.delta) +
        ' ' +
        r.unidad +
        '. No prueba por sí sola el efecto del cambio.'
      : 'Sin diferencia calculable: anota cambio, valores y protocolo comparable.';
  }
  function render() {
    for (const k of ['alias', 'perfil', 'motor', 'dme', 'software'])
      q('taller-' + k).value = data.x[k];
    const propio = data.x.perfil === 'propio';
    pct.hidden = !propio;
    q('taller-personal').hidden = !propio;
    q('taller-perfil-nota').textContent = propio
      ? 'Zona personal del M54B30: cambio a manual, cuadro Bosch M3, dos MS43 y Máster BMW.'
      : data.x.perfil === 'sin_identificar'
        ? 'Selecciona el motor solo cuando esté identificado.'
        : 'El expediente es compatible con este perfil; consulta la disponibilidad de los módulos específicos antes de usar sus análisis.';
    if (propio) {
      for (const k of ['cambio', 'medida', 'antes', 'despues', 'protocolo'])
        q('taller-' + k).value = data.x.potencia[k];
      q('taller-equivalente').checked = data.x.potencia.equivalente;
    }
    for (const [id, v] of cont) {
      v.st.value = data.x.pasos[id].estado;
      v.ta.value = data.x.pasos[id].nota;
      verEvidencias(id);
      v.links.replaceChildren();
      for (const [titulo, href] of pasoLinks[id]) {
        if (id === 'estudio' && titulo.includes('MS43') && !propio && data.x.perfil !== 'm54')
          continue;
        if (id === 'estudio' && titulo === 'Evaluar mapas' && !propio && data.x.perfil !== 'm54')
          continue;
        if (id === 'identificar' && data.x.perfil === 's54') continue;
        if (id === 'referencia' && data.x.perfil === 's54') continue;
        v.links.append(enlace(titulo, href));
      }
      if (id === 'diagnostico' && propio)
        v.links.append(enlace('Evaluación del motor del 330Ci', 'Evaluacion.html'));
    }
    actualizar(false);
  }
  q('taller-perfil').addEventListener('change', (e) => {
    const nuevo = e.target.value;
    if (
      Object.values(data.x.pasos).some(
        (p) => p.estado !== 'pendiente' || p.nota.trim() || p.evidencias.length,
      ) ||
      data.x.potencia?.cambio.trim() ||
      data.x.potencia?.antes ||
      data.x.potencia?.despues ||
      data.x.potencia?.protocolo
    ) {
      e.target.value = data.x.perfil;
      movil.textContent =
        'Pon cada perfil en un expediente distinto. Guarda este y abre uno nuevo para cambiarlo.';
      return;
    }
    data.rev++;
    data.x.perfil = nuevo;
    data.x.potencia = nuevo === 'propio' ? E.potenciaInicial() : null;
    data.x.motor = nuevo === 'propio' ? 'M54B30' : '';
    data.x.dme = nuevo === 'propio' ? 'MS43' : '';
    data.x.software = '';
    data.dirty = true;
    render();
  });
  for (const k of ['alias', 'motor', 'dme', 'software'])
    q('taller-' + k).addEventListener('input', (e) => {
      data.x[k] = e.target.value;
      actualizar();
    });
  for (const k of ['cambio', 'medida', 'antes', 'despues', 'protocolo', 'equivalente'])
    q('taller-' + k).addEventListener('input', (e) => {
      if (data.x.potencia) {
        data.x.potencia[k] = k === 'equivalente' ? e.target.checked : e.target.value;
        actualizar();
      }
    });
  f.addEventListener('submit', (e) => e.preventDefault());
  q('taller-nuevo').addEventListener('click', () => {
    if (
      data.dirty &&
      !confirm('Hay cambios sin guardar. ¿Abrir un expediente nuevo sin guardarlos?')
    )
      return;
    data.rev++;
    data.x = E.inicial();
    data.dirty = false;
    render();
    movil.textContent = 'Expediente nuevo.';
  });
  fl.addEventListener('change', async () => {
    const file = fl.files[0],
      rev = ++data.rev;
    fl.value = '';
    if (!file) return;
    if (data.dirty && !confirm('Hay cambios sin guardar. ¿Continuar abriendo otro expediente?'))
      return;
    try {
      if (file.size > 1048576) throw Error('El expediente supera 1 MiB.');
      const x = E.leer(await file.text());
      if (rev === data.rev) {
        data.x = x;
        data.dirty = false;
        render();
        movil.textContent = 'Expediente reabierto.';
      }
    } catch (e) {
      if (rev === data.rev) movil.textContent = e.message;
    }
  });
  q('taller-guardar').addEventListener('click', () => {
    const dossier = E.leer(JSON.stringify(data.x));
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(dossier, null, 2)], { type: 'application/json' }),
    );
    const a = e('a');
    a.href = url;
    a.download = 'TITÁN - Expediente E46.json';
    a.click();
    data.dirty = false;
    movil.textContent = 'Expediente exportado. Conserva también los informes originales.';
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  render();
})();
