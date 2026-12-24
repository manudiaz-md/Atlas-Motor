'use strict';
/* Sesión completa: un botón, el avance paso a paso y lo que se ha guardado. */
function crearControlSesion({ byId, post, enviar, node, errText, tarea, modo, alAcabar, ocupar }) {
  const $ = (id) => byId('sesion-' + id);
  const CHIP = {
    pendiente: ['Pendiente', 'unread'],
    'en curso': ['Leyendo', ''],
    hecho: ['Hecho', 'ok'],
    'con avisos': ['Con avisos', 'warning'],
    'no hecho': ['No hecho', 'warning'],
  };
  let pantalla = null,
    siguiendo = false;

  /* Con la pantalla bloqueada el portátil se duerme y corta la lectura. */
  async function despierto(si) {
    try {
      if (si) pantalla ??= await navigator.wakeLock.request('screen');
      else {
        await pantalla?.release();
        pantalla = null;
      }
    } catch {
      pantalla = null;
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (siguiendo && document.visibilityState === 'visible') {
      pantalla = null;
      void despierto(true);
    }
  });

  const quedan = (s) =>
    !Number.isFinite(s)
      ? ''
      : s > 90
        ? ' · quedan unos ' + Math.round(s / 60) + ' min'
        : ' · queda poco más de ' + s + ' s';
  function pintar(p) {
    const lista = $('pasos');
    lista.replaceChildren();
    for (const x of p.pasos) {
      const li = node('li', null, 'field'),
        [texto, tono] = CHIP[x.estado] ?? CHIP.pendiente;
      li.append(node('strong', x.titulo), node('span', texto, 'chip ' + tono));
      const detalle =
        x.texto +
        (Number.isFinite(x.porcentaje) ? ' ' + x.porcentaje + ' %' : '') +
        quedan(x.quedan);
      if (detalle.trim()) li.append(node('p', detalle.trim(), 'muted'));
      if (!p.activa && x.avisos.length) {
        const ul = node('ul');
        for (const a of x.avisos) ul.append(node('li', a));
        li.append(ul);
      }
      lista.append(li);
    }
  }
  function final(p) {
    const roto = p.pasos.some((x) => x.estado !== 'hecho');
    $('estado').textContent = p.error
      ? p.error
      : (p.cancelando || roto
          ? 'Sesión guardada. Mira abajo lo que no se ha podido leer.'
          : 'Sesión completa. Está todo guardado.') +
        (p.carpeta ? ' Carpeta: ' + p.carpeta + '.' : '');
    $('fin').hidden = !p.carpeta;
    $('ver-mapa').hidden = !p.mapa;
  }
  async function seguir() {
    if (siguiendo) return;
    siguiendo = true;
    ocupar(true);
    $('empezar').hidden = true;
    $('cancelar').hidden = false;
    $('cancelar').disabled = false;
    $('fin').hidden = true;
    $('estado').textContent = 'Leyendo. No quites el contacto ni toques el cable.';
    void despierto(true);
    let p,
      fallos = 0;
    try {
      for (;;) {
        p = await enviar('/sesion/progreso', {}).catch(() => null);
        if (p) {
          fallos = 0;
          pintar(p);
          if (!p.activa) break;
          const x = p.pasos.find((y) => y.estado === 'en curso');
          if (x)
            tarea(
              p.cancelando ? 'Cancelando la sesión' : 'Sesión completa · ' + x.titulo,
              Number.isFinite(x.porcentaje) ? x.porcentaje : null,
            );
        } else if (++fallos > 10) throw Error('TITÁN no contesta. Ciérralo y ábrelo otra vez.');
        await new Promise((ok) => setTimeout(ok, 1000));
      }
    } catch (e) {
      p = null;
      $('estado').textContent = errText(e);
    } finally {
      siguiendo = false;
      tarea('');
      ocupar(false);
      void despierto(false);
      $('empezar').hidden = false;
      $('cancelar').hidden = true;
    }
    if (!p) return;
    if (p.lecturaPanel) alAcabar(p.lecturaPanel);
    final(p);
  }
  $('empezar').addEventListener('click', async () => {
    if (modo() !== 'fisico') {
      $('estado').textContent = 'La sesión completa lee el coche de verdad. Sal de la práctica.';
      return;
    }
    $('empezar').disabled = true;
    $('estado').textContent = 'Comprobando el cable…';
    try {
      await post('/sesion/empezar', { mapa: $('mapa').value, coche: $('coche').value });
      await seguir();
    } catch (e) {
      $('estado').textContent = errText(e);
    } finally {
      $('empezar').disabled = false;
    }
  });
  $('cancelar').addEventListener('click', () => {
    $('cancelar').disabled = true;
    void enviar('/sesion/cancelar', {}).catch(() => ($('cancelar').disabled = false));
  });
  // Si se recarga la página a mitad, se vuelve a enganchar.
  void enviar('/sesion/progreso', {})
    .then((p) => {
      if (p.activa) void seguir();
    })
    .catch(() => {});
}
