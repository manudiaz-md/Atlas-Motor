'use strict';
(() => {
  const el = (id) => document.getElementById(id);
  const archivo = (id) => el(id).files[0];
  function bajar(nombre, contenido) {
    const link = document.createElement('a');
    link.download = nombre;
    link.href = URL.createObjectURL(
      new Blob([contenido], {
        type: nombre.endsWith('.json') ? 'application/json' : 'application/octet-stream',
      }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }
  async function texto(id, max) {
    const f = archivo(id);
    if (!f || f.size > max) throw Error('Falta el archivo o supera el tamaño permitido.');
    return (await f.text()).trim();
  }
  function bloque(inputs, salida, exportar, nombre) {
    let revision = 0;
    function borrar() {
      revision++;
      el(salida).textContent = '';
      el(exportar).disabled = true;
      el(exportar).onclick = null;
    }
    for (const id of inputs) el(id).onchange = borrar;
    return async (fn) => {
      borrar();
      const turno = revision;
      try {
        const { datos, mensaje } = await fn();
        if (turno !== revision) return;
        el(salida).textContent = mensaje;
        el(exportar).disabled = false;
        el(exportar).onclick = () => bajar(nombre, JSON.stringify(datos, null, 2));
      } catch (e) {
        if (turno === revision) el(salida).textContent = e.message;
      }
    };
  }
  const caja = bloque(['antes', 'despues'], 'revision', 'expPlan', 'TITAN-plan-manual.json');
  function comparar(demo) {
    return caja(async () => {
      const a = demo ? TitanCodificacion.demo().orden : await texto('antes', 262144);
      const b = demo
        ? a.replace('automática', 'manual').replace('automatik', 'schaltgetriebe')
        : await texto('despues', 262144);
      const datos = { ...ProyectoE46.plan(a, b), ejemplo: demo };
      const mensaje = [
        demo ? 'EJEMPLO FICTICIO' : 'Propuesta pendiente de validación',
        ...datos.cambios.map(
          (x) => x.nombre + ' · ' + (x.antes ?? '—') + ' → ' + (x.despues ?? '—'),
        ),
        ...datos.pendientes.map((x) => 'Revisar · ' + x),
        '',
        ...datos.verificar,
      ].join('\n');
      return { datos, mensaje };
    });
  }
  el('plan').onclick = () => comparar(false);
  el('ejemplo').onclick = () => comparar(true);
  const cotejo = bloque(
    ['original', 'segunda', 'candidata'],
    'informe',
    'expBin',
    'TITAN-cotejo.json',
  );
  el('comparar').onclick = () =>
    cotejo(async () => {
      const a = archivo('original'),
        b = archivo('segunda');
      if (a && b && a.name === b.name && a.lastModified === b.lastModified)
        throw Error('Selecciona dos lecturas independientes.');
      const datos = await ProyectoE46.cotejar(a, b, archivo('candidata')),
        c = datos.candidata;
      return {
        datos,
        mensaje: [
          datos.version + ' · Dos lecturas idénticas',
          datos.original,
          datos.controles,
          c
            ? 'Candidata · ' +
              c.sha256 +
              '\n' +
              c.controles +
              '\nBytes distintos dentro de calibración · ' +
              c.bytesCalibracion +
              '\nFuera de calibración · ' +
              c.bytesFuera +
              (c.bytesFuera ? ' · Detén la revisión y comprueba la procedencia.' : '')
            : 'Sin candidata',
          'No acredita compatibilidad ni autoriza escritura.',
        ].join('\n'),
      };
    });
  el('original').addEventListener('change', () => {
    el('huella').value = '';
    el('rescate').textContent = '';
  });
  el('recuperar').onclick = async () => {
    const hash = el('huella').value.trim(),
      f = archivo('original');
    try {
      const bytes = await ProyectoE46.recuperar(f, hash);
      if (f !== archivo('original') || hash !== el('huella').value.trim()) return;
      bajar('TITAN-original-' + hash.slice(0, 12) + '.bin', bytes);
      el('rescate').textContent = 'Descarga solicitada. El archivo de origen permanece intacto.';
    } catch (e) {
      el('rescate').textContent = e.message;
    }
  };
  let raw,
    base,
    historial = [],
    turno = 0;
  function resumen() {
    const { cambios } = ProyectoE46.borrador(raw, historial);
    el('resumen').textContent =
      cambios.length +
      ' celdas cambiadas. ' +
      cambios
        .slice(-5)
        .map(
          (c) =>
            c.tabla +
            ' · ' +
            c.rpm +
            ' rpm / ' +
            c.carga +
            ' · ' +
            c.original +
            ' → ' +
            c.valor +
            ' ' +
            c.unidad,
        )
        .join('\n');
    el('expMapa').disabled = el('expSesion').disabled = !cambios.length;
    el('deshacer').disabled = !historial.length;
  }
  function dibujar() {
    const tabla = el('celdas'),
      m = el('tabla').selectedIndex;
    const x = ProyectoE46.borrador(raw, historial).copia.mapas[m];
    el('identificacion').textContent = [
      base.datos,
      base.centralita,
      base.firmware,
      base.calibracion,
      'Carga en ' + base.unidadCarga,
    ].join(' · ');
    tabla.replaceChildren();
    const fila = tabla.insertRow();
    for (const v of ['RPM / carga', ...x.carga]) {
      const th = document.createElement('th');
      th.textContent = v;
      fila.append(th);
    }
    x.valores.forEach((f, i) => {
      const tr = tabla.insertRow();
      tr.insertCell().textContent = x.rpm[i];
      f.forEach((v, j) => {
        const campo = document.createElement('input');
        campo.value = v;
        campo.inputMode = 'decimal';
        campo.setAttribute('aria-label', x.rpm[i] + ' rpm, carga ' + x.carga[j]);
        const marcar = (valor) =>
          campo.classList.toggle('cambio', valor !== base.mapas[m].valores[i][j]);
        marcar(v);
        campo.onchange = () => {
          const normal = campo.value.trim().replace(',', '.');
          if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normal) || Math.abs(Number(normal)) > 1e7) {
            campo.value = v;
            el('resumen').textContent = 'Valor inválido. Se conserva el anterior.';
            return;
          }
          const valor = Number(normal);
          if (valor === v) return;
          historial.push({ m, i, j, valor });
          try {
            resumen();
            v = valor;
            marcar(v);
          } catch (e) {
            historial.pop();
            campo.value = v;
            el('resumen').textContent = e.message;
          }
        };
        tr.insertCell().append(campo);
      });
    });
    resumen();
  }
  async function abrir(demo) {
    const actual = ++turno;
    el('editor').hidden = true;
    el('resumen').textContent = '';
    try {
      const entrada = demo ? JSON.stringify(demoMapas()) : await texto('mapa', 1048576);
      if (actual !== turno) return;
      base = Mapas.leer(entrada);
      raw = entrada;
      historial = [];
      el('tabla').replaceChildren(...base.mapas.map((x) => new Option(x.id + ' · ' + x.unidad)));
      dibujar();
      el('editor').hidden = false;
    } catch (e) {
      if (actual === turno) el('resumen').textContent = e.message;
    }
  }
  el('mapa').onchange = () => abrir(false);
  el('muestra').onclick = () => {
    el('mapa').value = '';
    abrir(true);
  };
  el('tabla').onchange = dibujar;
  el('deshacer').onclick = () => {
    historial.pop();
    dibujar();
  };
  el('restablecer').onclick = () => {
    historial = [];
    dibujar();
  };
  function exportar(sesion) {
    try {
      const copia = JSON.stringify(ProyectoE46.borrador(raw, historial).copia);
      bajar(
        sesion ? 'TITAN-sesion.json' : 'TITAN-borrador.json',
        sesion ? Mapas.guardarSesion(raw, copia) : copia,
      );
    } catch (e) {
      el('resumen').textContent = e.message;
    }
  }
  el('expMapa').onclick = () => exportar(false);
  el('expSesion').onclick = () => exportar(true);
})();
