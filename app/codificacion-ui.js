'use strict';
/* Opciones de un módulo: se leen del coche, se eligen en castellano y se graban con permiso. */
function crearControlCodificacion({ byId, post, node, errText, confirmar }) {
  const estado = byId('cod-estado'),
    lista = byId('cod-opciones'),
    herramientas = byId('cod-herramientas'),
    buscar = byId('cod-buscar'),
    grabar = byId('cod-grabar'),
    aviso = byId('cod-aviso'),
    copias = byId('cod-copias'),
    modulos = [...document.querySelectorAll('[data-cod-modulo]')];
  let lectura = null,
    trabajando = false;
  const elegidos = new Map();
  const llano = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const fecha = (t) =>
    new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(t),
    );

  function carta(f) {
    const caja = node('div', null, 'opcion-coche'),
      etiqueta = node('label');
    etiqueta.append(node('strong', f.titulo));
    if (f.ayuda) etiqueta.append(node('small', f.ayuda, 'muted'));
    if (f.editable) {
      const s = node('select');
      for (const o of f.opciones) {
        const op = node('option', o.nombre + (o.id === f.valor ? ' (ahora)' : ''));
        op.value = o.id;
        s.append(op);
      }
      s.value = elegidos.get(f.clave) ?? f.valor;
      s.addEventListener('change', () => {
        if (s.value === f.valor) elegidos.delete(f.clave);
        else elegidos.set(f.clave, s.value);
        caja.classList.toggle('cambiada', elegidos.has(f.clave));
        contar();
      });
      caja.classList.toggle('cambiada', elegidos.has(f.clave));
      etiqueta.append(s);
    } else etiqueta.append(node('span', f.valorTexto));
    caja.append(etiqueta);
    return caja;
  }
  function contar() {
    const n = elegidos.size;
    grabar.disabled = trabajando || !n;
    grabar.textContent = n
      ? 'Grabar ' + n + (n === 1 ? ' cambio' : ' cambios') + ' en el coche'
      : 'Grabar en el coche';
    for (const b of modulos) b.disabled = trabajando;
    for (const b of copias.querySelectorAll('button')) b.disabled = trabajando;
  }
  function pintarCopias() {
    copias.replaceChildren();
    copias.hidden = !lectura || !!lectura.soloConsulta || !lectura.copias.length;
    if (copias.hidden) return;
    copias.append(node('summary', 'Volver a como estaba antes'));
    for (const c of lectura.copias.slice(0, 10)) {
      const fila = node('p'),
        b = node('button', 'Volver a esta copia', 'alt');
      b.type = 'button';
      b.addEventListener('click', () => void volver(c));
      fila.append(node('span', fecha(c.fecha) + ' '), b);
      copias.append(fila);
    }
  }
  function pintarEstado() {
    estado.textContent = lectura
      ? lectura.modulo.nombre + ' · leído el ' + fecha(lectura.fecha)
      : '';
  }
  function pintar() {
    lista.replaceChildren();
    herramientas.hidden = !lectura;
    grabar.hidden = !!lectura?.soloConsulta;
    for (const b of modulos)
      b.setAttribute('aria-pressed', String(b.dataset.codModulo === lectura?.modulo.id));
    pintarCopias();
    pintarEstado();
    if (!lectura) return;
    if (lectura.soloConsulta) lista.append(node('p', lectura.soloConsulta));
    const q = llano(buscar.value);
    const visibles = lectura.funciones.filter(
      (f) => !q || llano([f.tema, f.titulo, f.ayuda, f.clave].join(' ')).includes(q),
    );
    const temas = new Map();
    for (const f of visibles.filter((x) => x.tema)) {
      if (!temas.has(f.tema)) temas.set(f.tema, []);
      temas.get(f.tema).push(f);
    }
    for (const [tema, funciones] of temas) {
      const caja = node('div', null, 'sub');
      caja.append(node('h2', tema), ...funciones.map(carta));
      lista.append(caja);
    }
    const resto = visibles.filter((x) => !x.tema);
    if (resto.length) {
      const d = node('details', null, 'sub');
      d.open = !!q;
      d.append(
        node('summary', 'Otras ' + resto.length + ' opciones, con su nombre de BMW'),
        ...resto.map(carta),
      );
      lista.append(d);
    }
    if (!visibles.length) lista.append(node('p', 'No hay ninguna opción con ese nombre.'));
  }
  async function trabajar(texto, fn) {
    if (trabajando) return;
    trabajando = true;
    contar();
    aviso.replaceChildren();
    estado.textContent = texto;
    try {
      await fn();
    } catch (e) {
      aviso.textContent = errText(e);
    } finally {
      trabajando = false;
      pintarEstado();
      contar();
    }
  }
  function leer(b) {
    const texto = 'Leyendo ' + b.querySelector('h2').textContent + '. Tarda unos segundos…';
    return trabajar(texto, async () => {
      lectura = null;
      elegidos.clear();
      buscar.value = '';
      pintar();
      estado.textContent = texto;
      lectura = await post('/codificacion/leer', { modulo: b.dataset.codModulo });
      pintar();
    });
  }
  /* El mismo camino para cambiar opciones y para volver a una copia: resumen, permiso y grabar. */
  async function proponer(plan) {
    const texto = plan.cambios
      .map((c) => c.titulo + ': de «' + c.antesTexto + '» a «' + c.despuesTexto + '»')
      .join('. ');
    const extra = plan.tambienCambia.length
      ? ' También cambia: ' + plan.tambienCambia.join(', ') + '.'
      : '';
    const permiso = await confirmar(
      'Grabar en ' + plan.modulo.nombre,
      texto +
        '.' +
        extra +
        ' Deja el contacto puesto y no toques el cable. La configuración actual ya está guardada.',
    );
    if (!permiso) return;
    await trabajar('Grabando y comprobando. No toques el cable…', async () => {
      const r = await post('/codificacion/grabar', { plan: plan.plan, confirmado: true });
      lectura = r.lectura;
      elegidos.clear();
      pintar();
      const ul = node('ul');
      for (const c of r.cambios)
        ul.append(node('li', c.titulo + ': ' + c.ahoraTexto + (c.hecho ? '' : ' (sin cambiar)')));
      aviso.replaceChildren(
        node(
          'strong',
          r.grabado
            ? 'Grabado y comprobado en el coche.'
            : 'No ha quedado como se pidió. ' + (r.fallo ?? ''),
        ),
        ul,
        node(
          'span',
          'Quita y pon el contacto. Si no te convence, usa «Volver a como estaba antes».',
        ),
      );
    });
  }
  async function preparar(ruta, body) {
    let plan = null;
    await trabajar('Preparando el cambio…', async () => {
      plan = await post(ruta, body);
    });
    if (plan) await proponer(plan);
  }
  const volver = (c) =>
    preparar('/codificacion/volver', { modulo: lectura.modulo.id, copia: c.archivo });
  buscar.addEventListener('input', pintar);
  for (const b of modulos) b.addEventListener('click', () => void leer(b));
  grabar.addEventListener(
    'click',
    () =>
      void preparar('/codificacion/preparar', {
        modulo: lectura.modulo.id,
        lectura: lectura.lectura,
        cambios: [...elegidos].map(([clave, valor]) => ({ clave, valor })),
      }),
  );
  contar();
}
