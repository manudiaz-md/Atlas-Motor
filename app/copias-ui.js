'use strict';
/* Copias de cada módulo: qué se ha leído, qué hay guardado y qué falta antes de codificar. */
function crearControlCopias({ byId, post, node, modo, destino }) {
  const tabla = byId('copias-modulos'),
    resumen = byId('copias-resumen'),
    aviso = byId('copias-aviso'),
    selector = byId('copias-modulo'),
    esperar = byId('copias-esperar'),
    cancelar = byId('copias-cancelar'),
    zcs = byId('copias-zcs');
  const CADENCIA_MS = 1500;
  let temporizador = null;

  const enCoche = () => modo() === 'fisico' && destino() === 'coche';
  const nombre = (id) => [...selector.options].find((o) => o.value === id)?.textContent ?? id;

  function celda(columna, texto, chip) {
    const td = node('td');
    td.dataset.col = columna;
    td.append(chip ? node('span', texto, 'chip ' + chip) : texto);
    return td;
  }
  function detalle(m) {
    const partes = [m.origen, m.modo, m.destino, m.compatibilidad].filter(Boolean);
    for (const ref of new Set([m.diagnostico, m.codificacion, m.zcs, m.danada].filter(Boolean)))
      partes.push(
        ref.archivo +
          ' · ' +
          (ref.integra === true ? 'huella comprobada' : 'integridad sin acreditar'),
      );
    if (m.codificacion?.integra)
      partes.push(
        'Codificación guardada' +
          (m.codificacion.opciones ? ' (' + 'opciones: ' + m.codificacion.opciones + ').' : '.'),
      );
    if (m.zcs?.integra) partes.push('ZCS guardado.');
    if (m.diagnostico) partes.push('Identificación y averías guardadas.');
    if (m.falta) partes.push(m.falta);
    return partes.join(' ');
  }
  function pintar({ modulos, componentesReunidos, zcsCoinciden }) {
    const estilos = {
      'copia dañada': 'warning',
      'solo diagnóstico': 'warning',
      'sin copia': 'unread',
    };
    tabla.replaceChildren(
      ...modulos.map((m) => {
        const tr = node('tr');
        tr.append(
          celda('Módulo', m.nombre),
          celda('Copia', m.tipo[0].toUpperCase() + m.tipo.slice(1), estilos[m.tipo]),
          celda('Lectura', m.leido ? 'Leído' : 'Sin leer'),
          celda('Detalle', detalle(m)),
        );
        return tr;
      }),
    );
    if (!selector.options.length)
      selector.append(
        ...modulos
          .filter((m) => m.usaTraza)
          .map((m) => {
            const opcion = node('option', m.nombre);
            opcion.value = m.id;
            return opcion;
          }),
      );
    const pendientes = modulos.filter((m) => !m.componentesReunidos).length;
    resumen.textContent = !enCoche()
      ? 'Estás practicando sin coche. Las copias de codificación son del coche.'
      : zcsCoinciden === false
        ? 'El ZCS del EWS y el del cuadro no coinciden. Vuelve a leer los dos antes de codificar.'
        : componentesReunidos
          ? 'Archivos reunidos. Restauración física sin verificar.'
          : pendientes +
            ' módulos con archivos pendientes. No hay una copia completa restaurable acreditada.';
  }
  function controles(esperando) {
    esperar.disabled = selector.disabled = esperando || !enCoche();
    cancelar.disabled = !esperando;
    zcs.querySelector('button').disabled = !enCoche();
  }
  async function actualizar() {
    try {
      pintar(await post('/copias/estado', { modo: modo(), destino: destino() }));
    } catch (e) {
      resumen.textContent = e.message;
    }
    controles(temporizador !== null);
  }
  function detener() {
    clearTimeout(temporizador);
    temporizador = null;
  }
  async function vigilar() {
    try {
      const r = await post('/copias/ncs/revisar', {});
      if (temporizador === null) return;
      if (['esperando', 'escribiendo'].includes(r.estado)) {
        temporizador = setTimeout(vigilar, CADENCIA_MS);
        return;
      }
      aviso.textContent =
        r.estado === 'guardada'
          ? nombre(r.modulo) + ': copia guardada en ' + r.copia.archivo + '.'
          : 'No hay ninguna lectura en espera.';
    } catch (e) {
      aviso.textContent = e.message;
    }
    detener();
    await actualizar();
  }

  esperar.addEventListener('click', async () => {
    controles(true);
    try {
      await post('/copias/ncs/esperar', { modulo: selector.value });
      aviso.textContent =
        'Lee ahora ' +
        nombre(selector.value) +
        ' en NCS Expert. TITÁN guardará la copia al acabar.';
      temporizador = setTimeout(vigilar, CADENCIA_MS);
    } catch (e) {
      aviso.textContent = e.message;
    }
    controles(temporizador !== null);
  });
  cancelar.addEventListener('click', async () => {
    detener();
    try {
      await post('/copias/ncs/cancelar', {});
      aviso.textContent = 'Espera cancelada. No se guardó ninguna copia.';
    } catch (e) {
      aviso.textContent = e.message;
    }
    controles(false);
  });
  zcs.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    try {
      const r = await post('/copias/zcs', Object.fromEntries(new FormData(zcs)));
      aviso.textContent = nombreZcs(r.origen) + ': ZCS guardado en ' + r.copia.archivo + '.';
      zcs.reset();
      await actualizar();
    } catch (e) {
      aviso.textContent = e.message;
    }
  });
  const nombreZcs = (origen) => (origen === 'ews' ? 'EWS' : 'Cuadro');

  window.addEventListener('hashchange', () => {
    if (location.hash === '#copias') void actualizar();
  });
  window.addEventListener('pagehide', detener);
  void actualizar();
}
