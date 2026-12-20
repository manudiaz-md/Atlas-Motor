'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const root = $('agente-planes'),
    state = $('agente-estado'),
    errors = $('agente-error'),
    refresh = $('agente-refrescar');
  const pendingLink = $('agente-pendientes'),
    globalProgress = $('agente-progreso-global');
  const dialog = $('agente-dialogo'),
    form = $('agente-formulario'),
    pin = $('agente-pin'),
    send = $('agente-enviar'),
    cancel = $('agente-cancelar'),
    confirmError = $('agente-confirmacion-error');
  const session = document.querySelector('meta[name="titan-browser-session"]')?.content;
  // The bootstrap session is already embedded in HTML. Omit the query from
  // subsequent navigation and history without making a second request.
  if (
    window.location?.pathname === '/agente/panel' &&
    new URLSearchParams(window.location.search).has('clave')
  ) {
    window.history.replaceState(null, '', '/agente/panel');
  }
  const pinMsg = $('agente-pin-estado'),
    pinDialogMsg = $('agente-pin-espera');
  let pinState = null,
    retryLocal = 0,
    pinTimer = null;
  const approvalButtons = [];
  const known = {
    propuesto: 'Propuesto',
    pendiente: 'Pendiente',
    'en-curso': 'En curso',
    terminado: 'Terminado',
    bloqueado: 'Bloqueado',
    caducado: 'Caducado',
    verificado: 'Verificado',
    error: 'Error',
    invalidado: 'Invalidado',
  };
  const dt = new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'Atlantic/Canary',
  });
  let plans = [],
    inFlight = false,
    approval = null,
    approving = false,
    timer = null;
  function n(tag, txt) {
    const el = document.createElement(tag);
    if (txt != null) el.textContent = String(txt);
    return el;
  }
  function text(v, fallback = 'No consta') {
    return typeof v === 'string' && v.trim() ? v.trim() : fallback;
  }
  function date(v) {
    const epoch = Date.parse(v);
    return Number.isFinite(epoch) ? dt.format(epoch) + ' (Canarias)' : 'No consta';
  }
  function labels(code) {
    return Object.hasOwn(known, code) ? known[code] : 'Estado no reconocido';
  }
  function expired(plan) {
    const t = Date.parse(plan.expira);
    return plan.estado === 'caducado' || !Number.isFinite(t) || Date.now() >= t;
  }
  function stateOf(plan) {
    return ['propuesto', 'pendiente'].includes(plan.estado) && expired(plan)
      ? 'caducado'
      : plan.estado;
  }
  function next(plan) {
    return Array.isArray(plan.pasos) ? plan.pasos.find((p) => p?.indice === plan.siguiente) : null;
  }
  function allow(plan) {
    const step = next(plan),
      steps = plan.pasos;
    return (
      !!plan &&
      plan.modo === 'demo' &&
      ['propuesto', 'pendiente'].includes(stateOf(plan)) &&
      typeof plan.id === 'string' &&
      !!plan.id &&
      !!step &&
      step.estado === 'pendiente' &&
      Array.isArray(steps) &&
      steps.length > 0 &&
      steps.every((p) => p && text(p.riesgo, '') && text(p.rollback, ''))
    );
  }
  function btn(value, fn, primary) {
    const b = n('button', value);
    b.type = 'button';
    if (primary) b.className = 'primary';
    b.addEventListener('click', fn);
    return b;
  }
  function pill(code) {
    const badge = n('span', labels(code));
    badge.className = 'tag';
    if (['caducado', 'bloqueado', 'error', 'invalidado'].includes(code))
      badge.classList.add('warn');
    if (['verificado', 'terminado'].includes(code)) badge.classList.add('good');
    return badge;
  }
  function facts(entries) {
    const grid = n('dl');
    for (const [k, v] of entries) grid.append(n('dt', k), n('dd', v));
    return grid;
  }
  const comprobar = (step) =>
    Array.isArray(step?.controles)
      ? step.controles.filter((v) => typeof v === 'string' && v.trim())
      : [];
  function listaControles(step) {
    const checks = comprobar(step);
    if (!checks.length) return n('p', 'No se informaron comprobaciones para este paso.');
    const ul = n('ul');
    for (const check of checks) ul.append(n('li', check));
    return ul;
  }
  function renderSteps(plan) {
    const box = n('div'),
      ol = n('ol');
    box.className = 'steps';
    ol.className = 'timeline agent-step-list';
    box.append(n('h3', 'Pasos en orden'));
    const steps = plan.pasos;
    if (!Array.isArray(steps) || !steps.length) {
      box.append(n('p', 'No constan los pasos.'));
      return box;
    }
    for (const [i, step] of steps.entries()) {
      if (!step || typeof step !== 'object') continue;
      const li = n('li'),
        heading = n('div'),
        label = n('p');
      li.className = 'agent-step field';
      heading.className = 'agent-step-head';
      label.className = 'kicker';
      if (Number.isInteger(step.indice) && step.indice > 0) li.value = step.indice;
      label.textContent = 'Paso ' + (li.value || i + 1);
      const what = n('h4', text(step.titulo, 'Acción no informada'));
      heading.append(what, pill(step.estado));
      const info = facts([
        ['Módulo', text(step.modulo)],
        ['Tipo de trabajo', text(step.tipo)],
        ['Riesgo', text(step.riesgo)],
        ['Vuelta atrás', text(step.rollback)],
      ]);
      info.className = 'agent-step-facts';
      li.append(label, heading, info);
      if (text(step.razon, '')) {
        const reason = n('p', step.razon);
        reason.className = 'note';
        li.append(reason);
      }
      ol.append(li);
    }
    box.append(ol);
    return box;
  }
  function progreso(plan) {
    const steps = plan.pasos;
    const valid =
      Array.isArray(steps) &&
      steps.length > 0 &&
      steps.every(
        (p) =>
          p && ['pendiente', 'en-curso', 'verificado', 'error', 'invalidado'].includes(p.estado),
      );
    const total = valid ? steps.length : null;
    const done = valid ? steps.filter((p) => p.estado === 'verificado').length : null;
    const percent = valid ? Math.floor((done * 100) / total) : null;
    return { total, done, percent };
  }
  function progressBar(plan) {
    const { total, done, percent } = progreso(plan);
    const el = n('progress');
    el.max = 100;
    el.setAttribute('role', 'progressbar');
    el.setAttribute('aria-label', 'Avance de pasos verificados de la simulación');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    if (percent !== null) {
      el.value = percent;
      el.setAttribute('aria-valuenow', String(percent));
      el.setAttribute('aria-valuetext', done + ' de ' + total + ' pasos verificados');
    }
    return el;
  }
  function progresoVisible(plan) {
    const { total, done, percent } = progreso(plan);
    const current =
      total !== null &&
      Number.isInteger(plan.siguiente) &&
      plan.siguiente > 0 &&
      plan.siguiente <= total
        ? 'Paso ' + plan.siguiente + ' de ' + total
        : '';
    return current
      ? current + ' · ' + percent + ' % verificado'
      : total !== null
        ? done + ' de ' + total + ' pasos verificados · ' + percent + ' %'
        : 'Avance no informado';
  }
  function renderGlobal(plan) {
    globalProgress.replaceChildren();
    globalProgress.hidden = !plan;
    if (!plan) return;
    globalProgress.append(
      n('p', 'Plan simulado en curso · ' + progresoVisible(plan)),
      progressBar(plan),
    );
  }
  function renderReview(plan) {
    const review = n('aside');
    review.className = 'agent-plan-review field';
    review.append(n('h3', 'Comprobaciones antes de cada paso'));
    if (Array.isArray(plan.pasos)) {
      for (const step of plan.pasos) {
        if (!step || !Number.isInteger(step.indice)) continue;
        const entry = n('details');
        entry.open = step.indice === plan.siguiente;
        entry.append(n('summary', 'Paso ' + step.indice), listaControles(step));
        review.append(entry);
      }
    }
    const note = n(
      'p',
      'Solo tú puedes aprobar con el PIN local. La IA no puede confirmar ni iniciar el plan.',
    );
    note.className = 'note';
    review.append(note);
    if (allow(plan)) {
      const controls = n('div');
      controls.className = 'actions';
      const group = [
        btn('Aprobar el paso ' + plan.siguiente, () => request(plan, 'paso'), true),
        ...(admiteAprobarTodo(plan) ? [btn('Aprobar todo', () => request(plan, 'todo'))] : []),
      ];
      for (const button of group) button.disabled = pinLocked() || approving;
      approvalButtons.push(...group);
      controls.append(...group);
      review.append(controls);
      if (!admiteAprobarTodo(plan))
        review.append(
          n(
            'p',
            'Un módulo cada vez: se vuelve a leer y guardar la copia del siguiente antes de aprobar su paso.',
            'muted',
          ),
        );
    } else if (['propuesto', 'pendiente'].includes(stateOf(plan))) {
      review.append(
        n('p', 'Aprobación no disponible: faltan un paso válido, riesgos o vuelta atrás.'),
      );
    }
    return review;
  }
  function renderHistory(plan) {
    const h = Array.isArray(plan.historial) ? plan.historial : [];
    if (!h.length) return null;
    const details = n('details'),
      ol = n('ol');
    details.append(n('summary', 'Historial local'));
    for (const row of h) {
      if (!row || typeof row !== 'object') continue;
      ol.append(
        n(
          'li',
          date(row.fecha) +
            (Number.isInteger(row.indice) ? ' · Paso ' + row.indice : '') +
            ' · ' +
            text(row.mensaje, text(row.evento)),
        ),
      );
    }
    details.append(ol);
    return details;
  }
  function pinLocked() {
    return pinState?.permanente === true || pinState?.bloqueado === true;
  }
  function setPinState(v) {
    if (
      v &&
      typeof v === 'object' &&
      typeof v.bloqueado === 'boolean' &&
      typeof v.permanente === 'boolean'
    ) {
      pinState = v;
      const now = Date.now();
      const remaining = Number.isFinite(v.retryAfterMs) ? v.retryAfterMs : 0;
      retryLocal =
        v.bloqueado && !v.permanente
          ? remaining > 0
            ? now + remaining
            : Number.isFinite(v.retryAt)
              ? v.retryAt
              : now
          : 0;
    }
    updatePinControls();
  }
  function updatePinControls() {
    clearTimeout(pinTimer);
    const remaining = Math.max(0, retryLocal - Date.now());
    const message = pinState?.permanente
      ? 'PIN bloqueado. Reinicia TITÁN para volver a intentar.'
      : pinLocked()
        ? remaining > 0
          ? 'PIN bloqueado temporalmente. Vuelve a intentarlo en ' +
            Math.ceil(remaining / 1000) +
            ' s.'
          : 'Comprobando si terminó el bloqueo temporal del PIN.'
        : pinState?.fallos > 0
          ? 'Intentos fallidos de PIN: ' + pinState.fallos + '.'
          : '';
    if (pinMsg.textContent !== message) pinMsg.textContent = message;
    if (pinDialogMsg.textContent !== message) pinDialogMsg.textContent = message;
    for (const button of approvalButtons) button.disabled = pinLocked() || approving;
    send.disabled = pin.disabled = pinLocked() || approving;
    cancel.disabled = approving;
    if (pinLocked() && !pinState.permanente) {
      pinTimer = setTimeout(
        () => {
          if (retryLocal > Date.now()) updatePinControls();
          else void reload(false).finally(updatePinControls);
        },
        remaining > 0 ? Math.min(1000, remaining) : 3000,
      );
    }
  }
  function render() {
    approvalButtons.length = 0;
    root.replaceChildren();
    updatePinControls();
    const ready = plans.filter(allow).length;
    pendingLink.hidden = ready === 0;
    pendingLink.textContent = ready === 1 ? '1 plan pendiente' : ready + ' planes pendientes';
    renderGlobal(plans.find((plan) => plan.estado === 'en-curso'));
    if (!plans.length) {
      state.textContent = 'No hay planes de simulación para revisar.';
      return;
    }
    state.textContent =
      plans.length +
      (plans.length === 1 ? ' plan local' : ' planes locales') +
      ' · ' +
      ready +
      (ready === 1 ? ' disponible para revisar.' : ' disponibles para revisar.');
    for (const plan of plans) {
      if (!plan || typeof plan !== 'object' || plan.modo !== 'demo') continue;
      const card = n('article'),
        header = n('div'),
        summary = n('div'),
        columns = n('div');
      card.className = 'card agent-plan-card';
      header.className = 'plan-head';
      summary.className = 'agent-plan-meta';
      columns.className = 'agent-plan-grid';
      const ref = n('p', 'Referencia: ' + text(plan.id, 'sin referencia'));
      ref.className = 'mono';
      header.append(n('h3', text(plan.titulo, 'Plan de simulación')), pill(stateOf(plan)));
      const info = facts([
        ['Origen', 'Simulación local · ' + text(plan.origen, 'autor no informado')],
        ['Motivo', text(plan.motivo, 'No informado')],
        ['Creado', date(plan.creado)],
        ['Vence', date(plan.expira)],
        ['Tiempo de ejecución restante', 'No informado'],
      ]);
      summary.append(ref, info);
      if (text(plan.razon, '')) {
        const note = n('p', plan.razon);
        note.className = 'note';
        summary.append(note);
      }
      const bar = n('div');
      bar.className = 'agent-plan-progress';
      bar.append(n('p', progresoVisible(plan)), progressBar(plan));
      columns.append(renderSteps(plan), renderReview(plan));
      card.append(header, summary, bar, columns);
      const hist = renderHistory(plan);
      if (hist) card.append(hist);
      root.append(card);
    }
  }
  async function call(path, body) {
    if (!/^[a-f0-9]{64}$/.test(session || ''))
      throw Error('Sesión local no disponible. Abre el panel desde TITÁN.');
    let response;
    try {
      response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session': session },
        body: JSON.stringify(body),
        cache: 'no-store',
        redirect: 'error',
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw Error('No se pudo contactar con el panel local de TITÁN.');
    }
    let packet;
    try {
      packet = await response.json();
    } catch {
      throw Error('El panel local no devolvió una respuesta válida.');
    }
    if (!response.ok) {
      const failure = Error(text(packet?.error, 'TITÁN no pudo completar la solicitud.'));
      failure.pin = packet?.pin;
      failure.code = packet?.code;
      throw failure;
    }
    return packet;
  }
  function schedule() {
    clearTimeout(timer);
    if (plans.some((p) => p.estado === 'en-curso')) {
      timer = setTimeout(() => reload(false), 1800);
      return;
    }
    const until = plans.filter((p) => allow(p)).map((p) => Date.parse(p.expira) - Date.now());
    if (until.length)
      timer = setTimeout(
        () => {
          render();
          schedule();
        },
        Math.min(60000, Math.max(20, Math.min(...until) + 10)),
      );
  }
  async function reload(announce = true) {
    if (inFlight || approving || auxBusy) return;
    inFlight = true;
    refresh.disabled = true;
    if (announce) {
      errors.textContent = '';
      state.textContent = 'Comprobando planes locales.';
    }
    try {
      const data = await call('/agente/panel-list', {});
      if (!Array.isArray(data?.planes)) throw Error('La lista local tiene un formato inesperado.');
      setPinState(data.pin);
      plans = data.planes.filter((p) => p && p.modo === 'demo');
      syncAux(data);
      render();
      schedule();
    } catch (e) {
      errors.textContent = text(e?.message);
      state.textContent = 'No se pudo actualizar la lista.';
    } finally {
      inFlight = false;
      refresh.disabled = false;
    }
  }
  const admiteAprobarTodo = (plan) =>
    plan.aprobacionPorModulo !== true &&
    new Set(
      (plan.pasos ?? [])
        .filter((p) => ['codificacion', 'programacion', 'reprogramacion'].includes(p.tipo))
        .map((p) => p.modulo),
    ).size <= 1;
  const navDisclosure = document.querySelector('.nav-disclosure');
  const narrowMenu = window.matchMedia?.('(max-width: 899px)');
  if (navDisclosure && narrowMenu) {
    navDisclosure.open = !narrowMenu.matches;
    narrowMenu.addEventListener?.('change', (event) => {
      navDisclosure.open = !event.matches;
    });
  }
  function request(plan, alcance) {
    if (pinLocked() || approving || auxBusy || inFlight) return;
    const latest = plans.find((p) => p.id === plan.id);
    if (!latest || !allow(latest) || (alcance === 'todo' && !admiteAprobarTodo(latest))) {
      render();
      return;
    }
    approval = { id: latest.id, siguiente: latest.siguiente, alcance };
    pin.value = '';
    confirmError.textContent = '';
    $('agente-confirmacion-plan').textContent =
      'Plan ' + latest.id + ' · Vence: ' + date(latest.expira) + '.';
    $('agente-confirmacion-alcance').textContent =
      alcance === 'paso'
        ? 'Solo se aprueba el paso ' +
          latest.siguiente +
          ': ' +
          text(next(latest)?.titulo) +
          '. El resto espera otra aprobación. Es una simulación.'
        : 'Se aprueba el plan simulado completo. Comenzará en el siguiente paso pendiente. No se enviará nada al vehículo.';
    send.textContent = alcance === 'paso' ? 'Aprobar el paso ' + latest.siguiente : 'Aprobar todo';
    dialog.showModal();
    pin.focus();
  }
  function closeClean() {
    pin.value = '';
    confirmError.textContent = '';
    approval = null;
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!approval || approving) return;
    if (pinLocked()) {
      pin.value = '';
      return;
    }
    const context = approval,
      latest = plans.find((p) => p.id === context.id);
    if (!latest || !allow(latest) || latest.siguiente !== context.siguiente) {
      confirmError.textContent = 'El plan ha cambiado o ha vencido. Cancela y actualiza la lista.';
      pin.value = '';
      return;
    }
    const supplied = pin.value;
    pin.value = '';
    if (!/^[0-9]{6,12}$/.test(supplied)) {
      confirmError.textContent = 'Introduce un PIN de 6 a 12 dígitos.';
      pin.focus();
      return;
    }
    approving = true;
    updatePinControls();
    confirmError.textContent = '';
    try {
      const data = await call('/agente/panel-aprobar', {
        id: context.id,
        pin: supplied,
        alcance: context.alcance,
      });
      if (data?.plan?.id !== context.id || data.plan.modo !== 'demo')
        throw Error('No se pudo verificar el resultado de la aprobación.');
      setPinState(data.pin);
      plans = plans.map((p) => (p.id === context.id ? data.plan : p));
      dialog.close();
      render();
      showGuide();
      schedule();
      state.textContent = 'Resultado del plan simulado: ' + labels(data.plan.estado) + '.';
      $('solicitudes-title').focus();
    } catch (err) {
      setPinState(err?.pin);
      confirmError.textContent = text(err?.message).replaceAll(supplied, '[omitido]');
    } finally {
      approving = false;
      updatePinControls();
      if (dialog.open && !pin.disabled) pin.focus();
    }
  });
  cancel.addEventListener('click', () => {
    if (!approving) dialog.close();
  });
  dialog.addEventListener('cancel', (e) => {
    if (approving) e.preventDefault();
  });
  dialog.addEventListener('close', closeClean);
  refresh.addEventListener('click', () => reload());
  window.addEventListener('pagehide', () => {
    pin.value = '';
    clearTimeout(timer);
    clearTimeout(pinTimer);
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void reload(false);
  });

  const caseSet = new Set(['vanos', 'toma-aire', 'termostato']);
  const virtualInput = $('virtual-json'),
    virtualFile = $('virtual-archivo'),
    virtualCase = $('virtual-caso');
  const virtualMessage = $('virtual-estado'),
    virtualError = $('virtual-error'),
    guideMessage = $('diagnostico-estado'),
    guideError = $('diagnostico-error');
  const virtualActions = [$('virtual-cargar'), $('virtual-armar-caso'), $('virtual-quitar')];
  const virtualLimit = 128 * 1024;
  const guideTypes = {
    'valor-vivo': 'Dato en vivo',
    comprobacion: 'Comprobación',
    actuador: 'Actuador simulado',
  };
  const guideStates = {
    pendiente: 'Pendiente',
    'plan-pendiente': 'Pendiente de plan',
    respondida: 'Respondida',
    registrada: 'Registrada',
  };
  let virtual = null,
    requests = [],
    notes = [],
    cases = [],
    auxBusy = false,
    pick = 0,
    guideKey = '';
  const scalar = (x) =>
    typeof x === 'number' && Number.isFinite(x)
      ? String(x)
      : typeof x === 'string'
        ? text(x)
        : 'No consta';
  function hasVirtual() {
    return virtual?.activo === true || virtual?.disponible === true;
  }
  function virtualOrigin(v) {
    if (v?.origen === 'aportado') return 'Captura aportada · no verificada en coche';
    if (v?.origen === 'simulado' || v?.origen === 'ficticio')
      return 'Caso ficticio · datos simulados';
    return 'Modo virtual · origen no verificado';
  }
  function entriesOf(v) {
    if (Array.isArray(v))
      return v.map((x) => (typeof x === 'string' ? [x, {}] : [x?.id ?? x?.modulo, x]));
    if (v && typeof v === 'object') return Object.entries(v);
    return [];
  }
  function faultLabel(f) {
    if (typeof f === 'string' || typeof f === 'number') return scalar(f);
    if (!f || typeof f !== 'object') return '';
    const c = f.codigo ?? f.id;
    if (c == null) return '';
    return (
      'Código ' +
      scalar(c) +
      (f.presente === true ? ' · presente' : f.presente === false ? ' · no presente' : '') +
      (Number.isFinite(f.frecuencia) ? ' · frecuencia ' + f.frecuencia : '')
    );
  }
  function showVirtual() {
    const target = $('virtual-resumen');
    target.replaceChildren();
    $('virtual-quitar').disabled = auxBusy || !hasVirtual();
    if (!hasVirtual()) {
      virtualMessage.textContent = 'No hay una captura virtual activa.';
      return;
    }
    virtualMessage.textContent = virtualOrigin(virtual);
    const fields = n('div');
    fields.className = 'fields';
    const moduleList = entriesOf(virtual.modulos ?? virtual.resumen?.modulos);
    for (const [id, m] of moduleList) {
      if (typeof id !== 'string' || !m || typeof m !== 'object') continue;
      const box = n('div');
      box.className = 'field';
      const identity = m.ident ?? m.identidad ?? m;
      box.append(n('h3', text(m.nombre, id)));
      const faults = Array.isArray(m.averias)
        ? m.averias
        : Array.isArray(m.codigos)
          ? m.codigos
          : [];
      const count = Array.isArray(m.averias)
        ? m.averias.length
        : Number.isInteger(m.averias)
          ? m.averias
          : Number.isInteger(m.totalAverias)
            ? m.totalAverias
            : Number.isInteger(m.averiasTotal)
              ? m.averiasTotal
              : faults.length || null;
      const pairs = [
        ['Variante declarada', scalar(identity?.variante)],
        ['Averías de la captura', count === null ? 'No consta' : String(count)],
      ];
      if (typeof m.identificado === 'boolean')
        pairs.push(['Identificación en la captura', m.identificado ? 'Aportada' : 'No consta']);
      if (Array.isArray(m.canales)) pairs.push(['Canales disponibles', String(m.canales.length)]);
      box.append(facts(pairs));
      const faultList = faults.map(faultLabel).filter(Boolean);
      if (faultList.length) {
        const ul = n('ul');
        for (const code of faultList.slice(0, 30)) ul.append(n('li', code));
        box.append(n('strong', 'Averías virtuales'), ul);
        if (faultList.length > 30) box.append(n('small', 'Se muestran los primeros 30 registros.'));
      }
      fields.append(box);
    }
    if (fields.children.length) target.append(fields);
    const copies = Array.isArray(virtual.copias)
      ? virtual.copias.length
      : Number.isInteger(virtual.copias)
        ? virtual.copias
        : null;
    if (copies !== null) target.append(n('p', 'Copias declaradas en la captura: ' + copies + '.'));
    if (virtual.fechaCarga) target.append(n('p', 'Carga local: ' + date(virtual.fechaCarga) + '.'));
    if (text(virtual.criterio, ''))
      target.append(n('p', 'Criterio del ejercicio: ' + virtual.criterio));
  }
  function reachedActuator(p) {
    return (
      p?.tipo === 'actuador' &&
      p?.aprobable === true &&
      typeof p.planId === 'string' &&
      plans.some(
        (plan) => plan.id === p.planId && plan.modo === 'demo' && plan.estado === 'terminado',
      )
    );
  }
  function canReply(p) {
    return (
      !!p &&
      typeof p.id === 'string' &&
      ((['valor-vivo', 'comprobacion'].includes(p.tipo) && p.estado === 'pendiente') ||
        (p.tipo === 'actuador' &&
          ['plan-pendiente', 'pendiente'].includes(p.estado) &&
          reachedActuator(p)))
    );
  }
  function showGuide() {
    const derived = JSON.stringify([requests, notes, requests.map((p) => canReply(p))]);
    if (derived === guideKey) return;
    guideKey = derived;
    const target = $('diagnostico-pruebas'),
      listNotes = $('diagnostico-notas-lista');
    const drafts = new Map(
      [...(target.querySelectorAll?.('textarea[data-diagnostico-id]') || [])].map((e) => [
        e.dataset.diagnosticoId,
        e.value,
      ]),
    );
    target.replaceChildren();
    listNotes.replaceChildren();
    guideMessage.textContent = requests.length
      ? requests.length +
        (requests.length === 1 ? ' petición en la sesión.' : ' peticiones en la sesión.')
      : 'No hay peticiones de revisión.';
    for (const p of requests) {
      if (!p || typeof p !== 'object' || !Object.hasOwn(guideTypes, p.tipo)) continue;
      const box = n('article'),
        status = n('span', guideStates[p.estado] || 'Estado no reconocido');
      box.className = 'field';
      status.className = 'tag';
      const safe = Object.hasOwn(guideStates, p.estado);
      box.append(
        n('h3', guideTypes[p.tipo] + ' · ' + text(p.modulo)),
        status,
        n('p', text(p.pregunta, 'Sin pregunta registrada.')),
      );
      box.append(
        facts([
          ['Prueba aprobable', p.aprobable === true ? 'Sí · solo plan simulado' : 'No'],
          ['Fecha', date(p.fecha)],
        ]),
      );
      if (typeof p.planId === 'string') box.append(n('p', 'Plan simulado asociado: ' + p.planId));
      if (text(p.razon, '')) box.append(n('p', p.razon));
      if (text(p.respuesta, ''))
        box.append(n('strong', 'Respuesta humana registrada'), n('p', p.respuesta));
      if (safe && canReply(p)) {
        const label = n('label', 'Respuesta humana escrita'),
          input = n('textarea'),
          controls = n('form');
        controls.autocomplete = 'off';
        input.rows = 3;
        input.maxLength = 280;
        input.required = true;
        input.spellcheck = true;
        input.dataset.diagnosticoId = p.id;
        input.value = drafts.get(p.id) || '';
        const b = n('button', 'Registrar respuesta');
        b.type = 'submit';
        b.className = 'primary';
        label.append(input);
        controls.append(label, b);
        box.append(controls);
        controls.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!canReply(requests.find((x) => x.id === p.id))) return;
          const respuesta = input.value.trim();
          if (!respuesta) return;
          b.disabled = true;
          guideError.textContent = '';
          await auxiliary(
            '/agente/panel-responder',
            { id: p.id, respuesta },
            (r) => {
              if (r.peticion?.id !== p.id)
                throw Error('No se pudo verificar el registro de la respuesta.');
              input.value = '';
              requests = requests.map((x) => (x.id === p.id ? r.peticion : x));
              showGuide();
            },
            guideError,
          );
          b.disabled = false;
        });
      } else if (p.tipo === 'actuador' && p.estado === 'plan-pendiente') {
        const policy = n(
          'p',
          'No se admite respuesta hasta que termine el plan simulado asociado.',
        );
        policy.className = 'note';
        box.append(policy);
      }
      target.append(box);
    }
    for (const row of notes.slice(-12)) {
      if (!text(row?.texto, '')) continue;
      listNotes.append(
        n('li', date(row.fecha) + ' · ' + text(row.modulo) + ' · Nota de IA: ' + row.texto),
      );
    }
    $('diagnostico-notas').hidden = !listNotes.children.length;
  }
  function syncAux(data) {
    if (Object.hasOwn(data, 'virtual')) virtual = data.virtual;
    if (Array.isArray(data.pruebas)) requests = data.pruebas;
    if (Array.isArray(data.notas)) notes = data.notas;
    if (Array.isArray(data.casos)) cases = data.casos;
    if (cases.length && !cases.some((x) => x?.id === virtualCase.value && caseSet.has(x.id)))
      virtualCase.value = 'vanos';
    showVirtual();
    showGuide();
  }
  async function auxiliary(path, body, commit, error) {
    if (auxBusy || inFlight || approving) {
      error.textContent = 'Hay otra consulta en curso. Espera y vuelve a intentarlo.';
      return;
    }
    auxBusy = true;
    refresh.disabled = true;
    for (const b of virtualActions) b.disabled = true;
    try {
      const reply = await call(path, body);
      commit(reply);
    } catch (e) {
      error.textContent = text(e?.message);
    } finally {
      auxBusy = false;
      refresh.disabled = false;
      for (const b of virtualActions) b.disabled = false;
      $('virtual-quitar').disabled = !hasVirtual();
      schedule();
    }
  }
  function virtualAction(body) {
    virtualError.textContent = '';
    void auxiliary(
      '/agente/panel-virtual',
      body,
      (result) => {
        if (!result || !Object.hasOwn(result, 'virtual'))
          throw Error('No se pudo verificar la captura activa.');
        virtual = result.virtual;
        pick++;
        virtualInput.value = '';
        virtualFile.value = '';
        showVirtual();
      },
      virtualError,
    );
  }
  $('virtual-cargar').addEventListener('click', () => {
    const textRaw = virtualInput.value.trim();
    virtualError.textContent = '';
    if (
      !textRaw ||
      textRaw.length > virtualLimit ||
      new TextEncoder().encode(textRaw).byteLength > virtualLimit
    ) {
      virtualError.textContent = 'Añade un objeto JSON; el límite local es de 128 KiB.';
      return;
    }
    let captura;
    try {
      captura = JSON.parse(textRaw);
    } catch {
      virtualError.textContent = 'El texto no es JSON válido.';
      return;
    }
    if (!captura || typeof captura !== 'object' || Array.isArray(captura)) {
      virtualError.textContent = 'La captura debe ser un objeto JSON compatible.';
      return;
    }
    virtualAction({ accion: 'cargar', captura });
  });
  $('virtual-armar-caso').addEventListener('click', () => {
    if (caseSet.has(virtualCase.value)) virtualAction({ accion: 'caso', id: virtualCase.value });
  });
  $('virtual-quitar').addEventListener('click', () => virtualAction({ accion: 'quitar' }));
  virtualInput.addEventListener('input', () => {
    pick++;
  });
  virtualFile.addEventListener('change', async () => {
    const file = virtualFile.files?.[0],
      ticket = ++pick;
    if (!file) return;
    if (file.size > virtualLimit) {
      virtualError.textContent = 'El archivo supera el límite local de 128 KiB.';
      virtualFile.value = '';
      return;
    }
    try {
      const json = await file.text();
      if (ticket !== pick) return;
      virtualInput.value = json;
      virtualFile.value = '';
      virtualError.textContent = '';
      virtualMessage.textContent =
        'Archivo leído localmente. Pulsa «Cargar captura» para activarlo.';
    } catch {
      if (ticket === pick) virtualError.textContent = 'No se pudo leer el archivo JSON.';
    }
  });

  void reload();
})();
