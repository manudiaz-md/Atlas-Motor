'use strict';
/* Mods y upgrades: buscador, filtros y ficha con material y pasos que se marcan.
   Las marcas se guardan solo en este equipo. Todo se pinta como texto, nunca como HTML. */
function crearControlMods({ byId, enviar, node, button, errText }) {
  const panel = byId('mods-panel'),
    aviso = byId('mods-aviso'),
    CLAVE = 'titan-mods';
  const TONO = { viable: 'ok', reforma: 'warning', circuito: 'warning', no_recomendable: 'danger' };
  let catalogo = null,
    cargando = false;
  const filtro = { buscar: '', grupo: '', estado: '' };

  const llano = (t) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const bloque = (clase, ...hijos) => {
    const d = node('div', null, clase);
    d.append(...hijos.filter(Boolean));
    return d;
  };
  const caja = (titulo, ...hijos) => bloque('sub', node('h2', titulo), ...hijos);
  function lista(textos, tipo = 'ul') {
    const l = node(tipo);
    for (const t of textos) l.append(node('li', t));
    return l;
  }
  function dibujo(id) {
    const NS = 'http://www.w3.org/2000/svg',
      s = document.createElementNS(NS, 'svg'),
      u = document.createElementNS(NS, 'use');
    s.setAttribute('class', 'icono');
    s.setAttribute('aria-hidden', 'true');
    u.setAttribute('href', '#' + id);
    s.append(u);
    return s;
  }

  /* ---------- Marcas de material y pasos ---------- */
  function leerMarcas() {
    try {
      const m = JSON.parse(localStorage.getItem(CLAVE));
      return m && typeof m === 'object' ? m : {};
    } catch {
      return {};
    }
  }
  function guardarMarcas(todas) {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(todas));
    } catch {
      aviso.textContent =
        'Este equipo no deja guardar las marcas. Sigue marcando, pero se perderán.';
    }
  }
  // Se guarda el texto y no la posición: si la ficha cambia, no se marca otra cosa.
  function marcables(id, textos, tipo) {
    const hechas = new Set(leerMarcas()[id] ?? []);
    const l = node(tipo, null, 'mods-lista');
    for (const [i, t] of textos.entries()) {
      const casilla = node('input'),
        etiqueta = node('label');
      casilla.type = 'checkbox';
      casilla.checked = hechas.has(t);
      casilla.addEventListener('change', () => {
        const todas = leerMarcas(),
          mias = new Set(todas[id] ?? []);
        if (casilla.checked) mias.add(t);
        else mias.delete(t);
        todas[id] = [...mias];
        guardarMarcas(todas);
      });
      etiqueta.append(casilla, node('span', tipo === 'ol' ? i + 1 + '. ' + t : t));
      const li = node('li');
      li.append(etiqueta);
      l.append(li);
    }
    return l;
  }

  /* ---------- Ficha ---------- */
  function conexiones(m) {
    if (!m.conexiones.length) return null;
    return caja(
      'Conexiones confirmadas',
      node('p', 'Confirma cada cable con el esquema de tu coche y el polímetro.'),
      lista(m.conexiones.map((c) => c.punto + ': ' + c.dato)),
    );
  }
  function fuentes(m) {
    const l = node('ul');
    for (const f of m.fuentes) {
      const li = node('li'),
        a = node('a', f.titulo);
      a.href = f.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      li.append(a, node('span', '. ' + f.respalda));
      l.append(li);
    }
    return caja('Fuentes', l, node('p', 'Revisadas el ' + catalogo.revisado + '.', 'muted'));
  }
  function acciones(m) {
    const d = bloque('actions no-imprimir');
    for (const e of m.enlaces) {
      if (e.destino.startsWith('mod:')) {
        d.append(button(e.texto, () => abrir(e.destino.slice(4)), true));
        continue;
      }
      const a = node('a', e.texto, 'pill');
      a.href = e.destino;
      d.append(a);
    }
    d.append(
      button('Imprimir', () => window.print(), true),
      button(
        'Quitar marcas',
        () => {
          const todas = leerMarcas();
          delete todas[m.id];
          guardarMarcas(todas);
          abrir(m.id);
        },
        true,
      ),
    );
    return d;
  }
  function abrir(id) {
    const m = catalogo.mods.find((x) => x.id === id);
    const titulo = node('h2', m.nombre);
    titulo.tabIndex = -1;
    const material = m.material.map(
      (x) => x.que + ' · ' + x.cantidad + (x.ref ? ' · ref. ' + x.ref : ''),
    );
    const volver = button('Ver todos los mods', () => portada(m.id), true);
    volver.classList.add('no-imprimir');
    panel.replaceChildren(
      volver,
      bloque(
        'sub',
        titulo,
        bloque(
          'mods-marcas',
          node('span', m.estadoTexto, 'chip ' + TONO[m.estado]),
          node('span', 'Dificultad: ' + m.dificultad, 'chip'),
        ),
        node('p', m.resumen),
        node('p', 'Para qué coches: ' + m.valePara),
        node('p', 'Tiempo: ' + (m.tiempo ?? 'sin un dato fiable') + '.'),
        node('p', 'Precio: ' + (m.coste ?? 'sin un dato fiable, pide presupuesto') + '.'),
        acciones(m),
      ),
      caja('ITV y papeles', node('p', m.itv)),
      caja('Seguridad', lista(m.seguridad)),
      caja('Material', marcables(m.id, material, 'ul')),
      caja('Herramientas', lista(m.herramientas)),
      caja('Pasos', marcables(m.id, m.pasos, 'ol')),
      ...[conexiones(m)].filter(Boolean),
      ...(m.sinConfirmar.length ? [caja('Sin confirmar', lista(m.sinConfirmar))] : []),
      caja('Comprobación final', lista(m.comprobacion)),
      caja(
        'Codificación',
        node('p', m.codificacion.texto),
        m.codificacion.titan
          ? node('p', 'TITÁN puede hacerlo si tu módulo ofrece la opción. Lo verás al leerlo.')
          : null,
      ),
      caja('Cómo volver atrás', node('p', m.volverAtras)),
      fuentes(m),
    );
    titulo.focus();
    panel.scrollIntoView({ block: 'start' });
  }

  /* ---------- Lista y filtros ---------- */
  function tarjeta(m) {
    const b = node('button', null, 'icono-boton');
    b.type = 'button';
    b.dataset.mod = m.id;
    b.append(
      dibujo(catalogo.grupos.find((g) => g.id === m.grupo).icono),
      node('h2', m.nombre),
      node('p', m.resumen),
      node('span', m.estadoTexto, 'chip ' + TONO[m.estado]),
    );
    b.addEventListener('click', () => abrir(m.id));
    return b;
  }
  function pasa(m) {
    const texto = llano(m.nombre + ' ' + m.resumen + ' ' + m.valePara);
    return (
      (!filtro.grupo || m.grupo === filtro.grupo) &&
      (!filtro.estado || m.estado === filtro.estado) &&
      llano(filtro.buscar)
        .split(/\s+/)
        .every((p) => texto.includes(p))
    );
  }
  function pintarLista(sitio, cuenta) {
    const salen = catalogo.mods.filter(pasa);
    cuenta.textContent = salen.length === 1 ? '1 mod' : salen.length + ' mods';
    const partes = [];
    for (const g of catalogo.grupos) {
      const suyos = salen.filter((m) => m.grupo === g.id);
      if (suyos.length)
        partes.push(
          node('h2', g.nombre, 'grupo'),
          bloque('iconos-rejilla', ...suyos.map((m) => tarjeta(m))),
        );
    }
    sitio.replaceChildren(
      ...(partes.length ? partes : [node('p', 'Nada con esos filtros. Prueba con otra palabra.')]),
    );
  }
  function elegir(nombre, todos, opciones, clave, alCambiar) {
    const l = node('label', nombre),
      s = node('select');
    for (const o of [{ id: '', nombre: todos }, ...opciones]) {
      const e = node('option', o.nombre);
      e.value = o.id;
      s.append(e);
    }
    s.value = filtro[clave];
    s.addEventListener('change', () => {
      filtro[clave] = s.value;
      alCambiar();
    });
    l.append(s);
    return l;
  }
  function portada(volverA) {
    const sitio = node('div'),
      cuenta = node('p', null, 'muted'),
      pintar = () => pintarLista(sitio, cuenta);
    cuenta.setAttribute('role', 'status');
    const buscar = node('input'),
      etiqueta = node('label', 'Buscar');
    buscar.type = 'search';
    buscar.placeholder = 'luces, cámara, frenos…';
    buscar.value = filtro.buscar;
    buscar.addEventListener('input', () => {
      filtro.buscar = buscar.value;
      pintar();
    });
    etiqueta.append(buscar);
    panel.replaceChildren(
      bloque(
        'mods-filtros',
        etiqueta,
        elegir('Grupo', 'Todos', catalogo.grupos, 'grupo', pintar),
        elegir(
          'Estado',
          'Todos',
          catalogo.estados.filter((e) => catalogo.mods.some((m) => m.estado === e.id)),
          'estado',
          pintar,
        ),
      ),
      cuenta,
      sitio,
    );
    pintar();
    if (volverA) sitio.querySelector('[data-mod="' + volverA + '"]')?.focus();
  }

  async function cargar() {
    if (location.hash !== '#mods' || catalogo || cargando) return;
    cargando = true;
    aviso.textContent = '';
    try {
      catalogo = await enviar('/mods/lista', {});
      portada();
    } catch (e) {
      aviso.textContent = errText(e);
      panel.replaceChildren(button('Volver a cargar', () => void cargar()));
    } finally {
      cargando = false;
    }
  }
  window.addEventListener('hashchange', () => void cargar());
  void cargar();
}
