'use strict';
const byId = (id) => document.getElementById(id);
const catalog = JSON.parse(byId('rev6-catalog').textContent);
const key = JSON.parse(byId('rev6-session').textContent);
const mode = byId('modo'),
  target = byId('destino'),
  volts = byId('tension'),
  charger = byId('cargador');
const dialog = byId('confirmacion');
const writes = new Set([
  'borrar-averias',
  'aceite',
  'inspeccion',
  'adaptar-mariposa',
  'adaptar-ralenti',
]);
const confirmText = {
  'borrar-averias':
    'Guarda primero las averías y borra la memoria del módulo. Después TITÁN volverá a leerla. Revisa el informe de antes y después; si reaparece una avería, diagnostica su causa.',
  aceite:
    'Reinicia el intervalo de aceite del cuadro. Después revisa el indicador y registra el mantenimiento realizado. No reinicies si no se ha hecho el servicio.',
  inspeccion:
    'Reinicia el intervalo de inspección del cuadro. Después revisa el indicador y registra la inspección realizada.',
  'adaptar-mariposa':
    'Borra los valores aprendidos de la mariposa. Después la DME tendrá que reaprenderlos. Sigue el procedimiento de reaprendizaje de BMW antes de dar el trabajo por terminado.',
  'adaptar-ralenti':
    'Borra los valores aprendidos del ralentí. Después puede quedar inestable mientras la DME reaprende. Comprueba el funcionamiento y sigue el procedimiento de BMW.',
};
const states = new Map();
const modules = [
  ['motor', 'Motor'],
  ['cuadro', 'Cuadro'],
  ['dsc', 'Frenos DSC'],
  ['clima', 'Climatización'],
  ['luces', 'Luces'],
  ['confort', 'Confort'],
  ['airbag', 'Airbag'],
  ['ews', 'EWS'],
];
const actionGroups = [
  ['diagnostico', 'Diagnóstico'],
  ['vivo', 'Datos en vivo'],
  ['pruebas', 'Pruebas'],
  ['servicio', 'Servicio y ajustes'],
];
const kind = (a) => asText(a.tipo).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
function belongs(a) {
  if (['leer-codificacion', 'leer-memoria', 'iniciar-csv', 'guardar-csv'].includes(a.id)) return '';
  switch (kind(a)) {
    case 'lectura':
    case 'borrar averias':
    case 'diagnostico':
      return 'diagnostico';
    case 'datos en vivo':
      return 'vivo';
    case 'prueba':
    case 'pruebas':
    case 'prueba simulada':
      return 'pruebas';
    case 'servicio':
    case 'adaptacion':
    case 'ajuste':
      return 'servicio';
    default:
      return '';
  }
}
function writesAction(a) {
  return (
    !!a &&
    (writes.has(a.id) || ['borrar averias', 'adaptacion', 'servicio', 'ajuste'].includes(kind(a)))
  );
}
function physicalDisabled(a) {
  return (
    !a ||
    a.disponible === false ||
    a.fisico === false ||
    a.soloSimulacion === true ||
    a.nivel === 4 ||
    a.nivelMaximo === 4 ||
    belongs(a) === 'pruebas'
  );
}
function catalogAction(s, id) {
  return s.item.acciones.find((x) => x.id === id);
}
function allowedInView(s, id) {
  const a = catalogAction(s, id);
  if (!a) return ['iniciar-csv', 'guardar-csv'].includes(id) && allowedInView(s, 'datos-vivo');
  if (!belongs(a) && !['iniciar-csv', 'guardar-csv'].includes(id)) return false;
  return currentMode() === 'demo' ? a.demo !== false : !physicalDisabled(a);
}
let busy = false,
  agreedPhysical = false;
const fmt = (v) =>
  typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? 'Sin dato');
const asText = (v) => (typeof v === 'string' && v.trim() ? v : '');
const translation = (v) =>
  asText(v)
    .replace(/^\s*(?:traducci[oó]n orientativa\s*:\s*)+/i, '')
    .trim();
