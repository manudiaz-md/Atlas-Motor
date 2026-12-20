'use strict';
(() => {
  const q = (id) => document.getElementById(id);
  const accion = q('bc-accion'),
    bins = q('bc-bins'),
    bloquesArchivo = q('bc-bloques');
  const algoritmo = q('bc-algoritmo'),
    stored = q('bc-stored'),
    estadoHex = q('bc-estado-inicial'),
    inicioHex = q('bc-inicio'),
    hastaHex = q('bc-hasta'),
    objetivoHex = q('bc-objetivo'),
    valorHex = q('bc-valor'),
    bits = q('bc-bits');
  const estadoTxt = q('bc-estado-txt'),
    salida = q('bc-salida'),
    guardar = q('bc-guardar');
  const e = (tag, t) => {
    const a = document.createElement(tag);
    if (t !== undefined) a.textContent = t;
    return a;
  };

  const campos = {
    proponer: [bloquesArchivo, algoritmo, stored],
    'semilla-crc16': [bloquesArchivo, objetivoHex],
    'semilla-suma32': [bloquesArchivo, objetivoHex],
    limite: [algoritmo, estadoHex, inicioHex, objetivoHex, hastaHex],
    'buscar-valor': [bits, valorHex],
  };
  function actualizarCampos() {
    const activos = new Set(campos[accion.value]);
    for (const campo of [
      bloquesArchivo,
      algoritmo,
      stored,
      estadoHex,
      inicioHex,
      hastaHex,
      objetivoHex,
      valorHex,
      bits,
    ]) {
      campo.closest('label').style.display = activos.has(campo) ? '' : 'none';
    }
    bins.closest('label').style.display =
      accion.value === 'buscar-valor' ||
      accion.value === 'limite' ||
      accion.value === 'semilla-crc16' ||
      accion.value === 'semilla-suma32' ||
      accion.value === 'proponer'
        ? ''
        : 'none';
    bins.multiple = accion.value === 'proponer';
  }
  accion.addEventListener('change', actualizarCampos);
  actualizarCampos();

  const hex = (n) => '0x' + (n >>> 0).toString(16);
  function numeroHex(input, nombre, opcional = false) {
    const v = input.value.trim();
    if (!v) {
      if (opcional) return undefined;
      throw Error('Falta ' + nombre + '.');
    }
    if (!/^0x[0-9a-f]+$/i.test(v) && !/^[0-9]+$/.test(v))
      throw Error(nombre + ' debe ser decimal o hexadecimal (0x...).');
    return Number(v);
  }
  async function leerBloques() {
    const f = bloquesArchivo.files[0];
    if (!f) throw Error('Selecciona el archivo de bloques (JSON con [[inicio,fin], ...]).');
    const datos = JSON.parse(await f.text());
    if (!Array.isArray(datos) || !datos.length)
      throw Error('El archivo de bloques debe ser un array no vacío de pares [inicio, fin].');
    return datos.map(([i, j]) => [Number(i), Number(j)]);
  }
  async function leerBins(minimo = 1) {
    const archivos = [...bins.files];
    if (archivos.length < minimo)
      throw Error(
        'Selecciona al menos ' +
          minimo +
          ' BIN completo' +
          (minimo > 1 ? 's' : '') +
          ' de 512 KiB.',
      );
    for (const a of archivos)
      if (a.size !== 524288)
        throw Error('"' + a.name + '" no mide 512 KiB. Se requiere una lectura completa.');
    return Promise.all(archivos.map((a) => a.arrayBuffer()));
  }

  let r = null,
    rev = 0;
  function reset() {
    rev++;
    r = null;
    estadoTxt.textContent = '';
    salida.replaceChildren();
    guardar.disabled = true;
  }
  for (const campo of [bins, bloquesArchivo, accion]) campo.addEventListener('change', reset);

  function renderResultado(obj) {
    const ul = e('ul');
    for (const [k, v] of Object.entries(obj))
      ul.append(e('li', k + ': ' + (Array.isArray(v) ? v.join(', ') : String(v))));
    salida.append(ul);
  }

  q('bc-ejecutar').addEventListener('click', async () => {
    reset();
    const i = rev;
    try {
      const act = accion.value;
      let resultado;

      if (act === 'proponer') {
        const bloques = await leerBloques();
        const buffers = await leerBins(1);
        const alg = algoritmo.value;
        const offset = numeroHex(stored, 'el offset del resultado guardado');
        resultado = BuscarChecksum.proponerYValidar({
          buffers,
          algoritmo: alg,
          bloques,
          storedOffset: offset,
        });
        if (resultado.valorSemilla !== undefined)
          resultado = { ...resultado, valorSemilla: hex(resultado.valorSemilla) };
        if (resultado.direccionSemilla !== undefined)
          resultado = { ...resultado, direccionSemilla: hex(resultado.direccionSemilla) };
        if (resultado.candidatosDireccion !== undefined)
          resultado = { ...resultado, candidatosDireccion: resultado.candidatosDireccion.map(hex) };
        if (buffers.length < 2 && resultado.estado === 'sin_contrastar') {
          estadoTxt.textContent =
            'Sin contrastar: añade más BIN independientes de la misma versión antes de dar esto por bueno.';
        } else {
          estadoTxt.textContent = 'Estado: ' + resultado.estado + '.';
        }
      } else if (act === 'semilla-crc16' || act === 'semilla-suma32') {
        const bloques = await leerBloques();
        const [buffer] = await leerBins(1);
        const objetivo = numeroHex(objetivoHex, 'el objetivo');
        if (act === 'semilla-crc16') {
          const candidatas = BuscarChecksum.buscarSemillaCRC16(buffer, bloques, objetivo);
          resultado = {
            candidatas: candidatas.length
              ? candidatas.map(hex)
              : 'sin solución: revisa bloques y objetivo',
          };
        } else {
          resultado = {
            semilla: hex(BuscarChecksum.despejarSemillaSuma32(buffer, bloques, objetivo)),
          };
        }
        estadoTxt.textContent =
          'Paso 1 sin contrastar: usa «Proponer y contrastar» con varios BIN antes de confiar en este valor.';
      } else if (act === 'limite') {
        const [buffer] = await leerBins(1);
        const alg = algoritmo.value,
          estado0 = numeroHex(estadoHex, 'el estado inicial'),
          inicio = numeroHex(inicioHex, 'el inicio del rango'),
          objetivo = numeroHex(objetivoHex, 'el objetivo'),
          hasta = numeroHex(hastaHex, 'hasta', true);
        const hallados = BuscarChecksum.buscarLimiteBloque(buffer, alg, estado0, inicio, objetivo, {
          hasta,
        });
        resultado = {
          limites_candidatos: hallados.length
            ? hallados.map(hex)
            : 'sin coincidencias en el rango indicado',
        };
        estadoTxt.textContent = hallados.length
          ? 'Encontrados ' + hallados.length + ' límite(s) candidato(s).'
          : 'Sin coincidencias.';
      } else if (act === 'buscar-valor') {
        const [buffer] = await leerBins(1);
        const b = Number(bits.value),
          v = numeroHex(valorHex, 'el valor a buscar');
        const hallados = BuscarChecksum.buscarOffsetValor(buffer, v, b);
        resultado = { offsets: hallados.length ? hallados.map(hex) : 'no aparece en el archivo' };
        estadoTxt.textContent = hallados.length
          ? 'Aparece en ' +
            hallados.length +
            ' posición(es). Un valor de 16 bits puede coincidir por azar: acota a una zona plausible.'
          : 'No aparece en el archivo.';
      }

      if (i !== rev) return;
      r = resultado;
      renderResultado(resultado);
      guardar.disabled = false;
    } catch (err) {
      if (i === rev) estadoTxt.textContent = err.message;
    }
  });

  guardar.addEventListener('click', () => {
    if (!r) return;
    const registro = {
      formato: 'titan-buscar-checksum/1',
      accion: accion.value,
      fecha: new Date().toISOString(),
      resultado: r,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(registro, null, 2)], { type: 'application/json' }),
    );
    const a = e('a');
    a.href = url;
    a.download = 'TITÁN - Búsqueda de checksum.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
})();
