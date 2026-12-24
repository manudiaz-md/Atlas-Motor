'use strict';
function crearControlLectura({ byId, post, modo, destino, autorizado, ocupado, leer, confirmar }) {
  const salida = byId('pc-pasos'),
    ejecutar = byId('pc-leer'),
    descargar = byId('pc-exportar');
  let ficha = null,
    activo = false;
  function pintar() {
    salida.replaceChildren();
    for (const paso of ficha.pasos) {
      const li = document.createElement('li');
      li.textContent = paso.nombre + ' · ' + paso.estado + ' · ' + paso.detalle;
      salida.append(li);
    }
    descargar.disabled = activo;
  }
  function paso(nombre, estado, detalle) {
    ficha.pasos.push({ nombre, estado, detalle });
    pintar();
  }
  async function comprobar() {
    if (activo || ocupado()) return;
    const fisico = modo() === 'fisico';
    if (fisico && (!autorizado() || destino() !== 'coche')) {
      salida.textContent = 'Selecciona Coche y confirma la conexión física.';
      descargar.disabled = true;
      return;
    }
    activo = true;
    ejecutar.disabled = true;
    descargar.disabled = true;
    const inicio = performance.now();
    ficha = {
      formato: 'titan-lectura/1',
      modo: modo(),
      destino: destino(),
      fecha: new Date().toISOString(),
      pasos: [],
      escritura: false,
    };
    pintar();
    try {
      if (fisico) {
        if (
          !(await confirmar(
            'Comprobar el motor del E46',
            'Con el coche detenido, contacto puesto y motor apagado, TITÁN comprobará el entorno y solicitará identificación, averías y una muestra en vivo. No borra fallos.',
          ))
        ) {
          paso('Sesión', 'Cancelada', 'Sin lecturas.');
          return;
        }
        const estado = await post('/tension/medir', { destino: 'coche' });
        let bloqueo = false;
        for (const p of estado.asistente.pasos) {
          if (p.id === 'dme') continue;
          paso(p.id, p.estado, [p.detalle, p.solucion].filter(Boolean).join(' '));
          if (p.id === 'tension') continue;
          if (p.estado === 'error' || (p.estado !== 'ok' && p.id !== 'contacto')) bloqueo = true;
        }
        if (bloqueo) {
          paso(
            'Lectura',
            'Pendiente',
            'Resuelve el primer aviso y repite. No se ha ejecutado IDENT.',
          );
          return;
        }
      } else
        paso(
          'Simulación',
          'Datos ficticios',
          'No se comprueba el cable ni se consulta el vehículo.',
        );
      for (const [accion, titulo, ayuda] of [
        [
          'identificar',
          'Identificación',
          'Comprueba contacto, puerto, variante y respuesta de la DME.',
        ],
        [
          'leer-averias',
          'Averías',
          'Revisa la ficha de lectura. Sin respuesta no equivale a cero fallos.',
        ],
        ['datos-vivo', 'Señales', 'Verifica que los canales estén disponibles para esta variante.'],
      ]) {
        if (
          modo() !== ficha.modo ||
          destino() !== ficha.destino ||
          ocupado() ||
          (fisico && !autorizado())
        ) {
          paso(titulo, 'Interrumpida', 'La sesión cambió o hay otra operación.');
          return;
        }
        const r = await leer(accion);
        if (
          !r ||
          r.modo !== ficha.modo ||
          r.accion !== accion ||
          r.modulo !== 'motor' ||
          (r.estadoInforme && r.estadoInforme !== 'ok')
        ) {
          paso(titulo, 'Sin confirmar', ayuda + ' Consulta el aviso en Motor.');
          return;
        }
        const n =
          accion === 'identificar'
            ? Object.keys(r.identidad || {}).length
            : accion === 'leer-averias'
              ? r.averias?.length
              : r.lectura?.length;
        if (
          !Number.isInteger(n) ||
          (!n && accion !== 'leer-averias') ||
          /sin confirmar|no confirmad|no validad|sin validar/i.test(
            r.estadoLecturaAverias || r.estadoLectura || '',
          )
        ) {
          paso(titulo, 'Sin confirmar', ayuda);
          return;
        }
        paso(
          titulo,
          fisico ? 'Respuesta' : 'Simulado',
          n +
            ' ' +
            { identificar: 'campos', 'leer-averias': 'averías leídas', 'datos-vivo': 'canales' }[
              accion
            ],
        );
      }
      paso(
        'Siguiente prueba',
        'Manual',
        'Motor → Datos en vivo → 30 s. Revisa frecuencia y huecos del CSV antes de una sesión larga.',
      );
    } catch {
      paso('Entorno', 'Interrumpido', 'Comprueba la sesión local, la conexión y la alimentación.');
    } finally {
      ficha.duracionMs = Math.round(performance.now() - inicio);
      activo = false;
      ejecutar.disabled = false;
      pintar();
    }
  }
  ejecutar.addEventListener('click', comprobar);
  descargar.addEventListener('click', () => {
    if (!ficha || activo) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(ficha, null, 2)], { type: 'application/json' }),
    );
    a.download = 'TITAN-lectura-' + ficha.modo + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  byId('pc-herramientas').addEventListener('click', async () => {
    const out = byId('pc-verificacion');
    try {
      const r = await post('/pc/herramientas');
      out.textContent = Object.entries(r)
        .map(([k, v]) => k + ' · ' + (v ? 'verificado' : 'sin verificar'))
        .join('  /  ');
    } catch {
      out.textContent = 'Verificación no disponible. Usa la sesión local de taller.';
    }
  });
}
