'use strict';
const byId = (id) => document.getElementById(id);
const catalog = JSON.parse(byId('rev6-catalog').textContent);
const key = JSON.parse(byId('rev6-session').textContent);
const mode = byId('modo'),
  target = byId('destino'),
  declaracionInmo = byId('inmovilizador'),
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
  ['motor', 'Motor M54B30'],
  ['cuadro', 'Cuadro'],
  ['dsc', 'Frenos'],
  ['clima', 'Climatización'],
  ['luces', 'Luces'],
  ['confort', 'Confort'],
  ['airbag', 'Airbag'],
  ['ews', 'Inmovilizador'],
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
const averiasSinConfirmar = 'Averías: lectura no confirmada en este módulo';
const escrituraSinValidar = 'Bloqueada: lectura en el coche sin validar';
const lszSinConfirmar = 'sin confirmar en el coche';
const lszVerificada = 'verificada en el coche';
const lszOpciones = new Set(['', 'XYZ', 'ja', 'nein', '1', '0']);
function intentosLsz(payload) {
  if (!Array.isArray(payload)) return [];
  return payload.slice(0, 6).flatMap((run) => {
    if (!lszOpciones.has(run?.valor) || !['correcto', 'error'].includes(run?.estado)) return [];
    const detail = typeof run.error === 'string' ? run.error : '';
    const error =
      detail.match(/\b[A-Z]{2,5}-\d{4}\b/)?.[0] ??
      (/\bJOB_STATUS\b/.test(detail) || detail === 'estado de trabajo no válido'
        ? 'estado de trabajo no válido'
        : null);
    return [{ valor: run.valor, estado: run.estado, error }];
  });
}
function lecturaLszVerificada(data, modo, destino) {
  return (
    modo === 'fisico' &&
    destino === 'coche' &&
    data?.modo === 'fisico' &&
    data.modulo === 'luces' &&
    data.accion === 'leer-averias' &&
    data.estadoLectura === lszVerificada &&
    data.grupo === 'd_00d0' &&
    data.origenVariante === 'resolución por grupo EDIABAS' &&
    ['LSZ', 'LSZ_2'].includes(data.variante) &&
    Array.isArray(data.averias)
  );
}
function pintarPruebaLsz(s, intentos = [], verificada = false, variante, fallo) {
  const block = s.lsz;
  if (!block) return;
  const nombre = verificada ? lszVerificada : lszSinConfirmar;
  block.estado.textContent = verificada ? 'Lectura de averías: ' + nombre : averiasSinConfirmar;
  block.estado.className = 'chip ' + (verificada ? 'ok' : 'warning');
  block.resultado.replaceChildren();
  block.resultado.hidden = !intentos?.length && !variante && !fallo;
  if (['LSZ', 'LSZ_2'].includes(variante))
    block.resultado.append(node('p', 'Referencia de diagnóstico: ' + variante + '.', 'muted'));
  if (fallo) block.resultado.append(node('p', fallo, 'note'));
  const registros = intentosLsz(intentos);
  if (!registros.length) return;
  block.resultado.append(node('strong', 'Intentos de lectura'));
  const lista = node('ul');
  for (const { valor, estado, error } of registros) {
    const etiqueta = valor === '' ? 'vacío' : valor;
    lista.append(
      node(
        'li',
        etiqueta +
          ': ' +
          (estado === 'correcto' ? 'correcto' : error ? 'error (' + error + ')' : 'error'),
      ),
    );
  }
  block.resultado.append(lista);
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
    const error = Error(asText(data?.error) || 'No se completó la operación.');
    if (route === '/taller/accion' && body?.modulo === 'luces' && body.accion === 'leer-averias') {
      error.intentosAllBlocks = intentosLsz(data?.intentosAllBlocks);
      error.variante = ['LSZ', 'LSZ_2'].includes(data?.variante) ? data.variante : null;
    }
    throw error;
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
    cargador: charger.checked,
    confirmado: writesAction(catalogAction(s, id))
      ? confirmed === true
      : confirmed === true || (currentMode() === 'fisico' && agreedPhysical),
  };
}
function errText(e) {
  const mensaje = asText(e?.message)
    .replace(/\bALL_BLOCKS\b/gi, 'parámetro de lectura')
    .replace(/\bFS_LESEN\b/gi, 'la lectura de averías')
    .replace(/\bIDENT\b/gi, 'la identificación');
  return etiquetaPublica(mensaje) || 'Operación no disponible.';
}
const { faultStatus, faultDescription, faultCode, faultFrequency, sortFaults } =
  globalThis.titanAverias;
function faultPill(status) {
  return node('span', status.label, 'chip' + (status.tone ? ' ' + status.tone : ''));
}
function renderFaults(place, faults) {
  place.replaceChildren();
  if (!Array.isArray(faults)) {
    place.append(node('p', averiasSinConfirmar));
    return;
  }
  if (!faults.length) {
    place.append(node('p', 'Sin averías devueltas por esta lectura.', 'good'));
    return;
  }
  const wrap = node('div', null, 'fault-table-wrap'),
    table = node('table', null, 'fault-table');
  const head = node('thead'),
    labels = node('tr'),
    body = node('tbody');
  for (const name of ['Código', 'Qué pasa', 'Estado', 'Veces', 'Agente IA']) {
    const cell = node('th', name);
    cell.scope = 'col';
    labels.append(cell);
  }
  head.append(labels);
  for (const f of sortFaults(faults)) {
    const row = node('tr'),
      meaning = node('td'),
      stat = node('td'),
      link = node('a', 'Preguntar a la IA', 'pill');
    link.href = '#agente-ia';
    const status = faultStatus(f);
    meaning.append(node('p', faultDescription(f)));
    if (f.esperableInmoOff === true)
      meaning.append(
        node('small', 'Compatible con el Inmo off declarado; se conserva como evidencia.', 'muted'),
      );
    stat.append(faultPill(status));
    const assistant = node('td');
    assistant.append(link);
    row.append(
      node('td', faultCode(f), 'num'),
      meaning,
      stat,
      node('td', faultFrequency(f), 'num'),
      assistant,
    );
    for (const [i, cell] of [...row.children].entries())
      cell.dataset.col = labels.children[i].textContent;
    body.append(row);
  }
  table.append(head, body);
  wrap.append(table);
  place.append(wrap);
}
function refresh(s) {
  for (const [id, b] of s.controls) {
    const definition = catalogAction(s, id);
    const available = allowedInView(s, id);
    b.hidden =
      (writesAction(definition) && !s.copia) ||
      (currentMode() === 'fisico' && (definition?.nivel === 4 || definition?.nivelMaximo === 4));
    b.disabled = busy || !available;
    const tip = etiquetaPublica(definition?.explicacion);
    if (tip) b.title = tip;
    else b.removeAttribute('title');
  }
  if (s.writeNotice) s.writeNotice.hidden = currentMode() !== 'fisico';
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
  syncHeader();
}
function semanaBorrado(meta, ahora = new Date()) {
  const kw = String(meta?.semana ?? '');
  const jy = String(meta?.ano ?? '');
  if (!/^\d{1,2}$/.test(kw) || !/^\d{4}$/.test(jy)) return null;
  const semana = Number(kw),
    ano = Number(jy);
  if (semana < 1 || semana > 53 || ano < 1990 || ano > ahora.getFullYear()) return null;
  if (semana === 53) {
    const dia = new Date(Date.UTC(ano, 0, 1)).getUTCDay();
    const bisiesto = ano % 4 === 0 && (ano % 100 !== 0 || ano % 400 === 0);
    if (dia !== 4 && !(dia === 3 && bisiesto)) return null;
  }
  return { semana, ano };
}
const camposIdentificacion = Object.freeze({
  ID_BMW_NR: 'Referencia BMW',
  ID_HW_NR: 'Versión de hardware',
  ID_SW_NR: 'Versión de software',
  ID_COD_INDEX: 'Índice de codificación',
  ID_DIAG_INDEX: 'Índice de diagnóstico',
  ID_BUS_INDEX: 'Índice de bus',
  ID_LIEF_NR: 'Número de proveedor',
  ID_AI_NR: 'Índice de modificación',
});
const etiquetaTecnica =
  /\b(?:(?:ID|JOB|F|STATUS|SIM|FS)_[A-Z0-9_]+|ALL_BLOCKS|SGBD)\b|(?:\.prg|\.grp)\b|resoluci[oó]n por grupo/i;
