'use strict';
(() => {
  const q = (id) => document.getElementById(id);
  const input = q('ck-ms43-archivo'),
    estado = q('ck-ms43-estado'),
    out = q('ck-ms43-salida'),
    guardar = q('ck-ms43-guardar');
  const e = (tag, t) => {
    const a = document.createElement(tag);
    if (t !== undefined) a.textContent = t;
    return a;
  };
  let r = null,
    rev = 0;
  function reset() {
    rev++;
    r = null;
    estado.textContent = '';
    out.replaceChildren();
    guardar.disabled = true;
  }
  input.addEventListener('change', reset);
  q('ck-ms43-verificar').addEventListener('click', async () => {
    reset();
    const i = rev;
    try {
      const a = input.files[0];
      if (!a) throw Error('Selecciona un archivo BIN.');
      if (a.size !== 524288)
        throw Error(
          'La verificación requiere un BIN completo de 512 KiB. No se aplica a parciales.',
        );
      const x = ChecksumsMS43.verificar(await a.arrayBuffer());
      if (i !== rev) return;
      r = x;
      estado.textContent = x.coincide
        ? 'Coinciden las cuatro comprobaciones del perfil.'
        : 'Hay comprobaciones que no coinciden.';
      const ul = e('ul');
      for (const v of x.comprobaciones)
        ul.append(
          e(
            'li',
            v.nombre +
              ': ' +
              (v.coincide ? 'coincide' : 'no coincide') +
              ' · guardado ' +
              v.almacenado +
              ' · calculado ' +
              v.calculado,
          ),
        );
      out.append(ul, e('p', x.alcance));
      guardar.disabled = false;
    } catch (err) {
      if (i === rev) estado.textContent = err.message;
    }
  });
  guardar.addEventListener('click', () => {
    if (!r) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }),
    );
    const a = e('a');
    a.href = url;
    a.download = 'TITÁN - Comprobación MS43.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
})();