function node(tag, text, className) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = String(text);
  if (className) e.className = className;
  return e;
}
function button(label, fn, secondary = false) {
  const e = node('button', label, secondary ? 'alt' : '');
  e.type = 'button';
  e.addEventListener('click', fn);
  return e;
}
function appendDL(place, pairs) {
  const dl = node('dl');
  for (const [k, v] of pairs) {
    dl.append(node('dt', k), node('dd', v, 'num'));
  }
  place.append(dl);
}
async function post(route, body) {
  const headers = { 'X-Session': key };
  if (body) headers['Content-Type'] = 'application/json';
  const resp = await fetch(route, {
    method: 'POST',
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let data;
  try {
    data = await resp.json();
  } catch {
    throw Error('Respuesta local no disponible.');
  }
  if (!resp.ok) {
    const err = Error(asText(data?.error) || 'No se completó la operación.');
    err.original = data?.original;
    err.orientativa = data?.orientativa;
    throw err;
  }
  return data;
}
const currentMode = () => (mode.value === 'demo' ? 'demo' : 'fisico');
function payload(s, id, confirmed) {
  return {
    modo: currentMode(),
    modulo: s.item.id,
    accion: id,
    destino: target.value,
    tension: currentMode() === 'demo' ? 12.6 : volts.value === '' ? null : Number(volts.value),
    cargador: charger.checked,
    confirmado: writesAction(catalogAction(s, id))
      ? confirmed === true
      : confirmed === true || (currentMode() === 'fisico' && agreedPhysical),
  };
}
function errText(e) {
  const original = asText(e.original),
    translated = translation(e.orientativa);
  return (
    (asText(e.message) || 'Operación no disponible.') +
    (original ? ' Original: ' + original + '.' : '') +
    (translated ? ' Traducción orientativa: ' + translated : '')
  );
}
function renderFaults(place, faults) {
  place.replaceChildren();
  if (!Array.isArray(faults)) {
    place.append(node('p', 'No hay una lectura todavía.'));
    return;
  }
  if (!faults.length) {
    place.append(node('p', 'Sin averías devueltas por esta lectura.', 'good'));
    return;
  }
  for (const f of faults) {
    const block = node('div', null, 'fault');
    block.append(
      node(
        'p',
        'Código ' +
          fmt(f.codigo) +
          (f.frecuencia != null ? ' · frecuencia ' + fmt(f.frecuencia) : '') +
          (f.tipo ? ' · ' + fmt(f.tipo) : ''),
        'muted',
      ),
      node('p', fmt(f.texto)),
      node(
        'p',
        'Traducción orientativa: ' +
          (translation(f.orientativa) || 'Sin equivalencia en el glosario.'),
        'translations',
      ),
    );
    place.append(block);
  }
}
function refresh(s) {
  for (const [id, b] of s.controls) {
    const definition = catalogAction(s, id);
    const available = allowedInView(s, id);
    b.hidden =
      (writesAction(definition) && !s.copia) ||
      (currentMode() === 'fisico' && (definition?.nivel === 4 || definition?.nivelMaximo === 4));
    b.disabled = busy || !available;
    if (definition?.explicacion) b.title = definition.explicacion;
    else b.removeAttribute('title');
  }
  const canLive = allowedInView(s, 'datos-vivo');
  for (const b of [s.play, s.startCsv]) b.disabled = busy || !canLive;
  s.stop.disabled = !s.playing;
  s.saveCsv.disabled = busy || !s.recording;
}
function lock(flag) {
  busy = flag;
  for (const e of [mode, target, volts, charger, byId('cargar-ejemplo'), byId('update')])
    e.disabled = flag;
  for (const s of states.values()) refresh(s);
}
function report(s, r) {
  if (r.identidad && typeof r.identidad === 'object') {
    s.ident.replaceChildren();
    const values = Array.isArray(r.identidad)
      ? r.identidad.map((x) => [x.etiqueta ?? x.clave ?? 'Campo', fmt(x.valor)])
      : Object.entries(r.identidad).map(([k, v]) => [k, fmt(v)]);
    if (r.variante) values.unshift(['Variante', fmt(r.variante)]);
    if (r.origenVariante)
      values.splice(r.variante ? 1 : 0, 0, ['Origen de la variante', fmt(r.origenVariante)]);
    if (values.length) appendDL(s.ident, values);
  }
  if (r.copia) {
    s.copia = r.copia;
    s.copy.replaceChildren(
      node('p', 'Copia guardada', 'good'),
      node('p', fmt(r.copia.archivo), 'muted'),
    );
    if (r.copia.sha256) s.copy.append(node('p', 'SHA-256: ' + fmt(r.copia.sha256), 'muted'));
    if (r.copia.cambios != null)
      s.copy.append(
        node(
          'p',
          Array.isArray(r.copia.cambios)
            ? r.copia.cambios.map(fmt).join('; ')
            : fmt(r.copia.cambios),
        ),
      );
  }
  if (Array.isArray(r.averias)) renderFaults(s.faults, r.averias);
  if (Array.isArray(r.antes) || Array.isArray(r.despues)) {
    const a = node('div'),
      b = node('div');
    renderFaults(a, r.antes);
    renderFaults(b, r.despues);
    s.faults.replaceChildren(node('h3', 'Antes'), a, node('h3', 'Después'), b);
  }
  if (Array.isArray(r.lectura)) {
    s.live.replaceChildren();
    appendDL(
      s.live,
      r.lectura.map((x) => [
        fmt(x.etiqueta ?? x.clave),
        fmt(x.valor) + (x.unidad ? ' ' + x.unidad : ''),
      ]),
    );
    if (Number.isFinite(r.hz))
      s.live.append(
        node(
          'p',
          'Frecuencia real: ' +
            new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(r.hz) +
            ' Hz',
          'muted',
        ),
      );
    else s.live.append(node('p', 'Frecuencia real: esperando más muestras.', 'muted'));
  }
  if (r.archivo)
    s.capture.textContent =
      'Archivo guardado: ' +
      fmt(r.archivo) +
      (r.despuesArchivo ? ' · Después: ' + fmt(r.despuesArchivo) : '');
  if (r.mensaje && r.modo === 'fisico') s.notice.textContent = r.mensaje;
}
async function action(s, id, confirmed = false) {
  if (busy) return false;
  if (!allowedInView(s, id)) {
    s.notice.textContent = 'Acción no disponible en este modo.';
    return false;
  }
  if (currentMode() === 'fisico' && !agreedPhysical) {
    s.notice.textContent = 'Confirma la conexión física antes de continuar.';
    return false;
  }
  lock(true);
  s.notice.textContent = '';
  try {
    const r = await post('/taller/accion', payload(s, id, confirmed));
    report(s, r);
    if (id === 'iniciar-csv') {
      s.recording = true;
      s.capture.textContent = 'Grabando muestras para CSV.';
    }
    if (id === 'guardar-csv') s.recording = false;
    s.result.textContent =
      (r.modo === 'demo' ? 'Simulación · ' : '') +
      'Operación completada: ' +
      (s.item.acciones.find((a) => a.id === id)?.nombre || id) +
      '.';
    return true;
  } catch (e) {
    s.notice.textContent = errText(e);
    return false;
  } finally {
    lock(false);
  }
}
function requestConfirm(title, text) {
  byId('confirm-title').textContent = title;
  byId('confirm-body').textContent = text;
  return new Promise((resolve) => {
    dialog.returnValue = 'cancelar';
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirmar'), {
      once: true,
    });
    dialog.showModal();
  });
}
async function choose(s, id) {
  const definition = catalogAction(s, id);
  if (!allowedInView(s, id) || (writesAction(definition) && !s.copia)) return;
  if (writesAction(definition)) {
    const accepted = await requestConfirm(
      definition?.nombre || 'Confirmar acción',
      (currentMode() === 'demo' ? 'SIMULACIÓN. ' : '') +
        (confirmText[id] || 'Revisa el estado del módulo antes y después.'),
    );
    if (!accepted) return;
  }
  await action(s, id, writesAction(definition));
}
function stopPolling(s) {
  s.playing = false;
  clearTimeout(s.timer);
  refresh(s);
}
function playPolling(s) {
  if (s.playing) return;
  for (const other of states.values()) if (other !== s) stopPolling(other);
  s.playing = true;
  refresh(s);
  const tick = async () => {
    if (!s.playing) return;
    const interval = 1000 * Math.max(0.2, Math.min(60, Number(s.every.value) || 1));
    if (!busy && !(await action(s, 'datos-vivo'))) {
      stopPolling(s);
      return;
    }
    if (s.playing) s.timer = setTimeout(tick, interval);
  };
  void tick();
}
function makeSection(item, index) {
  const section = node('section');
  section.id = item.id;
  section.tabIndex = -1;
  const title = node('h2', item.nombre);
  title.id = 'titulo-' + item.id;
  section.setAttribute('aria-labelledby', title.id);
  section.append(node('span', 'MÓDULO ' + String(index + 1).padStart(2, '0'), 'kicker'), title);
  const groups = node('div', null, 'job-groups'),
    note = node('p', '', 'note result'),
    result = node('p', '', 'good result'),
    evidence = node('p', '', 'muted');
  note.role = 'status';
  result.role = 'status';
  const grid = node('div', null, 'panels');
  const card = (name, placeholder) => {
    const box = node('div', null, 'sub'),
      place = node('div');
    box.append(node('h3', name), place);
    place.append(node('p', placeholder));
    grid.append(box);
    return place;
  };
  const info = card('Identificación', 'Aún sin identificar.'),
    copy = card('Copia de la sesión', 'Aún no hay copia guardada.'),
    faults = card('Averías', 'Aún sin leer.'),
    live = card('Datos en vivo', 'Aún no hay muestras.');
  const line = node('div', null, 'control-row tools'),
    every = node('input');
  every.type = 'number';
  every.min = '.2';
  every.max = '60';
  every.step = '.1';
  every.value = '1';
  const el = node('label', 'Intervalo (s) ');
  el.append(every);
  line.append(el);
  const s = {
    item,
    controls: new Map(),
    copia: null,
    recording: false,
    playing: false,
    timer: null,
    ident: info,
    copy,
    faults,
    live,
    capture: evidence,
    notice: note,
    result,
    every,
  };
  for (const [group, label] of actionGroups) {
    const actions = item.acciones.filter((a) => belongs(a) === group);
    if (!actions.length) continue;
    const groupBox = node('div', null, 'job-group'),
      groupButtons = node('div', null, 'actions');
    groupBox.dataset.grupo = group;
    groupBox.append(node('h3', label), groupButtons);
    for (const a of actions) {
      const b = button(a.nombre, () => choose(s, a.id), writesAction(a));
      b.dataset.accion = a.id;
      groupButtons.append(b);
      s.controls.set(a.id, b);
    }
    if (group === 'pruebas')
      groupBox.append(node('small', 'Ensayo simulado. No tiene efecto sobre el vehículo.'));
    groups.append(groupBox);
  }
  s.play = button('Iniciar lectura periódica', () => playPolling(s), true);
  s.stop = button('Detener lectura', () => stopPolling(s), true);
  s.startCsv = button('Grabar CSV', () => action(s, 'iniciar-csv'), true);
  s.saveCsv = button('Guardar CSV', () => action(s, 'guardar-csv'), true);
  line.append(s.play, s.stop, s.startCsv, s.saveCsv);
  const pendientes = node('div', null, 'muted pending-list');
  if (item.pendientes?.length) {
    const ul = node('ul');
    for (const p of item.pendientes) {
      const title = asText(p.nombre ?? p.titulo ?? p.id) || 'Trabajo sin ficha';
      const why = asText(p.falta ?? p.explicacion ?? p.nota);
      ul.append(node('li', title + (why ? ' · ' + why : '')));
    }
    pendientes.append(node('h3', 'Pendiente de ficha'), ul);
  }
  if (s.controls.size) {
    section.append(groups, note, result, grid);
    if (item.acciones.some((a) => a.id === 'datos-vivo')) section.append(line, evidence);
  } else {
    section.append(node('p', 'No hay trabajos con ficha aprobada para ejecutar en TITÁN.', 'note'));
  }
  if (item.pendientes?.length) section.append(pendientes);
  if (Array.isArray(item.candidatas) && item.candidatas.length) {
    const details = node('details', null, 'candidate-list'),
      ul = node('ul');
    details.append(
      node('summary', 'Candidatas del inventario · sin resolver'),
      node(
        'p',
        'La variante del módulo no se selecciona automáticamente. Una referencia candidata no acredita compatibilidad ni autoriza ejecutar trabajos.',
      ),
    );
    for (const c of item.candidatas) {
      const name =
        typeof c === 'string'
          ? c
          : [c?.sgbd ?? c?.prg ?? c?.id ?? c?.archivo, c?.nombre]
              .filter((v) => asText(v))
              .join(' · ');
      const note = asText(c?.nota ?? c?.evidencia ?? c?.falta ?? c?.estado);
      if (name) ul.append(node('li', name + (note ? ' — ' + note : '')));
    }
    if (ul.children.length) {
      details.append(ul);
      section.append(details);
    }
  }
  if (item.banco)
    section.append(
      node(
        'p',
        'Pieza de banco disponible. La primera escritura de cada tipo se comprueba allí.',
        'muted',
      ),
    );
  byId('modulos').append(section);
  states.set(item.id, s);
  refresh(s);
}
const catalogById = new Map(catalog.map((item) => [item.id, item]));
modules.forEach(([id, nombre], index) => {
  const item = catalogById.get(id);
  makeSection(
    {
      ...item,
      id,
      nombre: item?.nombre || nombre,
      acciones: Array.isArray(item?.acciones) ? item.acciones : [],
    },
    index,
  );
});
function resetView() {
  for (const s of states.values()) {
    stopPolling(s);
    s.copia = null;
    s.recording = false;
    s.copy.replaceChildren(node('p', 'Aún no hay copia guardada.'));
    s.ident.replaceChildren(node('p', 'Aún sin identificar.'));
    renderFaults(s.faults, null);
    s.live.replaceChildren(node('p', 'Aún no hay muestras.'));
    for (const n of [s.result, s.notice, s.capture]) n.textContent = '';
    refresh(s);
  }
}
mode.addEventListener('change', async () => {
  if (ensayoActivo()) {
    mode.value = 'demo';
    byId('aviso-sesion').textContent = 'Detén o termina antes el ensayo simulado.';
    return;
  }
  byId('ensayo-ui').hidden = currentMode() !== 'demo';
  agreedPhysical = false;
  resetView();
  if (currentMode() !== 'fisico') {
    byId('aviso-sesion').textContent = '';
    return;
  }
  const accepted = await requestConfirm(
    'Activar diagnóstico con conexión física',
    'TITÁN leerá los módulos del catálogo que elijas. Verás su identificación, averías o datos en vivo cuando estén disponibles, sin borrar ni escribir. Si se bloquea, revisa el cable, la tensión y el aviso antes de repetir.',
  );
  if (!accepted) {
    mode.value = 'demo';
    byId('ensayo-ui').hidden = false;
  } else agreedPhysical = true;
  byId('aviso-sesion').textContent = accepted
    ? 'Conexión física autorizada para esta sesión. Las escrituras requieren su propia confirmación.'
    : '';
  resetView();
});
target.addEventListener('change', resetView);
byId('update').addEventListener('click', async () => {
  const p = byId('estado');
  p.textContent = 'Comprobando cable y configuración local…';
  try {
    const data = await post('/estado');
    p.textContent =
      (data.k ? 'K+DCAN detectado en COM1.' : 'No se detecta K+DCAN en COM1.') +
      ' ' +
      (data.ok ? 'Configuración de EDIABAS comprobada.' : 'EDIABAS no está comprobado.') +
      (volts.value !== ''
        ? ' Tensión declarada: ' + volts.value.replace('.', ',') + ' V.'
        : ' Tensión no indicada.');
  } catch (e) {
    p.textContent = errText(e);
  }
});
byId('cargar-ejemplo').addEventListener('click', async () => {
  const s = states.get('motor') || states.values().next().value;
  if (!s || busy) return;
  if (currentMode() !== 'demo') {
    agreedPhysical = false;
    mode.value = 'demo';
    byId('aviso-sesion').textContent = '';
    byId('ensayo-ui').hidden = false;
    resetView();
  }
  for (const id of ['identificar', 'leer-averias', 'datos-vivo']) if (!(await action(s, id))) break;
  document.getElementById('motor')?.scrollIntoView();
});
document.querySelectorAll('button[data-app]').forEach((b) =>
  b.addEventListener('click', async () => {
    const n = byId('aviso-programas');
    try {
      n.textContent = (await post('/' + b.dataset.app)).message;
    } catch (e) {
      n.textContent = errText(e);
    }
  }),
);