function etiquetaPublica(x) {
  const name = asText(x);
  return etiquetaTecnica.test(name) ? '' : name;
}
function camposIdent(r) {
  const data = r?.identidad;
  if (!data || typeof data !== 'object') return new Map();
  const items = Array.isArray(data) ? data.map((x) => [x?.clave, x?.valor]) : Object.entries(data);
  return new Map(
    items.filter(
      ([, v]) =>
        (typeof v === 'string' && v.trim().length > 0) ||
        (typeof v === 'number' && Number.isFinite(v)),
    ),
  );
}
function perfilGm5(valor) {
  const v = typeof valor === 'string' ? valor.trim().toUpperCase() : '';
  const nombre = {
    ZKE5_LOW: 'básico',
    ZKE5_HIGH: 'confort',
    ZKE5_LOW_LIN: 'básico, con LIN',
    ZKE5_HIGH_LIN: 'confort, con LIN',
  }[v];
  return nombre ? nombre + ' (' + v + ')' : 'No determinado';
}
function referenciaVisible(r) {
  const variante = asText(r?.variante).trim();
  return /^(?:[A-Z0-9_]{2,32})$/i.test(variante) &&
    ![
      'motor',
      'dsc',
      'clima',
      'cuadro',
      'confort',
      'luces',
      'airbag',
      'ews',
      'desconocido',
      'desconocida',
      'sin_dato',
    ].includes(variante.toLowerCase()) &&
    etiquetaPublica(variante)
    ? variante
    : '';
}
function nombreCanal(canal) {
  const etiqueta = etiquetaPublica(canal?.etiqueta);
  return canal?.clave === 'SIM_RUEDA_DI' || etiqueta === 'Rueda delantera izquierda'
    ? 'Velocidad de la rueda delantera izquierda'
    : etiqueta || 'Canal de datos';
}
function datosAveriasVisibles(id, r) {
  if (['sin respuesta', 'no comprobado'].includes(r.estadoInforme)) return null;
  const estado = r.estadoLecturaAverias ?? r.estadoLectura;
  if (
    typeof estado === 'string' &&
    /(?:no confirmad|sin confirmar|no validad|sin validar)/i.test(estado)
  )
    return null;
  if (id === 'luces' && (r.modo !== 'fisico' || estado !== lszVerificada)) return null;
  return Array.isArray(r.averias) ? r.averias : null;
}
function identidadVisible(id, r) {
  const campos = camposIdent(r);
  const values = [];
  if (r.variante && /^(?:[A-Z0-9_]{2,32})$/i.test(r.variante))
    values.push(['Referencia de diagnóstico', fmt(r.variante)]);
  for (const [clave, etiqueta] of Object.entries(camposIdentificacion)) {
    if (campos.has(clave)) values.push([etiqueta, fmt(campos.get(clave))]);
  }
  const fecha = semanaBorrado({
    semana: campos.get('ID_DATUM_KW'),
    ano: campos.get('ID_DATUM_JAHR'),
  });
  if (fecha) values.push(['Fabricación', 'semana ' + fecha.semana + ' de ' + fecha.ano]);
  if (id === 'confort') values.push(['Tipo de módulo', perfilGm5(campos.get('ID_VARIANTE'))]);
  return values;
}
function borradoVisible(meta) {
  const date = semanaBorrado(meta);
  if (!date) return 'Último borrado de averías: no consta una fecha válida.';
  return 'Último borrado de averías: semana ' + date.semana + ' de ' + date.ano + '.';
}
// Guía pasiva. La selección de un PRG no acredita el cableado ni la compatibilidad del BIN.
function fichaBancoDme(r) {
  const panel = node('details');
  const campos = camposIdent(r);
  const perfil = r?.variante === 'MS430DS0' ? 'MS43' : r?.variante === 'MS420DS0' ? 'MS42' : '';
  const evidencia =
    perfil &&
    ['demo', 'fisico'].includes(r.modo) &&
    r.modo === currentMode() &&
    ['ID_BMW_NR', 'ID_HW_NR', 'ID_SW_NR'].every((k) => campos.has(k)) &&
    (!r.estadoInforme || r.estadoInforme === 'ok');
  panel.open = !!r;
  panel.append(node('summary', 'Banco · Conexiones de la DME'));
  if (!evidencia) {
    panel.append(
      node('p', r
        ? 'Identificación incompleta o variante desconocida. Sin asignación de pines.'
        : 'Identifica el motor para consultar su ficha. MS42 y MS43 requieren comprobaciones independientes.'),
      node('p', 'Con el mazo desconectado, comprueba la continuidad y etiqueta ambos extremos.'),
    );
    return panel;
  }
  const demo = r.modo === 'demo';
  panel.append(
    node('h4', (demo ? 'Simulación · ' : 'Referencia de diagnóstico · ') + perfil),
    node('p', 'Compatibilidad eléctrica sin verificar. No alimentes la unidad con esta ficha.'),
    node('p', 'Colores del mazo pendientes. Confirma la referencia de hardware y los números grabados.'),
  );
  if (perfil === 'MS42') {
    panel.append(node('p', 'MS42 pendiente de validación física. No reutilices la configuración de MS43.'));
  } else {
    panel.append(node('p', 'MS43 por programa fijo. No confirma el tipo de cambio, el ZUSB ni un firmware compatible.'));
  }
  if (perfil === 'MS43') {
    const plano = node('table');
    plano.append(node('caption', 'X60001 · Vista de referencia MS43'));
    const signos = ['Libre', 'Revisar', '—', 'K-Line', 'Masa', 'Masa', 'Masa', '30', '87', '—'];
    for (const fila of [[7, 8, 9], [4, 5, 6], [1, 2, 3]]) {
      const tr = node('tr');
      for (const pin of fila) {
        const celda = node('td');
        celda.append(node('strong', pin), node('br'), node('small', signos[pin]));
        tr.append(celda);
      }
      plano.append(tr);
    }
    panel.append(
      node('p', 'Orienta el dibujo por los números moldeados 7 y 1 a la izquierda. Desde el reverso se invierten las columnas.', 'muted'),
      plano,
    );
  }
  const filas = [
    ['X60001 / 7', 'DME-30-P07 · Permanente'],
    ['X60001 / 8', 'DME-87-P08 · Relé principal'],
    ['X60001 / 4', 'DME-GND-P04 · Masa'],
    ['X60001 / 5', 'DME-GND-P05 · Masa'],
    ['X60001 / 6', 'DME-GND-P06 · Masa'],
    ['X60001 / 3', 'DME-K-P03 · K-Line de banco'],
    ['X60001 / 1', 'DME-REV-P01 · Aislar hasta verificar'],
  ];
  if (perfil === 'MS43') {
    filas.push(
      ['X60004 / 32', 'DME-TXD-P32 · Diagnosis alternativa, sin puente'],
      ['X60004 / 36', 'CAN-H-36-09 → Cuadro X11175 / 9'],
      ['X60004 / 37', 'CAN-L-37-10 → Cuadro X11175 / 10'],
    );
  }
  appendDL(panel, filas);
  panel.append(node('p', 'X60005 también tiene nueve vías. Comprueba las guías de X60001 antes de etiquetar.', 'muted'));
  return panel;
}
function casosBancoDme(variante) {
  const panel = node('details');
  const modo = currentMode();
  panel.append(node('summary', 'Casos de taller y tandas · ' + (modo === 'demo' ? 'Simulación' : 'Taller')));
  panel.append(node('p', 'Usa siempre los mismos alias, por ejemplo 330Ci y DME-2. Evita nombres, matrículas y bastidores. Los datos se guardan en este equipo. Cada alta añade una ficha independiente.'));
  function campo(titulo, opciones, limite, ejemplo) {
    const label = node('label', titulo + ' ');
    const el = node(opciones ? 'select' : limite > 100 ? 'textarea' : 'input');
    if (opciones) for (const valor of opciones) el.append(node('option', valor));
    else { el.maxLength = limite; el.placeholder = ejemplo; }
    label.append(el);
    panel.append(label);
    return el;
  }
  const familia = campo('Familia', ['Selecciona', 'MS42', 'MS43']);
  if (['MS420DS0', 'MS430DS0'].includes(variante)) {
    familia.value = variante.slice(0, 4);
    familia.disabled = true;
  }
  const coche = campo('Alias del coche', null, 40, '330Ci');
  const unidad = campo('Alias de la centralita', null, 40, 'DME-2');
  const busca = campo('Buscar en el historial', null, 80, 'VANOS, circuito, confirmado…');
  const lista = node('div');
  const aviso = node('p');
  aviso.setAttribute('role', 'status');
  let revision = 0;
  function base() {
    if (modo !== currentMode()) throw Error('Vuelve a abrir la ficha en el modo actual.');
    if (!['MS42', 'MS43'].includes(familia.value)) throw Error('Selecciona MS42 o MS43.');
    return { modo, familia: familia.value, coche: coche.value.trim(), unidad: unidad.value.trim() };
  }
  function limpiar() { revision++; lista.replaceChildren(); }
  for (const el of [familia, coche, unidad, busca]) el.addEventListener('input', limpiar);
  async function consultar() {
    limpiar();
    const id = revision;
    try {
      const r = await post('/banco/casos', { ...base(), busca: busca.value });
      if (id !== revision || modo !== currentMode()) return;
      lista.append(node('p', 'Coincidencias · ' + r.total + ' (hasta 50 recientes). Archivos no verificables · ' + r.omitidos));
      for (const c of r.casos) {
        const detalle = node('details');
        detalle.append(node('summary', [new Date(c.fecha).toLocaleString('es-ES'), c.coche, c.familia, c.unidad, c.tipo, c.estado].join(' · ')));
        appendDL(detalle, [['Situación', c.contexto], ['Actuación', c.accion], ['Resultado', c.resultado]]);
        lista.append(detalle);
      }
    } catch (e) { if (id === revision) lista.append(node('p', e.message)); }
  }
  panel.append(node('p', 'Deja los alias vacíos para consultar toda la familia. Los estados los indica el técnico.'), button('Consultar historial', consultar, true), lista, node('h4', 'Nuevo caso'));
  const tipo = campo('Trabajo', ['Diagnóstico', 'Reparación', 'Puesta a punto', 'Tanda']);
  const estado = campo('Resultado según el técnico', ['Pendiente', 'Confirmado', 'Descartado']);
  const contexto = campo('Situación inicial', null, 250, 'Síntomas, códigos o circuito y condiciones');
  const accion = campo('Actuación', null, 250, 'Prueba realizada o cambio entre tandas');
  const resultado = campo('Resultado y evidencias', null, 300, 'Medición antes y después, unidades o prueba pendiente');
  const guardar = button('Añadir al historial', async () => {
    const campos = [coche, unidad, tipo, estado, contexto, accion, resultado];
    try {
      const datos = base();
      if (campos.some(el => !el.value.trim())) throw Error('Completa ambos alias y los tres campos del caso.');
      guardar.disabled = true;
      for (const el of campos) el.disabled = true;
      const fijo = familia.disabled;
      familia.disabled = true;
      try {
        await post('/banco/casos/guardar', { ...datos, tipo: tipo.value, estado: estado.value,
          contexto: contexto.value, accion: accion.value, resultado: resultado.value });
      } finally { familia.disabled = fijo; }
      aviso.textContent = 'Caso guardado · ' + datos.coche + ' · ' + datos.unidad;
      contexto.value = accion.value = resultado.value = busca.value = '';
      estado.selectedIndex = 0;
      await consultar();
    } catch (e) { aviso.textContent = e.message; }
    finally {
      guardar.disabled = false;
      for (const el of campos) el.disabled = false;
    }
  });
  panel.append(guardar, aviso);
  return panel;
}
function bibliotecaBancoDme(variante) {
  const panel = node('details');
  panel.append(node('summary', 'Biblioteca de banco · Diagnóstico y tandas'));
  function ficha(titulo, contenido, fuente) {
    panel.append(node('strong', titulo), node('p', contenido));
    if (fuente) panel.append(node('p', fuente, 'muted'));
  }
  ficha('Recepción', 'Fotografía la etiqueta de la DME y anota referencia BMW, hardware y software. Guarda los fallos antes de borrarlos. Si solo tienes la centralita, deja pendientes el cuadro, el cambio y la presencia de EWS en el vehículo.');
  if (variante === 'MS420DS0') {
    ficha('MS42 · Consulta independiente', 'Confirma la versión leída antes de buscar su definición XDF. Pendiente de prueba física en TITÁN. Mantén separadas las lecturas de MS42 y MS43.', 'MS4X · GPL-3.0 · https://github.com/ms4x-net/ms42');
  } else if (variante === 'MS430DS0') {
    ficha('MS43 · Original y calibración', 'Confirma el perfil del BIN. MS4X documenta 430037, 430055, 430056, 430064, 430066 y 430069. Conserva la lectura completa de 512 KiB. La calibración de 64 KiB solo cubre una parte. Contrasta una segunda lectura completa con la primera antes de trabajar en una copia. Si difieren, detente y revisa la lectura.', 'MS4X · Definiciones y documentación GPL-3.0 · https://github.com/ms4x-net/ms43');
    ficha('330Ci · Conversión a manual', 'Registra la caja montada y el cuadro instalado. En el coche, compara el inventario de DME, EGS, DSC y cuadro con el previo a la conversión. Documenta qué módulos responden y los fallos de comunicación. Una ausencia de respuesta requiere comprobación.');
    ficha('Tandas · Referencia de telemetría', 'Anota circuito, sesión, neumáticos y condiciones. Compara el mismo tramo en dos registros con unidades y tiempos comprobados. Revisa primero RPM y temperatura de refrigerante. Marca las muestras perdidas. Esta referencia usa SocketCAN y requiere una interfaz compatible.', 'MIT · https://github.com/Kfro89/e46-telemetry');
  } else {
    ficha('Identificación pendiente', 'Confirma la familia por diagnóstico para consultar su ficha específica. El modelo del coche y el aspecto del conector son insuficientes.');
  }
  panel.append(node('p', 'Guía local de consulta. No descarga archivos, valida mapas ni ejecuta cambios.', 'muted'));
  return panel;
}
function competicionMs43(r) {
  const panel = node('details');
  const aviso = node('p', '', 'muted');
  aviso.setAttribute('role', 'status');
  panel.append(node('summary', 'Competición · Segunda MS43'));
  const campos = camposIdent(r);
  const identificada = r?.modo === 'fisico' && currentMode() === 'fisico' &&
    r.variante === 'MS430DS0' && (!r.estadoInforme || r.estadoInforme === 'ok') &&
    ['ID_BMW_NR', 'ID_HW_NR', 'ID_SW_NR'].every((k) => campos.has(k));
  function elegir(titulo, valores) {
    const label = node('label', titulo + ' ');
    const select = node('select');
    for (const texto of valores) select.append(node('option', texto));
    label.append(select);
    panel.append(label);
    return select;
  }
  const cuadro = elegir('Cuadro declarado', ['Sin confirmar', '330Ci', 'M3 SMG', 'M3', 'Otro']);
  const ews = elegir('EWS según el cliente', ['Sin dato', 'Instalado', 'No instalado']);
  const inspeccion = elegir('Inspección física en el coche', ['Pendiente', 'Presente', 'Ausente']);
  const contraste = node('p', '', 'muted');
  function contrastar() {
    const conflicto = ews.selectedIndex > 0 && inspeccion.selectedIndex > 0 &&
      ews.selectedIndex !== inspeccion.selectedIndex;
    contraste.textContent = conflicto
      ? 'El montaje observado contradice la declaración del cliente. Revisa la procedencia de la DME.'
      : 'La MS43 aislada no demuestra si el coche lleva EWS. El estado del firmware sigue sin verificar.';
  }
  ews.addEventListener('change', contrastar);
  inspeccion.addEventListener('change', contrastar);
  contrastar();
  panel.append(contraste, node('p', 'Solo para esta ficha. No modifica la autorización de arranque ni descarta averías.'));
  if (!identificada) {
    panel.append(node('p', 'Para archivar el BIN identifica físicamente la MS43 en Banco. La simulación no permite guardar originales.'));
    return panel;
  }
  const entrada = node('input');
  entrada.type = 'file';
  entrada.accept = '.bin';
  entrada.setAttribute('aria-label', 'Lectura original completa de la segunda MS43');
  const confirmar = node('input');
  confirmar.type = 'checkbox';
  const label = node('label');
  label.append(confirmar, ' Confirmo que es la lectura original de esta segunda DME.');
  const ficha = node('div');
  let copia = null;
  let revision = 0;
  function actualizar() {
    ficha.replaceChildren();
    if (!copia) return;
    appendDL(ficha, [
      ['Archivo verificado', copia.archivo],
      ['Perfil base', 'MS' + copia.version],
      ['Cuadro declarado', cuadro.value],
      ['EWS según cliente', ews.value],
      ['Inspección del coche', inspeccion.value],
      ['EWS en firmware', 'Sin verificar'],
    ]);
    ficha.append(node('p', 'Para consultar este BIN completo, busca el XDF de MS' + copia.version + ' de 512 KiB. Comprueba que coincidan versión y tamaño antes de interpretar los mapas.'));
    ficha.append(node('p', 'Copia idéntica al archivo aportado. La huella no acredita que el firmware sea de serie o compatible. Escritura deshabilitada.'));
  }
  function invalidar() {
    revision++;
    copia = null;
    aviso.textContent = '';
    actualizar();
  }
  entrada.addEventListener('change', () => { confirmar.checked = false; invalidar(); });
  confirmar.addEventListener('change', invalidar);
  cuadro.addEventListener('change', actualizar);
  ews.addEventListener('change', actualizar);
  inspeccion.addEventListener('change', actualizar);
  const guardar = button('Conservar y verificar original', async () => {
    invalidar();
    const actual = revision;
    const file = entrada.files?.[0];
    if (!confirmar.checked || file?.size !== 524288 || target.value !== 'banco' ||
        currentMode() !== 'fisico' || !panel.isConnected) {
      aviso.textContent = 'Selecciona y confirma el BIN original completo de 512 KiB en Banco.';
      return;
    }
    guardar.disabled = true;
    try {
      const bytes = await file.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const huella = Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('');
      if (revision !== actual || !panel.isConnected) return;
      const resp = await fetch('/banco/original-ms43', {
        method: 'POST',
        headers: { 'X-Session': key, 'Content-Type': 'application/octet-stream' },
        body: bytes,
      });
      const result = await resp.json();
      if (revision !== actual || !panel.isConnected) return;
      if (!resp.ok || result.sha256 !== huella) throw Error();
      copia = result;
      aviso.textContent = result.existente ? 'Original ya archivado y verificado.' : 'Original conservado y verificado.';
      actualizar();
    } catch {
      if (revision === actual) aviso.textContent = 'Copia sin verificar. Revisa el archivo, la carpeta y la sesión.';
    } finally {
      guardar.disabled = false;
    }
  });
  panel.append(node('p', 'Selecciona un BIN leído previamente. Se guarda en copias/Originales MS43. Conserva también un respaldo fuera de TITÁN.'), entrada, label, guardar, aviso, ficha);
  return panel;
}
function actualizarFichaBanco(s, r) {
  if (!s.fichaBanco) return;
  s.fichaBanco.hidden = target.value !== 'banco';
  s.fichaBanco.replaceChildren();
  if (!s.fichaBanco.hidden) {
    s.fichaBanco.append(fichaBancoDme(r), bibliotecaBancoDme(r?.variante), casosBancoDme(r?.variante));
    if (!r?.variante || r.variante === 'MS430DS0') s.fichaBanco.append(competicionMs43(r));
  }
}
function report(s, r) {
  lastRead = new Date();
  s.estadoInforme = r.estadoInforme ?? null;
  if (r.identidad) s.identRead = true;
  if (s.moduleChips && r.variante && /^[A-Z0-9_]{2,32}$/i.test(r.variante)) {
    s.moduleChips.variant.textContent = 'Referencia de diagnóstico: ' + fmt(r.variante);
    s.moduleChips.variant.className = 'chip';
  }
  if (s.moduleChips && r.identidad) {
    const version = camposIdent(r).get('ID_SW_NR');
    s.moduleChips.software.hidden = version == null;
    s.moduleChips.software.textContent =
      version == null ? '' : 'Versión de software: ' + fmt(version);
    s.moduleChips.software.className = 'chip';
  }
  if (s.moduleChips && r.copia) {
    s.moduleChips.copy.textContent = 'Copia guardada';
    s.moduleChips.copy.className = 'chip ok';
  }
  const averias = datosAveriasVisibles(s.item.id, r);
  const entregaAverias = Array.isArray(r.averias) || r.accion === 'leer-averias';
  if (entregaAverias) s.latestFaults = averias;
  if (Array.isArray(r.despues)) s.latestFaults = r.despues;
  if (Array.isArray(r.lectura)) s.latestLive = r.lectura;
  if (r.identidad || r.accion === 'identificar' || r.estadoInforme) actualizarFichaBanco(s, r);
  if (r.identidad && typeof r.identidad === 'object') {
    s.ident.replaceChildren();
    const values = identidadVisible(s.item.id, r);
    if (values.length) appendDL(s.ident, values);
  }
  if (r.copia) {
    s.copia = r.copia;
    s.copy.replaceChildren(
      node('p', 'Copia guardada', 'good'),
      ...(r.copia.archivo ? [node('p', fmt(r.copia.archivo), 'muted')] : []),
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
  if (Array.isArray(r.averias)) {
    renderFaults(s.faults, averias);
    if (s.item.id === 'confort') {
      const texto = borradoVisible(r.metaAverias);
      s.faults.prepend(node('p', texto, 'field'));
      if (s.borradoResumen) s.borradoResumen.textContent = texto;
    }
  }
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
      r.lectura.map((x) => [nombreCanal(x), fmt(x.valor) + (x.unidad ? ' ' + x.unidad : '')]),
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
  const mensaje = etiquetaPublica(r.mensaje);
  if (mensaje && r.modo === 'fisico') s.notice.textContent = mensaje;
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
  const lszRead = s.item.id === 'luces' && id === 'leer-averias';
  const solicitud = payload(s, id, confirmed);
  if (id === 'identificar') actualizarFichaBanco(s);
  if (lszRead) {
    s.result.textContent = '';
    s.latestFaults = null;
    renderFaults(s.faults, null);
    pintarPruebaLsz(s);
  }
  lock(true);
  s.reading = true;
  dashboard();
  const taskTimer = activeRead
    ? null
    : setTimeout(
        () => showTask((catalogAction(s, id)?.nombre || id) + ' · ' + s.item.nombre),
        2000,
      );
  s.notice.textContent = '';
  try {
    const r = await post('/taller/accion', solicitud);
    if (lszRead) {
      const comprobada = lecturaLszVerificada(r, solicitud.modo, solicitud.destino);
      if (solicitud.modo === 'fisico' && !comprobada) {
        const fallo = Error('El módulo no devolvió una lectura física verificable.');
        fallo.intentosAllBlocks = intentosLsz(r?.intentosAllBlocks);
        fallo.variante = r?.variante;
        throw fallo;
      }
      pintarPruebaLsz(s, r.intentosAllBlocks, comprobada, r.variante);
    }
    report(s, r);
    if (id === 'iniciar-csv') {
      s.recording = true;
      s.capture.textContent = 'Grabando muestras para CSV.';
    }
    if (id === 'guardar-csv') s.recording = false;
    if (s.history)
      s.history.textContent =
        'Última operación de esta sesión: ' +
        (catalogAction(s, id)?.nombre || id) +
        (r.modo === 'demo' ? ' · Simulación' : '');
    s.result.textContent =
      (r.modo === 'demo' ? 'Simulación · ' : '') +
      'Operación completada: ' +
      (s.item.acciones.find((a) => a.id === id)?.nombre || id) +
      '.';
    return true;
  } catch (e) {
    s.notice.textContent = errText(e);
    if (lszRead) pintarPruebaLsz(s, e.intentosAllBlocks, false, e.variante, errText(e));
    return false;
  } finally {
    clearTimeout(taskTimer);
    if (!activeRead) showTask('');
    s.reading = false;
    lock(false);
    dashboard();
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

function moduleTabs(section, s, groups, grid, line, evidence, evidenceAvailable) {
  const tabs = [
    ['resumen', 'Resumen'],
    ['averias', 'Averías'],
    ['vivo', 'Datos en vivo'],
    ['pruebas', 'Pruebas'],
    ['servicio', 'Servicio y ajustes'],
    ['codificacion', 'Codificación (solo lectura)'],
    ['historial', 'Historial'],
  ];
  const breadcrumb = node('nav', null, 'breadcrumbs');
  breadcrumb.setAttribute('aria-label', 'Ruta del módulo');
  for (const [id, label] of [
    ['inicio', 'Inicio'],
    ['modulos', 'Módulos'],
  ]) {
    const link = node('a', label);
    link.href = '#' + id;
    breadcrumb.append(link, node('span', '/'));
  }
  breadcrumb.append(node('span', s.item.nombre));
  section.prepend(breadcrumb);
  const chips = node('div', null, 'actions module-chips');
  const copy = node('span', 'Sin copia de la sesión', 'chip unread');
  const variant = node('span', 'Referencia de diagnóstico: Sin dato', 'chip unread');
  const software = node('span', '', 'chip');
  software.hidden = true;
  chips.append(
    variant,
    software,
    copy,
    node(
      'span',
      s.item.banco ? 'Banco disponible' : 'Sin pruebas de banco para este módulo',
      'chip',
    ),
  );
  s.moduleChips = { variant, software, copy };
  section.querySelector('h2').after(chips);
  const bar = node('div', null, 'module-tabs');
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', 'Vistas del módulo');
  const buttons = [],
    panes = new Map();
  const select = (index, focus = false) => {
    for (const [i, b] of buttons.entries()) {
      b.setAttribute('aria-selected', String(index === i));
      b.tabIndex = index === i ? 0 : -1;
      panes.get(tabs[i][0]).hidden = index !== i;
    }
    if (focus) buttons[index].focus();
  };
  for (const [index, [id, label]] of tabs.entries()) {
    const b = button(label, () => select(index), true),
      pane = node('div', null, 'module-pane');
    b.setAttribute('role', 'tab');
    b.id = 'tab-' + s.item.id + '-' + id;
    pane.setAttribute('role', 'tabpanel');
    pane.id = 'pane-' + s.item.id + '-' + id;
    pane.tabIndex = 0;
    b.setAttribute('aria-controls', pane.id);
    pane.setAttribute('aria-labelledby', b.id);
    buttons.push(b);
    panes.set(id, pane);
    bar.append(b);
  }
  bar.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    const k = {
      ArrowRight: (i + 1) % tabs.length,
      ArrowLeft: (i + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (Object.hasOwn(k, e.key)) {
      e.preventDefault();
      select(k[e.key], true);
    }
  });
  const a = panes.get('averias'),
    v = panes.get('vivo'),
    r = panes.get('resumen');
  const actions = node('div', null, 'actions');
  const read = s.controls.get('leer-averias'),
    del = s.controls.get('borrar-averias');
  if (read) {
    read.textContent = s.item.id === 'luces' ? 'Leer averías' : 'Leer de nuevo';
    actions.append(read);
    if (s.item.id === 'luces') {
      const estado = node('span');
      estado.setAttribute('role', 'status');
      const resultado = node('div', null, 'field');
      resultado.setAttribute('aria-live', 'polite');
      s.lsz = { estado, resultado };
      pintarPruebaLsz(s);
      actions.append(estado);
    }
  }
  if (del) {
    del.textContent = 'Borrar averías';
    del.classList.add('danger');
    actions.append(del);
  }
  a.append(actions);
  if (del)
    a.append(
      node('p', 'TITÁN guarda las averías antes de borrar, y vuelve a leerla después.', 'muted'),
    );
  if (s.lsz) a.append(s.lsz.resultado);
  a.append(s.faults.parentElement);
  if (evidenceAvailable) v.append(line, evidence);
  v.append(s.live.parentElement);
  for (const [group, tab] of [
    ['vivo', 'vivo'],
    ['pruebas', 'pruebas'],
    ['servicio', 'servicio'],
  ]) {
    const block = groups.querySelector('[data-grupo="' + group + '"]');
    if (block) panes.get(tab).prepend(block);
    else if (tab !== 'vivo')
      panes.get(tab).append(node('p', 'No hay funciones con ficha disponible en esta sección.'));
  }
  r.append(groups, grid);
  panes
    .get('codificacion')
    .append(
      node('h3', 'Codificación (solo lectura)'),
      node('p', 'Consulta y compara datos guardados. Esta vista no escribe en el vehículo.'),
    );
  const prep = node('a', 'Ir a Codificación', 'pill');
  const preferencias = { confort: 'gm5', luces: 'lsz', cuadro: 'ike', clima: 'ihka' }[s.item.id];
  prep.href = preferencias
    ? '/paginas/codificacion-funciones.html#' + preferencias
    : '#codificacion';
  if (preferencias) prep.textContent = 'Abrir funciones simuladas';
  panes.get('codificacion').append(prep);
  s.history = node('p', 'No hay operaciones registradas en esta vista durante la sesión.');
  panes.get('historial').append(s.history);
  section.append(bar, ...panes.values());
  select(0);
}

function makeSection(item) {
  const section = node('section');
  section.id = item.id;
  section.tabIndex = -1;
  const title = node('h2', item.nombre);
  title.id = 'titulo-' + item.id;
  section.setAttribute('aria-labelledby', title.id);
  section.append(title);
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
    faults = card('Averías', averiasSinConfirmar),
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
  if (item.id === 'motor') {
    const bloque = node('div', null, 'field');
    const inerte = node('button', 'Aplicar Inmo off', 'alt');
    inerte.type = 'button';
    inerte.disabled = true;
    inerte.setAttribute('aria-describedby', 'inmovilizador-motor-bloqueo');
    const motivo = node('p', 'Pendiente: función no incluida en esta versión', 'muted');
    motivo.id = 'inmovilizador-motor-bloqueo';
    bloque.append(inerte, motivo);
    grid.append(bloque);
  }
  if (item.id === 'confort') {
    s.borradoResumen = node('p', 'Último borrado de averías: sin datos en esta sesión.', 'muted');
    info.after(s.borradoResumen);
  }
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
  const pendientes = node('details', null, 'muted pending-list');
  if (item.pendientes?.length) {
    const ul = node('ul');
    for (const p of item.pendientes) {
      const title = etiquetaPublica(p.nombre ?? p.titulo ?? p.id) || 'Trabajo sin ficha';
      const why = etiquetaPublica(p.falta ?? p.explicacion ?? p.nota);
      ul.append(node('li', title + (why ? ' · ' + why : '')));
    }
    pendientes.append(
      node('summary', item.pendientes.length + ' funciones aún sin datos de referencia'),
      ul,
    );
  }
  if (s.controls.size) {
    section.append(note, result);
    if (item.acciones.some(writesAction)) {
      s.writeNotice = node('p', escrituraSinValidar, 'muted');
      s.writeNotice.hidden = currentMode() !== 'fisico';
      section.append(s.writeNotice);
    }
    moduleTabs(
      section,
      s,
      groups,
      grid,
      line,
      evidence,
      item.acciones.some((a) => a.id === 'datos-vivo'),
    );
  } else {
    section.append(
      node('p', 'No hay trabajos con ficha aprobada para ejecutar en TITÁN.', 'note'),
      node('p', averiasSinConfirmar, 'muted'),
    );
  }
  if (item.pendientes?.length) section.append(pendientes);
  if (Array.isArray(item.candidatas) && item.candidatas.length) {
    const details = node('details', null, 'candidate-list'),
      ul = node('ul');
    details.append(
      node('summary', 'Referencias candidatas del inventario'),
      node(
        'p',
        'Estas referencias no confirman qué módulo lleva el coche ni permiten ejecutar trabajos.',
      ),
    );
    for (const c of item.candidatas) {
      const name =
        typeof c === 'string'
          ? c
          : [c?.sgbd ?? c?.prg ?? c?.id ?? c?.archivo, c?.nombre]
              .filter((v) => asText(v))
              .join(' · ');
      const note = etiquetaPublica(c?.nota ?? c?.evidencia ?? c?.falta ?? c?.estado);
      if (name) ul.append(node('li', name + (note ? ' — ' + note : '')));
    }
    if (ul.children.length) {
      details.append(ul);
      section.append(details);
    }
  }
  if (item.banco && item.id === 'motor') {
    s.fichaBanco = node('div');
    info.after(s.fichaBanco);
    actualizarFichaBanco(s);
  } else if (item.banco)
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
modules.forEach(([id, nombre]) => {
  const item = catalogById.get(id);
  makeSection({
    ...item,
    id,
    nombre: item?.nombre || nombre,
    acciones: Array.isArray(item?.acciones) ? item.acciones : [],
  });
});
function limpiarLectura(s) {
  s.estadoInforme = null;
  s.estadoInformeTexto = '';
  s.copia = null;
  s.identRead = false;
  actualizarFichaBanco(s);
  s.latestFaults = null;
  s.latestLive = null;
  if (s.moduleChips) {
    s.moduleChips.variant.textContent = 'Referencia de diagnóstico: Sin dato';
    s.moduleChips.software.textContent = '';
    s.moduleChips.software.hidden = true;
    s.moduleChips.copy.textContent = 'Sin copia de la sesión';
    for (const chip of Object.values(s.moduleChips)) chip.className = 'chip unread';
  }
  if (s.history)
    s.history.textContent = 'No hay operaciones registradas en esta vista durante la sesión.';
  s.copy.replaceChildren(node('p', 'Aún no hay copia guardada.'));
  s.ident.replaceChildren(node('p', 'Aún sin identificar.'));
  if (s.borradoResumen)
    s.borradoResumen.textContent = 'Último borrado de averías: sin datos en esta sesión.';
  renderFaults(s.faults, null);
  if (s.lsz) pintarPruebaLsz(s);
  s.live.replaceChildren(node('p', 'Aún no hay muestras.'));
  for (const n of [s.result, s.notice, s.capture]) n.textContent = '';
}
function resetView() {
  lastRead = null;
  tensionEjemploInforme = null;
  for (const s of states.values()) {
    stopPolling(s);
    s.recording = false;
    limpiarLectura(s);
    refresh(s);
  }
  dashboard();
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
  pintarTension();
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
  } else {
    agreedPhysical = true;
    await comprobarTension(true);
  }
  byId('aviso-sesion').textContent = accepted
    ? 'Conexión física autorizada para esta sesión. Las escrituras requieren su propia confirmación.'
    : '';
  resetView();
});
target.addEventListener('change', () => {
  resetView();
  void comprobarTension(true);
});
byId('update').addEventListener('click', async () => {
  const p = byId('estado');
  p.textContent = 'Comprobando cable y configuración local…';
  try {
    const data =
      currentMode() === 'fisico' && agreedPhysical
        ? await post('/tension/medir', { destino: target.value })
        : await post('/estado');
    pintarPasos(data);
    cablePresent = typeof data.k === 'boolean' ? data.k : null;
    syncHeader();
    p.textContent =
      (cablePresent === true
        ? 'K+DCAN detectado en COM1.'
        : cablePresent === false
          ? 'No se detecta K+DCAN en COM1.'
          : 'Cable sin comprobación concluyente.') +
      ' ' +
      (data.ok ? 'Configuración de EDIABAS comprobada.' : 'EDIABAS no está comprobado.') +
      (data.tension?.origen === 'desconocida' && data.k
        ? ' Indica la tensión medida si vas a leer el coche.'
        : '');
  } catch (e) {
    cablePresent = null;
    conexionMedida = null;
    pintarTension();
    syncHeader();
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
  location.hash = 'motor';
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

let activeRead = null,
  lastRead = null,
  tensionEjemploInforme = null,
  cablePresent = null;
const availableReads = () => [...states.values()].filter((s) => allowedInView(s, 'identificar'));
function syncHeader() {
  const simulated = currentMode() === 'demo';
  byId('chip-modo').className = 'chip' + (simulated ? ' simulacion' : '');
  byId('chip-modo').textContent = simulated
    ? 'Simulación'
    : target.value === 'banco'
      ? 'Banco'
      : 'Coche';
  const c = byId('chip-cable');
  c.textContent =
    cablePresent === null
      ? 'Cable sin comprobar'
      : cablePresent
        ? 'K+DCAN · COM1'
        : 'K+DCAN no detectado';
  c.className = 'chip ' + (cablePresent ? 'ok' : 'unread');
  const dato = simulated ? tensionEjemploInforme : conexionMedida?.tension;
  const bateria = Number.isFinite(dato?.valor)
    ? String(dato.valor).replace('.', ',') +
      ' V' +
      (simulated ? ' · ejemplo' : dato.origen === 'manual' ? ' · manual' : ' · DME')
    : null;
  byId('chip-tension').textContent = bateria ? 'Batería ' + bateria : 'Batería sin dato';
  byId('dashboard-cable').textContent = c.textContent;
  byId('dashboard-bateria').textContent = bateria ?? 'Sin medición verificada';
  byId('leer-todo').disabled = busy || !!activeRead || availableReads().length === 0;
}
function showTask(label, percent = null, stop = false) {
  const p = byId('tarea-progreso');
  byId('tarea-global').hidden = !label;
  byId('tarea-nombre').textContent = label;
  byId('tarea-detener').hidden = !stop;
  if (percent === null) {
    p.removeAttribute('value');
    p.removeAttribute('aria-valuenow');
    byId('tarea-porcentaje').textContent = '';
  } else {
    p.value = percent;
    p.setAttribute('aria-valuenow', String(percent));
    byId('tarea-porcentaje').textContent = percent + ' %';
  }
}
function dashboard() {
  syncHeader();
  let modulesRead = 0,
    faultsCount = 0;
  const estadosInforme = { ok: 0, parcial: 0, 'sin respuesta': 0, 'no comprobado': 0 };
  const liveFaults = [];
  for (const s of states.values()) {
    const links = document.querySelectorAll(
      '[data-map-module="' + s.item.id + '"],.module-nav a[href="#' + s.item.id + '"]',
    );
    const contadoEnInforme = Object.hasOwn(estadosInforme, s.estadoInforme);
    if (contadoEnInforme) estadosInforme[s.estadoInforme]++;
    const counted = Array.isArray(s.latestFaults);
    const lszEjemplo = counted && s.item.id === 'luces' && currentMode() === 'demo';
    const statuses = counted ? s.latestFaults.map(faultStatus) : [];
    const status = s.reading
      ? 'reading'
      : !counted
        ? 'unread'
        : !statuses.length
          ? lszEjemplo
            ? 'warning'
            : 'ok'
          : statuses.some((state) => state.tone === 'danger')
            ? 'danger'
            : statuses.some((state) => state.tone === 'warning')
              ? 'warning'
              : 'registrada';
    for (const link of links) {
      link.dataset.status = status;
      link.title = s.item.nombre;
      let caption = link.querySelector('small');
      if (!caption) {
        caption = node('small');
        link.append(caption);
      }
      const averias =
        lszEjemplo && !s.latestFaults.length
          ? 'Sin averías en el ejemplo'
          : counted
            ? s.latestFaults.length + (s.latestFaults.length === 1 ? ' avería' : ' averías')
            : '';
      const estado = {
        ok: 'Respondió',
        parcial: 'Lectura parcial',
        'sin respuesta': 'Sin respuesta',
        'no comprobado': 'No comprobado',
      }[s.estadoInforme];
      const estadoVisible = s.estadoInformeTexto || estado;
      caption.textContent = s.reading
        ? 'Leyendo…'
        : estadoVisible
          ? estadoVisible + (averias ? ' · ' + averias : '')
          : averias;
    }
    if (!counted) continue;
    modulesRead++;
    faultsCount += s.latestFaults.length;
    for (const [i, f] of s.latestFaults.entries()) liveFaults.push([s.item.nombre, f, statuses[i]]);
  }
  const hayFotoCompleta = Object.values(estadosInforme).reduce((a, b) => a + b, 0) === states.size;
  if (hayFotoCompleta) {
    const { ok, parcial, ['sin respuesta']: sin, ['no comprobado']: ns } = estadosInforme;
    byId('dashboard-title').textContent = [
      ...(modulesRead
        ? [faultsCount + (faultsCount === 1 ? ' avería registrada' : ' averías registradas')]
        : []),
      ok + ' de ' + states.size + ' módulos leídos',
      ...(parcial ? [parcial + (parcial === 1 ? ' lectura parcial' : ' lecturas parciales')] : []),
      ...(sin ? [sin + ' sin respuesta'] : []),
      ...(ns ? [ns + ' sin comprobar'] : []),
    ].join(' · ');
  } else {
    byId('dashboard-title').textContent = !modulesRead
      ? lastRead
        ? 'Lecturas parciales en esta sesión'
        : 'El coche aún no se ha leído'
      : faultsCount +
        (faultsCount === 1 ? ' avería registrada' : ' averías registradas') +
        ' · ' +
        modulesRead +
        (modulesRead === 1
          ? ' módulo con averías consultadas'
          : ' módulos con averías consultadas');
  }
  byId('dashboard-last').textContent = lastRead
    ? 'Última respuesta: ' +
      new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(
        lastRead,
      ) +
      (currentMode() === 'demo' ? ' · Simulación' : '')
    : 'Sin lecturas en esta sesión.';
  const faults = byId('dashboard-faults');
  faults.replaceChildren();
  if (!modulesRead) faults.append(node('p', 'Aún no hay una lectura de averías en esta sesión.'));
  else if (!liveFaults.length)
    faults.append(node('p', 'Las lecturas de esta sesión no han devuelto averías.'));
  liveFaults.sort((a, b) => b[2].priority - a[2].priority);
  for (const [module, fault, status] of liveFaults) {
    const card = node('article', null, 'fault');
    card.append(
      node('h3', module + ' · ' + faultCode(fault)),
      faultPill(status),
      node('p', faultDescription(fault)),
    );
    if (fault.esperableInmoOff === true)
      card.append(
        node('small', 'Compatible con el Inmo off declarado; se conserva como evidencia.', 'muted'),
      );
    const frequency = faultFrequency(fault);
    if (frequency !== 'Sin dato') card.append(node('p', 'Veces: ' + frequency, 'muted'));
    faults.append(card);
  }
  const live = states.get('motor')?.latestLive ?? [];
  const definitions = {
    rpm: /^(?:rpm|sim_rpm|motor_rpm|drehzahl|status_nmot)$/i,
    temperatura: /^(?:temp_refrigerante|sim_refrigerante|coolant|coolant_temp|status_tmot)$/i,
    vanos: /^(?:vanos_adm_diferencia|vanos_adm_delta)$/i,
    mezcla: /^(?:correccion_mezcla|fuel_trim)$/i,
  };
  for (const m of document.querySelectorAll('[data-gauge]')) {
    const match = live.find((s) => definitions[m.dataset.gauge]?.test(s.clave));
    m.textContent = match ? fmt(match.valor) : 'Sin dato';
    const scale = { rpm: 8000, temperatura: 140, vanos: 30, mezcla: 25 }[m.dataset.gauge];
    const bar = m.parentElement.querySelector('progress');
    const num = match && match.valor !== '' ? Number(String(match.valor).replace(',', '.')) : NaN;
    bar.hidden = !Number.isFinite(num);
    if (!bar.hidden) {
      bar.max = scale;
      bar.value = Math.min(Math.abs(num), scale);
      bar.setAttribute('aria-label', m.parentElement.querySelector('h3').textContent);
    }
  }
}
const mobileLayout = matchMedia('(max-width: 899px)');
const foldNav = () => {
  document.querySelector('.nav-disclosure').open = !mobileLayout.matches;
};
mobileLayout.addEventListener?.('change', foldNav);
document.querySelector('.nav-disclosure .app-nav').addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (link && mobileLayout.matches && link.hash === (location.hash || '#inicio')) openView();
});
document.querySelector('.skip-link').addEventListener('click', () => {
  if (mobileLayout.matches) foldNav();
});

function openView() {
  const hash = location.hash.slice(1) || 'inicio';
  const selected = states.has(hash) ? 'modulos' : hash;
  const views = [...document.querySelectorAll('[data-view]')];
  if (!views.some((s) => s.dataset.view === selected)) return;
  for (const v of views) v.hidden = v.dataset.view !== selected;
  for (const s of states.values()) {
    const el = byId(s.item.id);
    if (el) el.hidden = states.has(hash) && hash !== s.item.id;
  }
  for (const a of document.querySelectorAll('.app-nav a,.module-nav a')) {
    if (a.getAttribute('href') === '#' + (a.closest('.app-nav') ? selected : hash))
      a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  }
  foldNav();
  document.querySelector('.module-nav').hidden = selected !== 'modulos';
  if (selected === 'programas') byId('programas').open = true;
  if (location.hash) {
    const content = byId('contenido');
    if (!mobileLayout.matches) content.scrollTop = 0;
    content.focus({ preventScroll: true });
  }
}
async function readAllModules() {
  if (busy || activeRead) return;
  if (currentMode() === 'fisico' && !agreedPhysical) {
    location.hash = 'ajustes';
    byId('aviso-sesion').textContent = 'Confirma la conexión física antes de leer.';
    return;
  }
  const selected = availableReads();
  if (!selected.length) return;
  const sequence = { stop: false };
  activeRead = sequence;
  syncHeader();
  try {
    for (const [i, s] of selected.entries()) {
      if (sequence.stop) break;
      showTask(
        'Leyendo el coche · módulo ' + (i + 1) + ' de ' + selected.length + ' · ' + s.item.nombre,
        Math.round((100 * i) / selected.length),
        true,
      );
      if (!(await action(s, 'identificar'))) break;
      if (!sequence.stop && allowedInView(s, 'leer-averias') && !(await action(s, 'leer-averias')))
        break;
    }
  } finally {
    activeRead = null;
    showTask('');
    dashboard();
  }
}

let arranqueTimer,
  generandoInforme = false,
  conexionMedida = null;
function pintarPasos(d) {
  const box = byId('asistente-pasos');
  if (!d?.asistente || !box) return;
  conexionMedida = d;
  cablePresent = typeof d.k === 'boolean' ? d.k : null;
  pintarTension();
  box.replaceChildren();
  for (const p of d.asistente.pasos) {
    const row = node('li', null, 'field');
    row.append(
      node('strong', p.detalle),
      node(
        'span',
        p.estado === 'ok' ? 'Comprobado' : p.estado === 'error' ? 'Revisar' : 'Pendiente',
        'chip ' + (p.estado === 'ok' ? 'ok' : p.estado === 'error' ? 'warning' : 'unread'),
      ),
    );
    if (p.solucion) row.append(node('p', p.solucion, 'muted'));
    box.append(row);
  }
  byId('chip-contacto').textContent =
    d.contacto === true
      ? 'Contacto puesto'
      : d.contacto === false
        ? 'Contacto quitado'
        : 'Contacto sin dato';
  syncHeader();
}
function mostrarArranque(d) {
  const iva = d?.iaConectada === true;
  byId('arranque-ia').hidden = !iva;
  byId('arranque-html').hidden = iva;
  if (!iva && !byId('arranque-marco').getAttribute('src'))
    byId('arranque-marco').src = '/Primeros%20pasos.html';
}
async function consultarArranque(intentos = 15) {
  try {
    const d = await post('/primeros-pasos/estado');
    mostrarArranque(d);
    if (d?.agenteDisponible && !d.iaConectada && intentos > 1)
      arranqueTimer = setTimeout(() => consultarArranque(intentos - 1), 2000);
  } catch {
    mostrarArranque(null);
  }
}
async function descargarInforme(archivo) {
  const r = await fetch('/informes/archivo', {
    method: 'POST',
    headers: { 'X-Session': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ archivo }),
  });
  if (!r.ok) throw Error('No se pudo abrir el archivo de esta sesión.');
  const url = URL.createObjectURL(await r.blob()),
    a = node('a');
  a.href = url;
  a.download = archivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function pintarDescargas(files) {
  const box = byId('informe-descargas');
  box.replaceChildren();
  for (const [type, archivo] of Object.entries(files)) {
    if (!['html', 'pdf'].includes(type) || typeof archivo !== 'string') continue;
    const link = button(
      'Descargar ' + type.toUpperCase(),
      async () => {
        try {
          await descargarInforme(archivo);
        } catch (e) {
          byId('informe-resultado').textContent = errText(e);
        }
      },
      true,
    );
    link.title = archivo;
    box.append(link);
  }
}
const etiquetasInmo = Object.freeze({
  'sin-dato': 'Sin dato',
  serie: 'De serie (EWS activo)',
  'inmo-off': 'Inmo off',
});
function valorInmo(valor) {
  return typeof valor === 'string' && Object.hasOwn(etiquetasInmo, valor) ? valor : 'sin-dato';
}
function notaInmo(inmo) {
  const valor = valorInmo(inmo?.valor);
  const nota =
    'Inmovilizador declarado para este informe: ' +
    etiquetasInmo[valor] +
    '. No es una comprobación del coche.';
  return inmo?.contradiccion
    ? nota + ' La respuesta del EWS contradice el ajuste declarado; revisa la declaración.'
    : nota;
}
function ewsNoAplica(m, inmo) {
  return (
    m.id === 'ews' &&
    m.estado === 'sin respuesta' &&
    valorInmo(inmo?.valor) === 'inmo-off' &&
    inmo?.ewsNoAplica === true
  );
}
function aplicarLecturaInforme(lectura) {
  if (
    !Array.isArray(lectura?.modulos) ||
    lectura.modo !== currentMode() ||
    lectura.destino !== target.value
  )
    return;
  const declaracion = byId('informe-inmovilizador');
  declaracion.textContent = notaInmo(lectura.inmovilizador);
  declaracion.hidden = false;
  for (const s of states.values()) limpiarLectura(s);
  for (const m of lectura.modulos) {
    const s = states.get(m.id);
    if (!s || !['ok', 'parcial', 'sin respuesta', 'no comprobado'].includes(m.estado)) continue;
    const tipo = m.estado;
    if (tipo === 'ok' || tipo === 'parcial') {
      report(s, {
        modo: lectura.modo,
        variante: m.identificacion?.variante,
        identidad: m.identidadLeida ? m.identificacion : undefined,
        copia: m.copia?.verificada ? m.copia : undefined,
        averias: m.averias,
        metaAverias: m.metaAverias,
        lectura: m.datosVivos,
        estadoInforme: tipo,
      });
      if (s.lsz && Array.isArray(m.averias))
        pintarPruebaLsz(
          s,
          [],
          lectura.modo === 'fisico' && m.estadoLecturaAverias === lszVerificada,
          m.identificacion?.variante,
        );
      s.result.textContent =
        (lectura.modo === 'demo' ? 'Simulación · ' : '') +
        'Datos de la misma lectura que el informe del vehículo.';
    } else {
      s.estadoInforme = tipo;
      pintarMotivoInforme(s, m, lectura.inmovilizador);
    }
    if (s.history)
      s.history.textContent =
        'Última operación de esta sesión: Informe del vehículo' +
        (lectura.modo === 'demo' ? ' · Simulación' : '');
  }
  if (lectura.modo === 'demo')
    tensionEjemploInforme = Number.isFinite(lectura.tension?.valor) ? lectura.tension : null;
  const fecha = new Date(lectura.fecha);
  if (Number.isFinite(fecha.getTime())) lastRead = fecha;
  dashboard();
}
function pintarMotivoInforme(s, m, inmo) {
  const noAplica = ewsNoAplica(m, inmo);
  s.estadoInformeTexto = noAplica ? 'No aplica: coche con Inmo off (declarado)' : '';
  s.notice.textContent = noAplica
    ? 'No aplica: coche con Inmo off (ajuste declarado; el EWS no respondió).'
    : m.estado === 'sin respuesta'
      ? 'Sin respuesta en esta lectura.'
      : 'No comprobado.';
}
async function pedirInforme(tipo) {
  if (busy || generandoInforme || activeRead) return;
  const estado = byId('informe-resultado');
  const fisico = tipo === 'vehiculo' && currentMode() === 'fisico';
  if (fisico && !agreedPhysical) {
    location.hash = 'ajustes';
    byId('aviso-sesion').textContent = 'Confirma primero la conexión física.';
    return;
  }
  if (
    fisico &&
    !(await requestConfirm(
      'Informe de solo lectura',
      'TITÁN leerá los módulos uno a uno y guardará el informe en este equipo. No borrará averías ni cambiará el coche.',
    ))
  )
    return;
  generandoInforme = true;
  const controls = [...document.querySelectorAll('[data-informe]')];
  for (const b of controls) b.disabled = true;
  byId('informe-descargas').replaceChildren();
  lock(true);
  location.hash = 'informes';
  estado.textContent =
    tipo === 'vehiculo'
      ? 'Generando el informe del vehículo en solo lectura.'
      : 'Comprobando la conexión local.';
  const progress = setTimeout(
    () => showTask(tipo === 'vehiculo' ? 'Generando informe del vehículo' : 'Comprobando conexión'),
    2000,
  );
  try {
    const body =
      tipo !== 'vehiculo'
        ? null
        : {
            modo: currentMode(),
            destino: target.value,
            cargador: charger.checked,
            inmovilizador: valorInmo(declaracionInmo.value),
            confirmado: fisico,
          };
    const files = await post('/informes/' + tipo, body);
    if (tipo === 'vehiculo') aplicarLecturaInforme(files.lecturaPanel);
    pintarDescargas(files);
    estado.textContent = 'Informe guardado en este equipo. Puedes descargar el HTML o el PDF.';
  } catch (e) {
    estado.textContent = errText(e);
  } finally {
    clearTimeout(progress);
    showTask('');
    generandoInforme = false;
    lock(false);
    for (const b of controls) b.disabled = false;
  }
}

byId('leer-todo').addEventListener('click', readAllModules);
byId('tarea-detener').addEventListener('click', () => {
  if (!activeRead) return;
  activeRead.stop = true;
  byId('tarea-detener').hidden = true;
  byId('tarea-nombre').textContent = 'Deteniendo antes de la siguiente lectura…';
});
function pintarTension() {
  const box = byId('tension-manual');
  const mostrar =
    currentMode() === 'fisico' &&
    (conexionMedida?.k === true || target.value === 'banco') &&
    conexionMedida?.tension?.origen === 'desconocida';
  box.hidden = !mostrar;
  byId('tension-motivo').textContent = !mostrar
    ? ''
    : conexionMedida?.motivoTensionDme === 'pendiente-ficha'
      ? 'Falta confirmar la ficha de tensión de la DME. Usa una medición manual.'
      : conexionMedida?.motivoTensionDme === 'sin-tension-dme-verificada'
        ? 'DME sin dato. Introduce la medición una sola vez para esta conexión.'
        : 'Introduce la medición una sola vez para esta conexión.';
  if (!mostrar) volts.value = '';
}
let comprobandoTension = false;
async function comprobarTension(medir = false) {
  if (busy || comprobandoTension || currentMode() !== 'fisico' || !agreedPhysical) return;
  comprobandoTension = true;
  try {
    pintarPasos(
      medir ? await post('/tension/medir', { destino: target.value }) : await post('/estado'),
    );
  } catch {
    cablePresent = null;
    conexionMedida = null;
    pintarTension();
    syncHeader();
  } finally {
    comprobandoTension = false;
  }
}
byId('guardar-tension').addEventListener('click', async () => {
  const btn = byId('guardar-tension'),
    aviso = byId('tension-aviso');
  if (btn.disabled || busy || currentMode() !== 'fisico') return;
  if (!volts.value || !volts.checkValidity()) return volts.reportValidity();
  btn.disabled = true;
  aviso.textContent = '';
  try {
    await post('/tension/manual', { valor: Number(volts.value), destino: target.value });
    await comprobarTension();
  } catch (e) {
    await comprobarTension();
    aviso.textContent = errText(e);
  } finally {
    btn.disabled = false;
  }
});
const timerTension = setInterval(comprobarTension, 5000);
window.addEventListener('pagehide', () => clearInterval(timerTension));
window.addEventListener('hashchange', openView);
openView();
dashboard();

document.querySelector('[data-abrir-vivo]').addEventListener('click', () => {
  window.setTimeout(() => byId('tab-motor-vivo')?.click(), 0);
});

for (const b of document.querySelectorAll('[data-informe]'))
  b.addEventListener('click', () => pedirInforme(b.dataset.informe));
byId('arranque-configurar').addEventListener('click', () => {
  const p = byId('arranque-instruccion');
  p.hidden = !p.hidden;
  byId('arranque-configurar').setAttribute('aria-expanded', String(!p.hidden));
});
window.addEventListener('pagehide', () => clearTimeout(arranqueTimer));
void consultarArranque();
