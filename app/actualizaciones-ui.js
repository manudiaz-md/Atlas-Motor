'use strict';
(() => {
  const panel = document.getElementById('actualizaciones');
  if (!panel) return;
  const get = (name) => document.getElementById('actualizaciones-' + name);
  const fields = ['actual', 'anterior', 'disponible', 'preparada'];
  const actions = ['buscar', 'preparar', 'instalar', 'restaurar'];
  let state = {};
  let busy = false;

  async function request(action, body) {
    const key = JSON.parse(document.getElementById('rev6-session').textContent);
    const options = { method: action === 'estado' ? 'GET' : 'POST', headers: { 'X-Session': key } };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const response = await fetch('/actualizaciones/' + action, options);
    const data = await response.json();
    if (!response.ok || data.ok === false) {
      const error = data.error || data.mensaje;
      throw new Error(typeof error === 'string' ? error : 'No se pudo completar la operación.');
    }
    return data;
  }

  function render() {
    for (const field of fields) get(field).textContent = state[field] || '—';
    const blocked = busy || state.habilitada !== true || Boolean(state.pendiente);
    get('buscar').disabled = blocked;
    get('preparar').disabled = blocked || !state.disponible;
    get('instalar').disabled = blocked || !state.puedeInstalar || !state.stageId;
    get('restaurar').disabled = blocked || !state.puedeInstalar || !state.anterior;
    get('cambios').textContent = state.cambios || '';
    get('cambios').hidden = !state.cambios;
  }

  function apply(action, data) {
    if (action === 'estado') {
      state.actual = data.instalada;
      state.anterior = data.anterior;
      state.pendiente = data.pendiente;
      state.habilitada = data.disponible;
      state.puedeInstalar = data.puedeInstalar === true;
      state.aviso = data.aviso;
    } else if (action === 'buscar') {
      state.disponible = data.version;
      state.cambios = data.cambios;
    } else if (action === 'preparar') {
      state.preparada = data.version;
      state.stageId = data.stageId;
    } else if (data.pendiente) {
      state.pendiente = data.pendiente;
    }
  }
  async function perform(action, body) {
    if (busy) return;
    busy = true;
    render();
    get('mensaje').textContent = 'Comprobando…';
    try {
      if (action === 'buscar') {
        state.disponible = null;
        state.cambios = '';
      }
      const data = await request(action, body);
      apply(action, data);
      const aviso = state.aviso;
      if (action === 'estado' && !state.pendiente && typeof aviso?.version === 'string') {
        if (aviso.codigo === 'revertido') {
          get('mensaje').textContent = 'TITÁN volvió a la versión ' + aviso.version + '.';
          return;
        }
        if (aviso.codigo === 'actualizado') {
          get('mensaje').textContent = 'TITÁN actualizado a la versión ' + aviso.version + '.';
          return;
        }
      }
      get('mensaje').textContent =
        data.mensaje ||
        {
          estado: state.pendiente
            ? 'Hay un cambio pendiente. Cierra TITÁN para continuarlo.'
            : state.habilitada
              ? state.puedeInstalar
                ? 'Estado de actualización comprobado.'
                : 'Puedes buscar, descargar y verificar actualizaciones. Instalar y restaurar están desactivados hasta completar las pruebas en Windows.'
              : 'El actualizador no está disponible en esta instalación.',
          buscar: state.disponible
            ? 'Hay una actualización disponible.'
            : 'No hay una actualización disponible.',
          preparar: state.puedeInstalar
            ? 'Descarga verificada. Todavía no se ha instalado.'
            : 'Descarga verificada. La instalación y la restauración quedan desactivadas hasta completar las pruebas en Windows.',
          instalar:
            'Instalación pendiente. Cierra TITÁN para continuar. Vuelve a abrirlo para comprobar la versión.',
          restaurar:
            'Restauración pendiente. Cierra TITÁN para continuar. Vuelve a abrirlo para comprobar la versión.',
        }[action];
    } catch (error) {
      get('mensaje').textContent = 'No se completó: ' + error.message;
    } finally {
      busy = false;
      render();
    }
  }

  const handlers = {
    buscar: () => perform('buscar'),
    preparar: () => {
      if (state.disponible) return perform('preparar', { version: state.disponible });
    },
    instalar: () => {
      if (
        state.stageId &&
        window.confirm(
          '¿Instalar la actualización preparada? Después tendrás que cerrar TITÁN para que se aplique.',
        )
      ) {
        return perform('instalar', { stageId: state.stageId });
      }
    },
    restaurar: () => {
      if (state.anterior && window.confirm('¿Restaurar la versión anterior de TITÁN?'))
        return perform('restaurar');
    },
  };
  for (const action of actions) {
    get(action).addEventListener('click', () => {
      if (!get(action).disabled && !busy) handlers[action]();
    });
  }
  render();
  perform('estado');
})();