const ensayoUI = { state: null, busy: false, timer: null };
const ensayoActivo = () => ensayoUI.state?.estado === 'en curso';
const ensayoSelect = byId('ensayo-tipo');
const ensayoInputs = [...document.querySelectorAll('[data-ensayo-condicion]')];
const ensayoCopy = {
  actuador:
    'Se representa únicamente un actuador de ejemplo, con tiempo limitado y parada visible. No se envía ningún trabajo.',
  calibracion:
    'Se compararán dos valores angulares ficticios, antes y después. No se calibra ningún sensor.',
  purga:
    'Se avanzará por fases ficticias, sin orden real de ruedas, instrucciones hidráulicas ni actuación del ABS.',
};
function ensayoRender() {
  const r = ensayoUI.state,
    active = ensayoActivo();
  const phase = Number.isInteger(r?.paso) && Array.isArray(r?.pasos) ? r.pasos[r.paso] : '';
  ensayoSelect.disabled = active || ensayoUI.busy;
  byId('ensayo-iniciar').disabled = active || ensayoUI.busy;
  byId('ensayo-paso').hidden = !(active && r?.tipo !== 'actuador');
  byId('ensayo-paso').disabled = ensayoUI.busy;
  byId('ensayo-parar').hidden = !(active && r?.paradaVisible);
  byId('ensayo-parar').disabled = ensayoUI.busy;
  byId('ensayo-estado').textContent =
    (r?.mensaje || '') + (phase ? ' Fase ficticia: ' + phase + '.' : '');
  byId('ensayo-tiempo').textContent =
    active && Number.isFinite(r?.restanteMs)
      ? 'Tiempo restante: ' + Math.ceil(r.restanteMs / 1000) + ' s.'
      : '';
  const result = byId('ensayo-resultados');
  result.replaceChildren();
  const pairs = [];
  for (const [name, value] of [
    ['Antes', r?.antes],
    ['Después', r?.despues],
  ])
    if (value && typeof value === 'object')
      pairs.push([name, fmt(value.valor) + ' ' + fmt(value.unidad) + ' (ficticio)']);
  if (pairs.length) appendDL(result, pairs);
}
async function ensayoAccion(accion, confirmed = false) {
  if (currentMode() !== 'demo' || ensayoUI.busy) return;
  ensayoUI.busy = true;
  if (accion !== 'estado') ensayoRender();
  try {
    const tipo = ensayoSelect.value;
    const condiciones = Object.fromEntries(
      ensayoInputs.map((e) => [e.dataset.ensayoCondicion, e.checked]),
    );
    const body = { modo: 'demo', tipo, accion, confirmado: confirmed, condiciones };
    if (accion === 'paso' && Number.isInteger(ensayoUI.state?.paso))
      body.paso = ensayoUI.state.paso;
    ensayoUI.state = await post('/taller/ensayo', body);
    ensayoRender();
  } catch (e) {
    byId('ensayo-estado').textContent = errText(e);
  } finally {
    ensayoUI.busy = false;
    ensayoSelect.disabled = ensayoActivo();
    byId('ensayo-iniciar').disabled = ensayoActivo();
    byId('ensayo-paso').disabled = false;
    byId('ensayo-parar').disabled = false;
    clearTimeout(ensayoUI.timer);
    if (ensayoActivo() && ensayoUI.state.tipo === 'actuador')
      ensayoUI.timer = setTimeout(() => ensayoAccion('estado'), 350);
  }
}
ensayoSelect.addEventListener('change', () => {
  ensayoUI.state = null;
  for (const label of document.querySelectorAll('[data-ensayo-para]'))
    label.hidden = label.dataset.ensayoPara !== ensayoSelect.value;
  for (const input of ensayoInputs) input.checked = false;
  ensayoRender();
});
byId('simulacion').addEventListener('toggle', () => {
  if (ensayoActivo() && !byId('simulacion').open) byId('simulacion').open = true;
});
byId('ensayo-iniciar').addEventListener('click', async () => {
  if (currentMode() !== 'demo' || ensayoUI.busy || ensayoActivo()) return;
  if (await requestConfirm('Iniciar ensayo simulado', ensayoCopy[ensayoSelect.value]))
    await ensayoAccion('iniciar', true);
});
byId('ensayo-paso').addEventListener('click', () => ensayoAccion('paso', true));
byId('ensayo-parar').addEventListener('click', () => ensayoAccion('parar', true));
