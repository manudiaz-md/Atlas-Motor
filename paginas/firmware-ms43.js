'use strict';

const FirmwareMS43 = (() => {
  const versiones = Object.freeze(['430037', '430055', '430056', '430064', '430066', '430069']);

  const formatos = Object.freeze({
    524288: Object.freeze({
      tipo: 'Lectura completa',
      xdftipo: '512K',
      offset: 0x70042,
      bytes: 524288,
    }),
    32768: Object.freeze({ tipo: 'Lectura de calibración', xdftipo: '32K', bytes: 32768 }),
    65536: Object.freeze({
      tipo: 'Lectura de calibración',
      xdftipo: '64K',
      offset: 0x42,
      bytes: 65536,
    }),
  });

  function formato(n) {
    if (!Object.hasOwn(formatos, n)) {
      throw Error(
        'Tamaño no admitido. Se requiere un BIN completo de 512 KiB o un parcial de 32/64 KiB.',
      );
    }
    return formatos[n];
  }

  function identificar(n, bytes) {
    const f = formato(n);
    if (
      n === 32768 ||
      !bytes ||
      bytes.length !== 6 ||
      !Array.from(bytes).every((v) => Number.isInteger(v) && v >= 0x30 && v <= 0x39)
    ) {
      return {
        estado: 'no_identificado',
        tamano: f.bytes,
        tipo: f.tipo,
        nota: 'No se encontró una versión MS43 reconocida en el campo definido. No se asigna un XDF.',
      };
    }

    const marca = String.fromCharCode(...bytes);
    if (!versiones.includes(marca)) {
      return {
        estado: 'no_identificado',
        tamano: f.bytes,
        tipo: f.tipo,
        nota: 'El identificador no coincide con los seis perfiles comprobados. No se asigna un XDF.',
      };
    }

    const version = 'MS' + marca;
    const nombreXdf = 'Siemens_MS43_' + version + '_ENG_' + f.xdftipo + '_v1.16.xdf';
    return {
      estado: 'version_base_identificada',
      familia: 'Siemens MS43',
      version,
      tamano: f.bytes,
      tipo: f.tipo,
      nombreXdf,
      enlaceXdf: 'https://github.com/ms4x-net/ms43/blob/main/definitions/' + nombreXdf,
      nota: 'Versión base que declara el archivo. No certifica variante, parches, compatibilidad del programa ni integridad de la calibración.',
    };
  }

  function ascii(bytes) {
    return String.fromCharCode(...bytes);
  }

  async function leer(file) {
    const f = formato(file.size);
    const partes = async (at, len) => new Uint8Array(await file.slice(at, at + len).arrayBuffer());
    const ms43 = f.offset === undefined ? null : identificar(f.bytes, await partes(f.offset, 6));
    if (file.size === 65536) return ms43;

    const base = file.size === 524288 ? 0x48000 : 0;
    const cab = ascii(await partes(base + 0x42, 10));
    const pref = ascii(await partes(base + 8, 12));
    const ms42Cal = cab === '0110C6.DAT' && /^0110C6\d{6}$/.test(pref);

    if (ms42Cal && ms43?.estado === 'version_base_identificada') {
      return {
        estado: 'no_identificado',
        tamano: f.bytes,
        tipo: f.tipo,
        nota: 'Identificadores de MS42 y MS43 contradictorios. No se asigna un XDF.',
      };
    }

    if (ms42Cal) {
      if (file.size === 524288 && ascii(await partes(0x50036, 6)) !== '0110C6') {
        return {
          estado: 'no_identificado',
          tamano: f.bytes,
          tipo: f.tipo,
          nota: 'La calibración indica MS42 0110C6, pero el programa no confirma la versión. No se asigna un XDF.',
        };
      }

      const version = '0110C6';
      const nombreXdf =
        'Siemens_MS42_0110C6_ENG_' + (file.size === 524288 ? '512K' : '32K') + '_v1.3.xdf';
      return {
        estado: 'version_base_identificada',
        familia: 'Siemens MS42',
        version,
        tamano: f.bytes,
        tipo: f.tipo,
        nombreXdf,
        enlaceXdf: 'https://github.com/ms4x-net/ms42/blob/main/definitions/' + nombreXdf,
        nota: 'MS42 identificada para elegir la definición. TITÁN aún no interpreta sus mapas ni verifica sus checksums.',
      };
    }

    return (
      ms43 ?? {
        estado: 'no_identificado',
        tamano: f.bytes,
        tipo: f.tipo,
        nota: 'No coincide con el perfil MS42 de 32 KiB comprobado. No se asigna un XDF.',
      }
    );
  }

  function comparar(a, b) {
    if (!a || !b) return 'Elige un segundo BIN si quieres comparar las versiones base.';
    if (a.estado !== 'version_base_identificada' || b.estado !== 'version_base_identificada') {
      return 'No comparables: no se pudo identificar la versión de los dos archivos.';
    }
    if (a.familia !== b.familia)
      return 'Familias distintas. Sus definiciones y mapas no son intercambiables.';
    if (a.version !== b.version)
      return 'Versiones base distintas. Identifica cada una con su XDF; no compares sus tablas directamente.';
    if (a.tamano !== b.tamano)
      return 'Misma versión base, pero formatos distintos. Usa el XDF correspondiente al tamaño de cada archivo.';
    return 'Misma versión base y mismo tamaño. Aun así hay que verificar variante, parches y ejes antes de comparar tablas.';
  }

  return { versiones, formato, identificar, leer, comparar };
})();

if (typeof module !== 'undefined') module.exports = FirmwareMS43;
