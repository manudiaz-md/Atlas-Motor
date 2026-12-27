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
    rescate = byId('cod-rescate'),
    ficha = byId('cod-ficha'),
    leerRescate = byId('cod-rescate-leer'),
    volcado = byId('cod-volcado'),
    modulos = [...document.querySelectorAll('[data-cod-modulo]')];
  const SUMA = 'SUMA_DE_CONTROL';
  for (const [familia, nombre, desde, hasta] of [
    ['KMBE46M3', 'M3', 20, 24],
    ['KMB_E46', 'E46 normal', 2, 8],
  ])
    for (let i = desde; i <= hasta; i++) {
      const o = node('option', 'Cuadro de ' + nombre + ', índice ' + String(i).padStart(2, '0'));
      o.value = familia + '.C' + String(i).padStart(2, '0');
      ficha.append(o);
    }
  // La ficha que el dueño ha confirmado mirando el cuadro. Se olvida en cada lectura.
  let lectura = null,
    fichaConfirmada = null,
    trabajando = false;
  const elegidos = new Map();
  const llano = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const fecha = (t) =>
    new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(t),
    );

  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function elegir(f, valor, caja) {
    if (valor === null || igual(valor, f.valor)) elegidos.delete(f.clave);
    else elegidos.set(f.clave, valor);
    caja.classList.toggle('cambiada', elegidos.has(f.clave));
    contar();
  }
  function casilla(texto, valor, mas = {}) {
    const e = node('label', texto + ' '),
      i = Object.assign(node('input'), { type: 'number', inputMode: 'numeric', ...mas });
    Object.assign(e.style, { display: 'flex', flexWrap: 'wrap' });
    if (valor !== null) i.value = valor;
    e.append(i);
    return { e, i };
  }
  /* Opciones del cuadro que admiten un número propio, además de los de BMW. */
  function cartaAjuste(f, caja, etiqueta) {
    const s = node('select'),
      propio = node('div', null, 'control-row'),
      { tipo, unidad, min, max, actual } = f.ajuste,
      ahora = elegidos.has(f.clave) ? elegidos.get(f.clave) : f.valor,
      esPropio = ahora !== null && typeof ahora !== 'string';
    for (const [id, nombre] of [
      ...f.opciones.map((o) => [o.id, o.nombre]),
      ['', tipo === 'lista' ? 'Puntos propios' : 'Número propio'],
    ]) {
      const o = node('option', nombre + (id && id === f.valor ? ' (ahora)' : ''));
      o.value = id;
      s.append(o);
    }
    s.value = typeof ahora === 'string' ? ahora : '';
    const inicio = [esPropio ? ahora : actual].flat(),
      casillas = inicio.map((x, k) =>
        casilla(tipo === 'lista' ? 'Punto ' + (k + 1) : 'Valor', x, { min, max, step: 1 }),
      );
    const leer = () => {
      const v = casillas.map(({ i }) => (i.value === '' ? NaN : Number(i.value)));
      const bien = v.every(
        (x, k) => Number.isInteger(x) && x >= min && x <= max && (!k || x > v[k - 1]),
      );
      nota.textContent = bien
        ? ''
        : tipo === 'lista'
          ? 'Cada punto tiene que ser mayor que el anterior y no pasar de ' +
            max +
            ' ' +
            unidad +
            '.'
          : 'Tiene que estar entre ' + min + ' y ' + max + '.';
      const nuevo = tipo === 'lista' ? v : v[0],
        cambia = f.valor === null || !igual(nuevo, actual);
      elegir(f, bien && cambia ? nuevo : null, caja);
    };
    const nota = node('p', '', 'muted');
    propio.append(...casillas.map(({ e }) => e));
    if (f.clave === 'K_ZAHL_TACHO') {
      const marca = casilla('La aguja marca (km/h)', null, { min: 1 }),
        gps = casilla('El GPS dice (km/h)', null, { min: 1 });
      const calcular = () => {
        const a = Number(marca.i.value),
          b = Number(gps.i.value);
        if (!(a > 0 && b > 0)) return;
        casillas[0].i.value = Math.round((actual * a) / b);
        leer();
      };
      for (const { i } of [marca, gps]) i.addEventListener('input', calcular);
      propio.append(marca.e, gps.e);
    }
    for (const { i } of casillas) i.addEventListener('input', leer);
    const mostrar = () => {
      propio.hidden = s.value !== '';
      nota.hidden = propio.hidden;
    };
    s.addEventListener('change', () => {
      mostrar();
      if (s.value) elegir(f, s.value, caja);
      else leer();
    });
    mostrar();
    etiqueta.append(s);
    caja.append(etiqueta, propio, nota);
    caja.classList.toggle('cambiada', elegidos.has(f.clave));
    return caja;
  }
  /* Texto y desplegable en dos columnas; en una pantalla estrecha, uno debajo del otro. */
  function filaOpcion() {
    const e = node('label');
    e.style.gridTemplateColumns = 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))';
    return e;
  }
  function carta(f) {
    const caja = node('div', null, 'opcion-coche'),
      etiqueta = filaOpcion();
    etiqueta.append(
      node('strong', f.tema ? f.titulo : 'Sin traducción verificada'),
      node('small', 'BMW · ' + f.clave, 'muted'),
    );
    if (f.ayuda) etiqueta.append(node('small', f.ayuda, 'muted'));
    if (f.editable && !lectura.soloConsulta && f.ajuste) return cartaAjuste(f, caja, etiqueta);
    if (f.editable && !lectura.soloConsulta) {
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
    } else {
      etiqueta.append(
        node('span', f.valorTexto),
        node(
          'small',
          'Solo consulta · ' +
            (f.motivoConsulta || lectura.soloConsulta || 'Sin edición disponible.'),
          'muted',
        ),
      );
    }
    caja.append(etiqueta);
    return caja;
  }
  function contar() {
    const n = elegidos.size;
    grabar.disabled = trabajando || !n;
    grabar.textContent = n
      ? 'Grabar ' + n + (n === 1 ? ' cambio' : ' cambios') + ' en el coche'
      : 'Grabar en el coche';
    for (const b of [...modulos, leerRescate, volcado]) b.disabled = trabajando;
    for (const b of copias.querySelectorAll('button')) b.disabled = trabajando;
    for (const b of lista.querySelectorAll('[data-cod-deshacer]')) b.disabled = trabajando;
  }
  /* Un valor que no cuadra: qué hay, qué da BMW y qué se propone. Lo dudoso no se preselecciona. */
  function cartaRescate(x, puede) {
    const caja = node('div', null, 'opcion-coche'),
      etiqueta = filaOpcion(),
      s = node('select');
    etiqueta.append(node('strong', x.titulo));
    const detalle = [
      'Ahora: ' + x.actualTexto + '.',
      x.complementoRoto && !x.complementoTexto ? 'No coincide con su complemento.' : '',
      x.complementoTexto ? 'Su complemento dice: ' + x.complementoTexto + '.' : '',
      x.complementoTexto && x.actual ? 'Los dos son valores de BMW: elige tú.' : '',
      x.creciente === false ? 'La curva no sube de forma ordenada.' : '',
      x.pareceDe
        ? (x.estado === 'dudoso' ? 'En ' : 'Es lo que pondría ') +
          x.pareceDe +
          (x.estado === 'dudoso' ? ' ese sitio guarda otra cosa: revísalo.' : '.')
        : '',
      x.sugerida ? 'Sugerido: ' + nombreDe(x, x.sugerida) + '. ' + x.origenSugerencia : '',
    ];
    etiqueta.append(node('small', detalle.filter(Boolean).join(' '), 'muted'));
    for (const [id, nombre] of [['', 'No tocar'], ...x.validos.map((o) => [o.id, o.nombre])]) {
      const o = node('option', nombre);
      o.value = id;
      s.append(o);
    }
    s.value = elegidos.get(x.clave) ?? '';
    s.disabled = !puede;
    s.addEventListener('change', () => elegir({ clave: x.clave }, s.value || null, caja));
    etiqueta.append(s);
    caja.append(etiqueta);
    caja.classList.toggle('cambiada', elegidos.has(x.clave));
    return caja;
  }
  const nombreDe = (x, id) => x.validos.find((o) => o.id === id).nombre;
  function proponerRescate({ puedeGrabar, fichaPedida, suma, funciones }) {
    if (!puedeGrabar || !fichaPedida) return;
    for (const x of funciones) if (x.propuesta) elegidos.set(x.clave, x.propuesta);
    if (suma && !suma.correcta) elegidos.set(SUMA, 'recalcular');
  }
  /* Grabar valores de una ficha que no es la que mejor encaja pide haber mirado el cuadro. */
  function casillaFicha({ ficha: nombre, motivo }) {
    const e = node('label', 'He mirado la esfera y la etiqueta: este cuadro es de ' + nombre + ' '),
      i = Object.assign(node('input'), { type: 'checkbox', checked: fichaConfirmada === nombre });
    i.addEventListener('change', () => {
      fichaConfirmada = i.checked ? nombre : null;
    });
    e.prepend(i);
    return [node('p', motivo + ' Si te equivocas de ficha, puedes estropear una curva buena.'), e];
  }
  function cartaDeshacer({ posible, motivo, fecha: cuando, ficha: nombre, cambios }) {
    const texto = 'Reparado el ' + fecha(cuando) + ' con ' + nombre + '. ';
    if (!posible) return [node('p', texto + motivo)];
    const b = node('button', 'Deshacer la última reparación', 'alt'),
      ul = node('ul');
    b.type = 'button';
    b.dataset.codDeshacer = '';
    b.disabled = trabajando;
    b.addEventListener(
      'click',
      () =>
        void preparar('/codificacion/preparar', {
          modulo: { id: 'cuadro', deshacer: true },
          lectura: lectura.lectura,
        }),
    );
    for (const c of cambios)
      ul.append(node('li', c.titulo + ': de «' + c.antesTexto + '» a «' + c.despuesTexto + '»'));
    return [node('p', texto + 'Al deshacerla volvería lo que había:'), ul, b];
  }
  function pintarRescate(r) {
    const grupo = (titulo, hijos) => {
      if (!hijos.length) return;
      const caja = node('div', null, 'sub');
      caja.append(node('h2', titulo), ...hijos);
      lista.append(caja);
    };
    const q = llano(buscar.value),
      vistas = r.funciones.filter((x) => !q || llano(x.titulo + ' ' + x.clave).includes(q)),
      con = (estado) => vistas.filter((x) => x.estado === estado);
    grupo(
      'Qué se ha encontrado',
      [
        ...(r.ficha ? ['Comparado con ' + r.ficha + '.'] : []),
        ...(r.fabricante ? ['Fabricante: ' + r.fabricante + '.'] : []),
        ...r.conclusiones,
        ...r.motivos,
        'Parecido con cada ficha: ' +
          r.fichas
            .slice(0, 5)
            .map((x) => x.archivo + ' ' + x.puntos + ' %')
            .join(', ') +
          '.',
      ].map((x) => node('p', x)),
    );
    if (r.puedeGrabar && r.deshacer) grupo('Última reparación', cartaDeshacer(r.deshacer));
    if (r.puedeGrabar && r.confirmarFicha)
      grupo('Confirma la ficha', casillaFicha(r.confirmarFicha));
    grupo(
      'No son valores de BMW',
      con('invalido').map((x) => cartaRescate(x, r.puedeGrabar)),
    );
    grupo(
      'Para revisar',
      con('dudoso').map((x) => cartaRescate(x, r.puedeGrabar)),
    );
    if (r.suma && !r.suma.correcta) {
      const e = node('label', 'Recalcular la suma de control '),
        i = Object.assign(node('input'), { type: 'checkbox', disabled: !r.puedeGrabar });
      i.checked = elegidos.has(SUMA);
      i.addEventListener('change', () => {
        if (i.checked) elegidos.set(SUMA, 'recalcular');
        else elegidos.delete(SUMA);
        contar();
      });
      e.prepend(i);
      grupo('Suma de control', [e]);
    }
    const resto = [...con('correcto'), ...con('intocable')];
    if (!resto.length) return;
    const d = node('details', null, 'sub'),
      ul = node('ul');
    for (const x of resto)
      ul.append(
        node(
          'li',
          x.titulo + ': ' + x.actualTexto + (x.estado === 'intocable' ? ' (no se toca)' : ''),
        ),
      );
    d.append(node('summary', 'Los otros ' + resto.length + ' valores'), ul);
    lista.append(d);
  }
  function pintarCopias() {
    copias.replaceChildren();
    copias.hidden =
      !lectura || !!lectura.rescate || !!lectura.soloConsulta || !lectura.copias.length;
    if (copias.hidden) return;
    copias.append(node('summary', 'Recuperar opciones de codificación compatibles'));
    for (const c of lectura.copias.slice(0, 10)) {
      const fila = node('p'),
        b = node('button', 'Volver a esta copia', 'alt');
      b.type = 'button';
      b.addEventListener('click', () => void volver(c));
      b.disabled = c.identidadCompatible === false;
      fila.append(
        node(
          'span',
          fecha(c.fecha) +
            ' · ' +
            c.archivo +
            ' · ' +
            (b.disabled
              ? 'Identidad incompleta o incompatible'
              : 'Huella comprobada. Revisar bloques') +
            ' ',
        ),
        b,
      );
      copias.append(fila);
    }
  }
  function pintarEstado() {
    estado.textContent = lectura
      ? [
          lectura.modulo.nombre,
          lectura.ficha,
          lectura.soloConsulta
            ? 'Solo consulta'
            : lectura.funciones.filter((f) => f.editable).length + ' opciones editables',
          'leído el ' + fecha(lectura.fecha),
        ]
          .filter(Boolean)
          .join(' · ')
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
    if (lectura.rescate) return pintarRescate(lectura.rescate);
    if (lectura.sumaCorrecta === false)
      lista.append(
        node('p', 'La suma de control del cuadro no es correcta. Usa «Reparar un cuadro».'),
      );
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
        node('summary', 'Otras ' + resto.length + ' opciones sin traducción verificada'),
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
      rescate.hidden = b.dataset.codModulo !== 'cuadro';
      pintar();
      estado.textContent = texto;
      lectura = await post('/codificacion/leer', { modulo: b.dataset.codModulo });
      pintar();
    });
  }
  function reparar(mas = {}) {
    const texto = mas.volcado
      ? 'Analizando el archivo…'
      : 'Leyendo la memoria del cuadro. Tarda unos segundos…';
    return trabajar(texto, async () => {
      lectura = fichaConfirmada = null;
      elegidos.clear();
      pintar();
      estado.textContent = texto;
      lectura = await post('/codificacion/leer', {
        modulo: { id: 'cuadro', rescate: true, ficha: ficha.value || undefined, ...mas },
      });
      proponerRescate(lectura.rescate);
      pintar();
    });
  }
  async function abrirVolcado() {
    const [archivo] = volcado.files;
    volcado.value = '';
    if (!archivo) return;
    if (archivo.size > 2048) {
      aviso.textContent = 'El volcado del cuadro tiene que ser de 512, 1024 o 2048 bytes.';
      return;
    }
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    await reparar({ volcado: btoa(String.fromCharCode(...bytes)) });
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
        (plan.avisos ?? []).map((x) => ' ' + x).join('') +
        ' Deja el contacto puesto y no toques el cable. La configuración actual ya está guardada.',
    );
    if (!permiso) return;
    await trabajar('Grabando y comprobando. No toques el cable…', async () => {
      const r = await post('/codificacion/grabar', { plan: plan.plan, confirmado: true });
      lectura = r.lectura;
      fichaConfirmada = null;
      elegidos.clear();
      pintar();
      const ul = node('ul');
      for (const c of r.cambios)
        ul.append(node('li', c.titulo + ': ' + c.ahoraTexto + (c.hecho ? '' : ' (sin cambiar)')));
      for (const d of r.diferencias ?? [])
        ul.append(
          node(
            'li',
            d.titulo + ': debía ser «' + d.esperadoTexto + '» y es «' + d.ahoraTexto + '»',
          ),
        );
      aviso.replaceChildren(
        node(
          'strong',
          r.grabado
            ? 'Grabado y comprobado en el coche.'
            : 'No ha quedado como se pidió. ' + (r.fallo ?? ''),
        ),
        ul,
        ...(r.avisos ?? []).map((x) => node('p', x)),
        node(
          'span',
          lectura.rescate
            ? 'Quita y pon el contacto y comprueba las agujas.' +
                (lectura.rescate.deshacer?.posible
                  ? ' Si no te convence, usa «Deshacer la última reparación».'
                  : '')
            : 'Quita y pon el contacto. Si no te convence, usa «Recuperar opciones de codificación compatibles».',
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
  leerRescate.addEventListener('click', () => void reparar());
  volcado.addEventListener('change', () => void abrirVolcado());
  grabar.addEventListener(
    'click',
    () =>
      void preparar('/codificacion/preparar', {
        modulo: lectura.rescate ? { id: lectura.modulo.id, fichaConfirmada } : lectura.modulo.id,
        lectura: lectura.lectura,
        cambios: [...elegidos].map(([clave, valor]) => ({ clave, valor })),
      }),
  );
  contar();
  return function limpiarCodificacion() {
    lectura = fichaConfirmada = null;
    elegidos.clear();
    buscar.value = volcado.value = aviso.textContent = '';
    rescate.hidden = true;
    pintar();
    contar();
  };
}
