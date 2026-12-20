'use strict';

// Lógica compartida (navegador y Node) para reconstruir el perfil de checksums de una
// versión MS43 distinta de la 430069 ya contrastada en checksums-ms43.js. No escribe nada:
// solo calcula a partir de los BIN que se le pasan. Ver docs/BUSCAR-CHECKSUM.md para el
// método completo y por qué un solo BIN nunca basta para confirmar un perfil.
//
// Esta es la misma lógica que antes solo existía como CLI en herramientas/buscar-checksum.cjs.
// herramientas/buscar-checksum.cjs reutiliza este módulo para su interfaz de terminal;
// buscar-checksum-ui.js lo usa para la sección "Buscar perfil de checksum" de Performance.html.
// Las dos vías comparten el mismo cálculo: ni el resultado ni las garantías cambian según
// desde dónde se ejecute.

const BuscarChecksum = (() => {
  const { crc } = typeof module !== 'undefined' ? require('./checksums-ms43.js') : ChecksumsMS43;

  function crcSobreBloques(buffer, bloques, semilla) {
    const b = new Uint8Array(buffer);
    return bloques.reduce((v, [i, j]) => crc(v, b.subarray(i, j)), semilla);
  }

  function sumaSobreBloques(buffer, bloques, semilla) {
    const v = new DataView(buffer);
    let s = semilla >>> 0;
    for (const [i, j] of bloques) {
      if ((j - i) % 2 !== 0)
        throw Error('Cada bloque de la suma de 16 bits debe tener longitud par.');
      for (let k = i; k < j; k += 2) s = (s + v.getUint16(k, true)) >>> 0;
    }
    return s;
  }

  // Devuelve todas las semillas de 16 bits (normalmente una sola) para las que
  // crcSobreBloques(buffer, bloques, semilla) === objetivo.
  function buscarSemillaCRC16(buffer, bloques, objetivo) {
    if (!(buffer instanceof ArrayBuffer))
      throw Error('Se espera un ArrayBuffer con el BIN completo.');
    if (!Array.isArray(bloques) || !bloques.length)
      throw Error('Indica al menos un bloque [inicio, fin].');

    const longitudTotal = bloques.reduce((n, [i, j]) => n + (j - i), 0);
    const ceros = new ArrayBuffer(longitudTotal);
    let cursor = 0;
    const bloquesCeros = bloques.map(([i, j]) => {
      const len = j - i;
      const r = [cursor, cursor + len];
      cursor += len;
      return r;
    });

    // T(semilla) = crc(semilla, ceros con la misma longitud y forma): la parte del resultado
    // que depende solo de la semilla, no de los datos reales (ver docs/BUSCAR-CHECKSUM.md).
    const t = (semilla) => crcSobreBloques(ceros, bloquesCeros, semilla);
    const base = [];
    for (let bit = 0; bit < 16; bit++) base.push(t(1 << bit));

    const c0 = crcSobreBloques(buffer, bloques, 0);
    const deseado = (objetivo ^ c0) & 0xffff;

    const candidatas = [];
    for (let semilla = 0; semilla < 0x10000; semilla++) {
      let valor = 0;
      for (let bit = 0; bit < 16; bit++) if (semilla & (1 << bit)) valor ^= base[bit];
      if (valor === deseado) candidatas.push(semilla);
    }
    return candidatas;
  }

  // La suma de monitorización es una acumulación aritmética: la semilla no hay que buscarla,
  // se despeja directamente a partir del resultado y de los datos ya conocidos.
  function despejarSemillaSuma32(buffer, bloques, objetivo) {
    const sinSemilla = sumaSobreBloques(buffer, bloques, 0);
    return ((objetivo >>> 0) - sinSemilla) >>> 0;
  }

  // Recorre [inicio, hasta) byte a byte (crc16) o palabra a palabra (suma32) partiendo de un
  // estado conocido, y devuelve cada posición donde el acumulado coincide con el objetivo:
  // esas posiciones son los límites de bloque candidatos.
  function buscarLimiteBloque(buffer, algoritmo, estado, inicio, objetivo, opciones = {}) {
    const hasta = opciones.hasta ?? buffer.byteLength;
    if (inicio < 0 || hasta > buffer.byteLength || inicio >= hasta)
      throw Error('Rango de búsqueda inválido.');

    const b = new Uint8Array(buffer);
    const v = new DataView(buffer);
    const hallados = [];

    if (algoritmo === 'crc16') {
      let valor = estado & 0xffff;
      for (let i = inicio; i < hasta; i++) {
        valor = crc(valor, b.subarray(i, i + 1));
        if (valor === (objetivo & 0xffff)) hallados.push(i + 1);
      }
    } else if (algoritmo === 'suma32') {
      if (inicio % 2 !== 0)
        throw Error('La suma de 16 bits requiere un inicio alineado a word (offset par).');
      let valor = estado >>> 0;
      for (let i = inicio; i + 2 <= hasta; i += 2) {
        valor = (valor + v.getUint16(i, true)) >>> 0;
        if (valor === objetivo >>> 0) hallados.push(i + 2);
      }
    } else {
      throw Error('Algoritmo no admitido: usa "crc16" o "suma32".');
    }
    return hallados;
  }

  // Busca dónde vive literalmente un valor de 16 o 32 bits dentro del BIN, por si la semilla
  // hallada corresponde a un número que de verdad está almacenado en el archivo (poco fiable
  // por sí sola: un valor de 16 bits aparece por azar unas 8 veces en un BIN de 512 KiB).
  function buscarOffsetValor(buffer, valor, bits) {
    if (bits !== 16 && bits !== 32) throw Error('bits debe ser 16 o 32.');
    const v = new DataView(buffer);
    const ancho = bits / 8;
    const objetivo = bits === 16 ? valor & 0xffff : valor >>> 0;
    const hallados = [];
    for (let i = 0; i + ancho <= buffer.byteLength; i++) {
      const actual = bits === 16 ? v.getUint16(i, true) : v.getUint32(i, true);
      if (actual === objetivo) hallados.push(i);
    }
    return hallados;
  }

  function leer(buffer, offset, bits) {
    if (bits !== 16 && bits !== 32) throw Error('bits debe ser 16 o 32.');
    const v = new DataView(buffer);
    return bits === 16 ? v.getUint16(offset, true) : v.getUint32(offset, true);
  }

  // Genera candidatos a partir de un BIN y los contrasta contra el resto, en vez de confiar en
  // el ajuste de uno solo (ver docs/BUSCAR-CHECKSUM.md § "Por qué un solo BIN no basta").
  function proponerYValidar({ buffers, algoritmo, bloques, storedOffset, bitsSemilla = 16 }) {
    if (!Array.isArray(buffers) || !buffers.length) throw Error('Indica al menos un BIN.');
    if (algoritmo !== 'crc16' && algoritmo !== 'suma32')
      throw Error('algoritmo debe ser "crc16" o "suma32".');

    const calcular = algoritmo === 'crc16' ? crcSobreBloques : sumaSobreBloques;
    const [entrenamiento, ...resto] = buffers;
    const objetivoEntrenamiento = leer(
      entrenamiento,
      storedOffset,
      algoritmo === 'crc16' ? 16 : 32,
    );

    const valorSemilla =
      algoritmo === 'crc16'
        ? buscarSemillaCRC16(entrenamiento, bloques, objetivoEntrenamiento)[0]
        : despejarSemillaSuma32(entrenamiento, bloques, objetivoEntrenamiento);

    const direcciones = buscarOffsetValor(entrenamiento, valorSemilla, bitsSemilla);

    if (!resto.length) {
      return {
        estado: 'sin_contrastar',
        aviso:
          'Solo hay un BIN: estos candidatos ajustan ese archivo, pero no demuestran que el rango sea el real.',
        valorSemilla,
        candidatosDireccion: direcciones,
      };
    }

    const sobreviven = direcciones.filter((direccion) =>
      resto.every((buf) => {
        const semilla = leer(buf, direccion, bitsSemilla);
        const objetivo = leer(buf, storedOffset, algoritmo === 'crc16' ? 16 : 32);
        return calcular(buf, bloques, semilla) === objetivo;
      }),
    );

    if (!sobreviven.length) {
      return {
        estado: 'sin_candidatos',
        aviso:
          'Ningún candidato se sostiene en los demás BIN: revisa bloques o la dirección del resultado.',
      };
    }
    if (sobreviven.length > 1) {
      return {
        estado: 'ambiguo',
        aviso:
          'Varias direcciones de semilla sobreviven a la contrastación. No elijas una por tu cuenta.',
        candidatosDireccion: sobreviven,
      };
    }
    return { estado: 'confirmado', direccionSemilla: sobreviven[0], contrastadoCon: resto.length };
  }

  // Control negativo: sobre una COPIA en memoria, cambia un byte dentro de un bloque propuesto
  // y comprueba que el resultado deja de coincidir. Si sigue coincidiendo, los bloques no cubren
  // de verdad esa posición (o el cálculo no depende de ella), y el perfil propuesto es sospechoso.
  // No modifica el archivo original en ningún caso.
  function fallaAlMutar({
    buffer,
    algoritmo,
    bloques,
    storedOffset,
    seedOffset,
    posicion,
    bitsSemilla = 16,
  }) {
    const calcular = algoritmo === 'crc16' ? crcSobreBloques : sumaSobreBloques;
    const bits = algoritmo === 'crc16' ? 16 : 32;
    const semilla = leer(buffer, seedOffset, bitsSemilla);
    const objetivo = leer(buffer, storedOffset, bits);
    if (calcular(buffer, bloques, semilla) !== objetivo)
      throw Error(
        'El BIN original no verifica: revisa semilla, bloques y objetivo antes del control.',
      );

    const copia = buffer.slice(0);
    new Uint8Array(copia)[posicion] ^= 0xff;
    const semillaMutada = leer(copia, seedOffset, bitsSemilla);
    return calcular(copia, bloques, semillaMutada) !== objetivo;
  }

  return {
    crcSobreBloques,
    sumaSobreBloques,
    buscarSemillaCRC16,
    despejarSemillaSuma32,
    buscarLimiteBloque,
    buscarOffsetValor,
    leer,
    proponerYValidar,
    fallaAlMutar,
  };
})();

if (typeof module !== 'undefined') module.exports = BuscarChecksum;
