'use strict';
(() => {
  const q = (id) => document.getElementById(id),
    E = Preparacion,
    hidden = [];
  const f = q('prep-form'),
    out = q('prep-resultado'),
    estado = q('prep-estado');
  function el(tag, text) {
    const x = document.createElement(tag);
    if (text !== undefined) x.textContent = text;
    return x;
  }
  function campo(label, node) {
    const l = el('label', label);
    l.append(node);
    return l;
  }
  function select(name, arr) {
    const x = el('select');
    x.name = name;
    for (const [v, t] of Object.entries(arr)) {
      const o = el('option', t);
      o.value = v;
      x.append(o);
    }
    return x;
  }
  function entrada(name, max, placeholder, area = false) {
    const x = el(area ? 'textarea' : 'input');
    x.name = name;
    x.maxLength = max;
    x.placeholder = placeholder;
    if (area) x.rows = 2;
    return x;
  }
  function parte(k, n) {
    const row = el('fieldset');
    row.append(el('legend', n));
    const g = el('div');
    g.className = 'grid';
    const status = select(k + '-estado', E.estadosParte),
      ref = entrada(k + '-ref', 160, 'Modelo, medida o descripción');
    const doc = select(k + '-doc', E.documentos),
      ev = entrada(k + '-ev', 300, 'Referencia del documento o consulta');
    g.append(campo('Estado', status), campo('Qué cambió / referencia', ref));
    const d = campo('Documentación', doc),
      v = campo('Referencia o evidencia', ev);
    g.append(d, v);
    const modo = () => {
      ref.closest('label').hidden = !['montado', 'previsto', 'retirado'].includes(status.value);
      d.hidden = status.value !== 'montado';
      v.hidden = d.hidden;
    };
    status.addEventListener('change', modo);
    hidden.push(modo);
    row.append(g);
    q('prep-partes').append(row);
  }
  function control(k, [n]) {
    const row = el('fieldset');
    row.append(el('legend', n));
    const g = el('div');
    g.className = 'grid';
    const status = select(k + '-check', E.estados),
      obs = entrada(k + '-obs', 500, 'Nota, escaneo o referencia de medición', true);
    const re = entrada(k + '-re', 500, 'Fecha y resultado de la nueva prueba', true);
    g.append(campo('Estado', status), campo('Resultado inicial / evidencia', obs));
    const reLabel = campo('Comprobación posterior', re);
    g.append(reLabel);
    function modo() {
      reLabel.hidden = !['resuelto', 'repetir'].includes(status.value);
    }
    status.addEventListener('change', modo);
    hidden.push(modo);
    row.append(g);
    q('prep-controles').append(row);
  }
  for (const [k, n] of Object.entries(E.partes)) parte(k, n);
  for (const [k, n] of Object.entries(E.controles)) control(k, n);
  const val = (k) => f.elements.namedItem(k).value;
  function ficha() {
    const x = E.inicial();
    x.vehiculo = val('vehiculo');
    x.fecha = val('fecha');
    for (const k of Object.keys(E.partes))
      x.partes[k] = {
        estado: val(k + '-estado'),
        referencia: val(k + '-ref'),
        documentacion: val(k + '-doc'),
        evidencia: val(k + '-ev'),
      };
    for (const k of Object.keys(E.controles))
      x.controles[k] = {
        estado: val(k + '-check'),
        observacion: val(k + '-obs'),
        repeticion: val(k + '-re'),
      };
    return x;
  }
  function cargar(x) {
    E.validar(x);
    const set = (k, v) => {
      f.elements.namedItem(k).value = v;
    };
    set('vehiculo', x.vehiculo);
    set('fecha', x.fecha);
    for (const [k, p] of Object.entries(x.partes))
      if (Object.hasOwn(E.partes, k)) {
        set(k + '-estado', p.estado);
        set(k + '-ref', p.referencia);
        set(k + '-doc', p.documentacion);
        set(k + '-ev', p.evidencia);
      }
    for (const [k, c] of Object.entries(x.controles))
      if (Object.hasOwn(E.controles, k)) {
        set(k + '-check', c.estado);
        set(k + '-obs', c.observacion);
        set(k + '-re', c.repeticion);
      }
    hidden.forEach((fn) => fn());
  }
  function mostrar(x) {
    const r = E.evaluar(x);
    out.replaceChildren();
    out.append(el('h2', r.resultado));
    if (r.noConfirmados.length)
      out.append(el('p', 'Piezas sin confirmar: ' + r.noConfirmados.join(' · ') + '.'));
    if (r.cambios.length) {
      out.append(el('h3', 'Cambios montados'));
      const ul = el('ul');
      for (const p of r.cambios)
        ul.append(el('li', p.nombre + ': ' + p.referencia + ' · ' + p.documentacion));
      out.append(ul);
    }
    if (r.pasos.length) {
      out.append(el('h3', 'Plan de revisión'));
      const ol = el('ol');
      for (const p of r.pasos) {
        const li = el('li');
        li.append(el('strong', p.nombre), el('p', p.accion), el('p', 'Para cerrar: ' + p.prueba));
        ol.append(li);
      }
      out.append(ol);
    }
    out.append(
      el(
        'p',
        'Es una preparación, no un dictamen oficial. TITÁN no cambia mapas, testigos ni registros de averías.',
      ),
    );
    out.hidden = false;
    estado.textContent = 'Plan actualizado.';
  }
  f.addEventListener('input', () => {
    out.hidden = true;
    estado.textContent = '';
  });
  q('prep-evaluar').addEventListener('click', () => mostrar(ficha()));
  q('prep-guardar').addEventListener('click', () => {
    const x = ficha();
    mostrar(x);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ ficha: x, plan: E.evaluar(x) }, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = el('a');
    a.href = url;
    a.download = 'TITÁN - Ficha Pre-ITV.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  let lectura = 0;
  q('prep-abrir').addEventListener('change', async (e) => {
    const i = ++lectura,
      file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 65536) throw Error('El archivo supera el límite de 64 KiB.');
      const x = JSON.parse(await file.text());
      if (i === lectura) {
        cargar(x.ficha ?? x);
        mostrar(ficha());
        estado.textContent = 'Ficha reabierta. Plan recalculado.';
      }
    } catch (err) {
      if (i === lectura) estado.textContent = 'No se pudo abrir la ficha. ' + err.message;
    }
  });
  cargar(E.inicial());
})();
