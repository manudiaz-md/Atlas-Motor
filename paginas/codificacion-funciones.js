'use strict';
(() => {
  const cat = globalThis.TitanCatalogoCodificacion;
  const sesion = globalThis.TitanPreferencias.crearSesion(cat);
  const el = (id) => document.getElementById(id);
  const select = el('modulo'),
    busca = el('buscar'),
    aviso = el('aviso');
  const dialogo = el('dialogo'),
    pin = el('pin');
  const pendientes = Object.create(null);
  let plan = null,
    filaLeida = null;
  const fuera = [
    ['dsc', 'Frenos DSC', 'No se ensayan opciones de frenos o estabilidad.'],
    ['airbag', 'Airbag', 'Sin preferencias no críticas comprobadas.'],
    ['ews', 'Inmovilizador', 'Sin funciones de seguridad ni autenticación.'],
    ['dwa', 'Alarma DWA', 'Sin respuesta simulada verificada; no se ofrecen opciones.'],
    ['otros', 'Otros módulos', 'Equipamiento y respuesta no comprobados.'],
  ];
  const nodo = (tag, text, clase) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (clase) n.className = clase;
    return n;
  };
  const id = () => select.value;
  const datos = () => cat.modulos[id()];
  const limpiarRevision = () => {
    plan = null;
    el('revision').hidden = true;
  };
  const palabras = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase();
  const option = (valor, label) => {
    const o = nodo('option', label);
    o.value = valor;
    return o;
  };
  const nombreOpcion = (f, v) => f.opciones.find((o) => o.id === v)?.nombre ?? 'No disponible';
  for (const [k, v] of Object.entries(cat.modulos)) select.append(option(k, v.nombre));
  for (const { id, nombre, motivo, referencias } of cat.candidatas) {
    select.append(option(id, nombre + ' · Sin opciones'));
    const li = nodo('li', nombre + ': ' + motivo + ' Montaje no comprobado.');
    if (referencias.length) {
      const detalle = nodo('details');
      detalle.append(nodo('summary', 'Referencias y huellas SHA-256'));
      const lista = nodo('ul');
      referencias.forEach(({ archivo }) => lista.append(nodo('li', archivo + ' · ' + cat.fuentes[archivo])));
      detalle.append(lista);
      li.append(detalle);
    }
    el('fuentes').append(li);
  }
  for (const [k, v, razon] of fuera) {
    select.append(option(k, v + ' · Sin opciones'));
    el('fuentes').append(nodo('li', v + ': ' + razon));
  }
  for (const { nombre, archivo } of Object.values(cat.modulos))
    el('fuentes').append(nodo('li', nombre + ': metadatos de ' + archivo + '.'));
  el('fuentes').append(
    nodo(
      'li',
      cat.recuentoInventario +
        ' archivos en el inventario; huella del catálogo: ' +
        cat.huella +
        '.',
    ),
  );
  const servido =
    location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname);
  el('volver').hidden = !servido;
  function pintaPreferencias() {
    const d = datos();
    el('preferencias').hidden = !d || filaLeida !== id();
    el('leer').disabled = !d;
    el('exportar-modulo').disabled = !d || !pendientes[id()];
    if (!d || filaLeida !== id()) return;
    const listado = el('lista');
    listado.replaceChildren();
    const q = palabras(busca.value);
    const grupos = new Map(),
      desconocidas = [];
    for (const f of d.funciones) {
      if (q && !palabras([f.tema, f.titulo, f.descripcion, f.clave].join(' ')).includes(q))
        continue;
      if (!f.editable) {
        desconocidas.push(f);
        continue;
      }
      const carta = nodo('article', null, 'preferencia');
      const etiqueta = nodo('label', 'Valor de simulación');
      const elegir = nodo('select');
      for (const o of f.opciones)
        elegir.append(
          option(o.id, o.nombre + (o.id === f.fabricaDemo ? ' · Fábrica de ejemplo' : '')),
        );
      elegir.value = pendientes[id()][f.clave];
      elegir.addEventListener('change', () => {
        pendientes[id()][f.clave] = elegir.value;
        limpiarRevision();
      });
      etiqueta.append(elegir);
      const ref = nodo('details');
      ref.append(
        nodo('summary', 'Referencia original'),
        nodo(
          'small',
          f.clave +
            ' · ' +
            d.archivo +
            (f.sinTraducir.length ? ' · No interpretado: ' + f.sinTraducir.join(', ') : ''),
        ),
      );
      carta.append(nodo('h3', f.titulo), nodo('p', f.descripcion), etiqueta, ref);
      if (!grupos.has(f.tema)) grupos.set(f.tema, []);
      grupos.get(f.tema).push(carta);
    }
    for (const [tema, cartas] of grupos) {
      const area = nodo('div', null, 'tema'),
        grid = nodo('div', null, 'grid');
      grid.append(...cartas);
      area.append(nodo('h3', tema), grid);
      listado.append(area);
    }
    if (desconocidas.length) {
      const bloque = nodo('details'),
        lista = nodo('ul');
      for (const f of desconocidas)
        lista.append(nodo('li', f.clave + ' · ' + f.sinTraducir.join(', ')));
      bloque.append(
        nodo('summary', 'Sin traducir · Solo consulta'),
        nodo('p', 'No se conoce su efecto con certeza. No se pueden editar.'),
        lista,
      );
      listado.append(bloque);
    }
    if (!grupos.size && !desconocidas.length)
      listado.append(nodo('p', 'No se encontraron funciones para esa búsqueda.'));
  }
  function mensaje(texto) {
    aviso.textContent = texto;
  }
  function seleccionar() {
    filaLeida = null;
    busca.value = '';
    limpiarRevision();
    el('respuesta').textContent = datos()
      ? 'Sin leer en esta vista.'
      : (cat.candidatas.find((x) => x.id === id())?.motivo ?? 'Sin respuesta simulada. No hay opciones.');
    pintaPreferencias();
  }
  function leer() {
    try {
      const r = sesion.leer(id());
      pendientes[id()] ??= r.actual;
      filaLeida = id();
      el('respuesta').textContent = datos().nombre + ' · Lectura de simulación; no es el vehículo.';
      el('copia').textContent = 'Copia de respaldo guardada en la memoria de esta sesión.';
      pintaPreferencias();
    } catch (e) {
      mensaje(e.message);
    }
  }
  function vista(rollback) {
    try {
      plan = rollback ? sesion.deshacer(id()) : sesion.previa(id(), pendientes[id()]);
      const ul = el('cambios');
      ul.replaceChildren();
      for (const c of plan.cambios) {
        const f = datos().funciones.find((x) => x.clave === c.clave);
        ul.append(
          nodo(
            'li',
            f.titulo + ': ' + nombreOpcion(f, c.antes) + ' → ' + nombreOpcion(f, c.despues),
          ),
        );
      }
      if (!plan.cambios.length) ul.append(nodo('li', 'No hay cambios.'));
      el('confirmar').disabled = !plan.cambios.length;
      el('revision').hidden = false;
      el('revision-titulo').focus();
    } catch (e) {
      mensaje(e.message);
    }
  }
  function mostrarPin() {
    if (sesion.pinBloqueado()) {
      mensaje('PIN bloqueado. Reinicia la sesión de simulación para continuar.');
      return;
    }
    pin.value = '';
    el('pin-error').textContent = '';
    el('pin-titulo').textContent = sesion.tienePin()
      ? 'Confirmar cambios ficticios'
      : 'Crear PIN de sesión ficticia';
    el('pin-contexto').textContent = sesion.tienePin()
      ? 'Se aplicará solo el módulo de la vista previa, en memoria.'
      : 'Debes repetir el PIN para confirmar. La IA no puede aprobar.';
    dialogo.showModal();
    pin.focus();
  }
  function descargar(nombre, x) {
    const u = URL.createObjectURL(
      new Blob([JSON.stringify(x, null, 2)], { type: 'application/json' }),
    );
    const a = nodo('a');
    a.href = u;
    a.download = nombre + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 2500);
  }
  select.addEventListener('change', seleccionar);
  el('leer').addEventListener('click', leer);
  busca.addEventListener('input', pintaPreferencias);
  el('fabrica').addEventListener('click', () => {
    pendientes[id()] = sesion.fabrica(id());
    limpiarRevision();
    pintaPreferencias();
  });
  el('previa').addEventListener('click', () => vista(false));
  el('deshacer').addEventListener('click', () => vista(true));
  el('confirmar').addEventListener('click', () => {
    if (plan?.cambios.length) mostrarPin();
  });
  el('cancelar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => {
    pin.value = '';
    el('pin-error').textContent = '';
  });
  el('form-pin').addEventListener('submit', (e) => {
    e.preventDefault();
    const codigo = pin.value;
    pin.value = '';
    try {
      if (!sesion.tienePin()) {
        sesion.configurarPin(codigo);
        el('pin-titulo').textContent = 'Confirma tu PIN';
        el('pin-contexto').textContent = 'Repite el PIN para confirmar el único módulo revisado.';
        pin.focus();
        return;
      }
      if (!plan || plan.id !== id()) throw Error('Revisa primero el módulo.');
      const r = sesion.aplicar(plan, codigo);
      if (!r.verificada) throw Error('La relectura ficticia no coincide.');
      pendientes[id()] = r.releida;
      dialogo.close();
      limpiarRevision();
      pintaPreferencias();
      el('respuesta').textContent =
        'Simulación verificada: la relectura coincide para ' + datos().nombre + '.';
      el('copia').textContent =
        'La copia de la primera lectura se conserva durante toda la sesión.';
      el('leer').focus();
    } catch (error) {
      el('pin-error').textContent = error.message;
      pin.focus();
    }
  });
  const exporta = (modulo) => {
    try {
      descargar(
        'Perfil TITAN ' + (modulo ? cat.modulos[modulo].nombre : 'global'),
        sesion.exportar(modulo, pendientes),
      );
    } catch (e) {
      mensaje(e.message);
    }
  };
  el('descargar-metadatos').addEventListener('click', () =>
    descargar('Catálogo de preferencias TITAN', cat),
  );
  el('exportar-modulo').addEventListener('click', () => exporta(id()));
  el('exportar-todo').addEventListener('click', () => exporta(null));
  el('importar').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      if (f.size > 64 * 1024) throw Error('Perfil demasiado grande.');
      const perfil = sesion.importar(JSON.parse(await f.text()));
      for (const [key, val] of Object.entries(perfil)) pendientes[key] = val;
      limpiarRevision();
      pintaPreferencias();
      mensaje('Perfil cargado solo como borrador. Lee y revisa cada módulo antes de aplicar.');
    } catch {
      mensaje('No se pudo abrir un perfil compatible de este catálogo.');
    }
  });
  const moduloEnlace = /^#([a-z]+)$/.exec(location.hash)?.[1];
  if ([...select.options].some((o) => o.value === moduloEnlace)) select.value = moduloEnlace;
  seleccionar();
})();
