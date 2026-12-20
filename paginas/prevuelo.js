'use strict';
function auditarPar(original, candidato, verificar) {
  const b = [original, candidato];
  if (b.some((x) => !(x instanceof ArrayBuffer) || x.byteLength !== 524288))
    throw Error('Selecciona dos BIN completos de 512 KiB. No se admiten lecturas parciales.');
  const [a, c] = b.map((x) => new Uint8Array(x));
  let diferencias = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== c[i]) diferencias++;
  const integridad = b.map((x, i) => {
    try {
      return { resultado: verificar(x) };
    } catch (e) {
      return { error: (i === 0 ? 'Original' : 'Candidato') + ': ' + e.message };
    }
  });
  return { diferencias, integridad, escrituraPermitida: false };
}
function interpretarEvidencia(v, huellas) {
  if (
    !v ||
    v.formato !== 'titan-emulacion/1' ||
    v.emulador !== 'MS43_EMULATOR' ||
    v.version !== '0.2.0' ||
    v.modo !== 'raw' ||
    !['warm-start', 'bateria-estandar'].includes(v.escenario) ||
    typeof v.informe !== 'string' ||
    !v.informe.trim() ||
    v.seguridadFisica !== 'No evaluada' ||
    v.escrituraPermitida !== false
  )
    throw Error('No es una evidencia de emulación compatible.');
  if (
    !huellas?.every((x) => /^[a-f0-9]{64}$/.test(x)) ||
    v.huellaOriginal !== huellas[0] ||
    v.huellaCandidato !== huellas[1] ||
    huellas.some((x) => !v.informe.toLowerCase().includes(x))
  )
    throw Error('Las huellas no corresponden a este original y candidato.');
  switch (v.codigo) {
    case 0:
      return (
        (v.escenario === 'warm-start' ? 'Arranque en caliente' : 'Batería estándar') +
        ' sin fallos de software detectados. Revisar diferencias; no certifica equivalencia.'
      );
    case 1:
      return 'La emulación notificó un fallo de software.';
    case 4:
      return 'Emulación incompleta: cobertura insuficiente para emitir un resultado favorable.';
    default:
      throw Error('La ejecución no produjo un resultado válido.');
  }
}
if (typeof module !== 'undefined') module.exports = { auditarPar, interpretarEvidencia };
if (typeof document !== 'undefined')
  (() => {
    const q = (id) => document.getElementById('prev-' + id);
    let revision = 0,
      huellas = null;
    const original = q('original'),
      candidato = q('candidato'),
      aud = q('auditoria'),
      ck = q('integridad');
    const ev = q('evidencia'),
      em = q('emulacion');
    function reset() {
      revision++;
      huellas = null;
      ev.value = '';
      ev.disabled = true;
      aud.textContent = 'Auditoría: pendiente.';
      ck.textContent = 'Checksums: pendientes.';
      em.textContent = 'Pendiente: primero audita ambos BIN.';
    }
    ev.disabled = true;
    ev.addEventListener('change', async () => {
      const intento = revision,
        f = ev.files[0];
      if (!f || !huellas) return;
      try {
        if (f.size > 2 * 1024 * 1024) throw Error('El informe es demasiado grande.');
        const v = JSON.parse(await f.text());
        if (intento !== revision || ev.files[0] !== f) return;
        em.textContent =
          interpretarEvidencia(v, huellas) +
          ' Evidencia importada sin firma. Seguridad física no evaluada.';
      } catch (e) {
        if (intento === revision && ev.files[0] === f) em.textContent = e.message;
      }
    });
    for (const input of [original, candidato]) input.addEventListener('change', reset);
    q('auditar').addEventListener('click', async () => {
      reset();
      const intento = revision;
      try {
        const a = original.files[0],
          b = candidato.files[0];
        if (!a || !b || a.size !== 524288 || b.size !== 524288)
          throw Error('Selecciona dos BIN completos de 512 KiB.');
        const buffers = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
        if (intento !== revision) return;
        const r = auditarPar(...buffers, ChecksumsMS43.verificar);
        aud.textContent =
          'Comparación de bytes: ' +
          r.diferencias.toLocaleString('es-ES') +
          ' distintos. No verifica el origen ni interpreta todos los cambios.';
        ck.textContent =
          r.integridad
            .map(
              (x, i) =>
                x.error ??
                (i === 0 ? 'Original' : 'Candidato') +
                  ': ' +
                  x.resultado.comprobaciones.filter((y) => y.coincide).length +
                  '/4 coincidencias',
            )
            .join(' · ') + '. El checksum de arranque no está cubierto.';
        if (!r.integridad.every((x) => x.resultado?.coincide === true)) {
          em.textContent = 'Bloqueada: comprobaciones de integridad sin resolver.';
          return;
        }
        if (!globalThis.crypto?.subtle) {
          em.textContent =
            'Sin verificación de huellas en este navegador. La evidencia no se puede asociar aquí.';
          return;
        }
        const digests = await Promise.all(
          buffers.map(async (x) =>
            Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', x)), (n) =>
              n.toString(16).padStart(2, '0'),
            ).join(''),
          ),
        );
        if (intento !== revision) return;
        huellas = digests;
        ev.disabled = false;
        em.textContent = 'Importa el JSON producido por el comparador local para estos dos BIN.';
      } catch (e) {
        if (intento === revision) aud.textContent = e.message;
      }
    });
  })();
