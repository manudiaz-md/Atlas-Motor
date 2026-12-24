'use strict';
/* Probar componentes: se elige el módulo, TITÁN mira cuál lleva el coche y enseña lo que puede mover. */
function crearControlComponentes({ byId, post, node, errText, confirmar }) {
  const estado = byId('comp-estado'),
    aviso = byId('comp-aviso'),
    lista = byId('comp-lista'),
    modulos = [...document.querySelectorAll('[data-comp-modulo]')];
  let actual = null,
    trabajando = false;
  const frase = (t) => t.replace(/\.?$/, '.');

  function bloquear() {
    for (const b of [...modulos, ...lista.querySelectorAll('button')]) b.disabled = trabajando;
  }
  async function trabajar(texto, fn) {
    if (trabajando) return;
    trabajando = true;
    bloquear();
    aviso.textContent = '';
    estado.textContent = texto;
    try {
      await fn();
    } catch (e) {
      aviso.textContent = errText(e);
    } finally {
      trabajando = false;
      estado.textContent = actual ? actual.nombre + ' · ' + actual.sgbd : '';
      bloquear();
    }
  }
  async function probar(p, o, fila) {
    if (trabajando) return;
    const unica = p.opciones.length === 1;
    const permiso = await confirmar(
      p.titulo + (unica ? '' : ': ' + o.nombre),
      frase(p.aviso) +
        (p.ajuste
          ? ' Cambia un valor guardado en el módulo.'
          : ' Dura ' + p.segundos + ' s y se para solo.'),
    );
    if (!permiso) return;
    // La respuesta sale junto al botón que se ha pulsado.
    fila.after(aviso);
    await trabajar(p.titulo + '…', async () => {
      const r = await post('/componentes/probar', {
        modulo: actual.modulo,
        sgbd: actual.sgbd,
        prueba: p.id,
        opcion: o.id,
        confirmado: true,
      });
      aviso.textContent = r.ajuste
        ? r.titulo + ': hecho. Vuelve a leer las averías para comprobarlo.'
        : r.titulo +
          ': orden aceptada y ya parado. Si no se movió, revisa fusible, relé y cableado.';
    });
  }
  function pintar() {
    lista.before(aviso);
    lista.replaceChildren();
    for (const b of modulos)
      b.setAttribute('aria-pressed', String(b.dataset.compModulo === actual?.modulo));
    const grupos = new Map();
    for (const p of actual?.pruebas ?? []) grupos.set(p.grupo, [...(grupos.get(p.grupo) ?? []), p]);
    for (const [grupo, pruebas] of grupos) {
      const caja = node('div', null, 'sub');
      caja.append(node('h2', grupo));
      for (const p of pruebas) {
        const fila = node('div', null, 'prueba-coche'),
          botones = node('div', null, 'actions');
        for (const o of p.opciones) {
          const b = node('button', o.nombre, 'alt');
          b.type = 'button';
          b.setAttribute('aria-label', p.titulo + ': ' + o.nombre);
          b.addEventListener('click', () => void probar(p, o, fila));
          botones.append(b);
        }
        fila.append(node('strong', p.titulo), botones);
        caja.append(fila);
      }
      lista.append(caja);
    }
    if (actual && !grupos.size)
      lista.append(node('p', 'Este módulo no ofrece ninguna prueba conocida.'));
  }
  for (const b of modulos)
    b.addEventListener('click', () => {
      const nombre = b.querySelector('h2').textContent;
      void trabajar('Mirando qué módulo lleva el coche…', async () => {
        actual = null;
        pintar();
        actual = {
          ...(await post('/componentes/lista', { modulo: b.dataset.compModulo })),
          nombre,
        };
        pintar();
        estado.scrollIntoView({ block: 'start' });
      });
    });
}
