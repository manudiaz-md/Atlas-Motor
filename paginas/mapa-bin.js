'use strict';
const BinMapas = (() => {
  // Only six reviewed table definitions from a user-supplied, hash-pinned XDF.
  const XDF_HASH = 'fdaa96e6a60564ad1b9721691f07adee4be2d4bdb62fbbc5a22d526692c59370';
  const PROGRAMAS = new Set(['551fcd4e68e01e2a94b2e01baef242d8a0d1adcb5f2b866d5b3dcd38b6d12880']);
  const defs = [
    ['ip_iga_ron_91_pl_ivvt__n__maf', 'encendido', 'Avance real', '°CRK'],
    ['ip_iga_ron_98_pl_ivvt__n__maf', 'encendido', 'Avance real', '°CRK'],
    ['ip_ti_tco_2_pl_ivvt_1__n__maf', 'mezcla', 'Lambda real banco 1', 'λ'],
    ['ip_ti_tco_2_pl_ivvt_2__n__maf', 'mezcla', 'Lambda real banco 2', 'λ'],
    ['ip_cam_sp_tco_2_ex_pl__n__maf_iv', 'vanos', 'Posición real escape', '°CRK'],
    ['ip_cam_sp_tco_2_in_pl__n__maf_iv', 'vanos', 'Posición real admisión', '°CRK'],
  ];
  const igual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  async function sha(buf) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (x) =>
      x.toString(16).padStart(2, '0'),
    ).join('');
  }
  function plano(t, tag) {
    return [...t.children].filter((x) => x.tagName === tag);
  }
  function uno(t, tag) {
    const v = plano(t, tag);
    if (v.length !== 1) throw Error('Falta un bloque esperado en el XDF: ' + tag + '.');
    return v[0];
  }
  function contenido(t, tag) {
    return uno(t, tag).textContent.trim();
  }
  function entero(v) {
    if (typeof v !== 'string' || !/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(v))
      throw Error('Entero no válido en el XDF.');
    const x = Number(v);
    if (!Number.isSafeInteger(x)) throw Error('Entero fuera de rango.');
    return x;
  }
  function conversion(e) {
    const c = '-?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
    const m = new RegExp(
      '^(' + c + ')\\s*\\*\\s*X\\s*([+-]\\s*(?:\\d+(?:\\.\\d*)?|\\.\\d+))?$',
    ).exec(e.trim());
    if (!m) throw Error('Fórmula de conversión no admitida.');
    const k = Number(m[1]),
      b = m[2] ? Number(m[2].replace(/\s/g, '')) : 0;
    if (!Number.isFinite(k) || !Number.isFinite(b)) throw Error('Conversión fuera de rango.');
    return (x) => k * x + b;
  }
  async function definicion(xdf) {
    if (xdf.byteLength > 4 * 1048576 || (await sha(xdf)) !== XDF_HASH)
      throw Error(
        'XDF no verificado. Selecciona la definición MS430069 512K v1.16 original de MS4X, no Extended Load.',
      );
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(xdf);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('DTD o entidades no admitidos.');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const root = doc.documentElement;
    if (doc.querySelector('parsererror') || root.tagName !== 'XDFFORMAT')
      throw Error('No se pudo interpretar el XDF.');
    const h = uno(root, 'XDFHEADER'),
      b = uno(h, 'BASEOFFSET'),
      reg = uno(h, 'REGION');
    if (
      contenido(h, 'deftitle') !== 'MS430069' ||
      contenido(h, 'fileversion') !== '1.16' ||
      b.getAttribute('subtract') !== '0' ||
      entero(b.getAttribute('offset')) !== 0x70000 ||
      entero(reg.getAttribute('size')) !== 0x80000
    )
      throw Error('Cabecera de definición incompatible.');
    return { base: 0x70000, tablas: plano(root, 'XDFTABLE') };
  }
  function eje(t, id) {
    const es = plano(t, 'XDFAXIS').filter((x) => x.getAttribute('id') === id);
    if (es.length !== 1) throw Error('Eje ' + id + ' no unívoco.');
    return es[0];
  }
  function zona(z, base, rows, cols) {
    const d = uno(z, 'EMBEDDEDDATA'),
      bits = entero(d.getAttribute('mmedelementsizebits')),
      off = entero(d.getAttribute('mmedaddress'));
    if (
      d.getAttribute('mmedtypeflags') !== '0x02' ||
      ![8, 16].includes(bits) ||
      d.getAttribute('mmedmajorstridebits') !== '0' ||
      d.getAttribute('mmedminorstridebits') !== '0' ||
      entero(d.getAttribute('mmedrowcount')) !== rows ||
      (d.hasAttribute('mmedcolcount') ? entero(d.getAttribute('mmedcolcount')) : 1) !== cols
    )
      throw Error('Disposición no admitida en el XDF.');
    const bytes = bits / 8,
      start = base + off,
      fin = start + rows * cols * bytes;
    if (start < base || fin > 0x80000) throw Error('La tabla sale de la zona calibrable.');
    return {
      start,
      bytes,
      rows,
      cols,
      convert: conversion(uno(z, 'MATH').getAttribute('equation')),
    };
  }
  function leerZona(view, z) {
    return Array.from({ length: z.rows }, (_, i) =>
      Array.from({ length: z.cols }, (_, j) => {
        const at = z.start + (i * z.cols + j) * z.bytes;
        return z.convert(z.bytes === 1 ? view.getUint8(at) : view.getUint16(at, true));
      }),
    );
  }
  function planoMapas(def) {
    const pick = (fn, contexto) => {
      const a = def.tablas.filter(fn);
      if (a.length !== 1) throw Error('Tabla o eje no unívoco: ' + contexto + '.');
      return a[0];
    };
    return defs.map(([id, tipo, senal, unidadSenal]) => {
      const t = pick((x) => x.querySelector('title')?.textContent.trim() === id, id);
      const x = eje(t, 'x'),
        y = eje(t, 'y'),
        z = eje(t, 'z');
      const ligada = (e, unidad) => {
        if (contenido(e, 'units') !== unidad) throw Error('Unidad de eje incompatible.');
        const l = uno(e, 'embedinfo');
        if (l.getAttribute('type') !== '3') throw Error('Tipo de eje no admitido.');
        const ref = l.getAttribute('linkobjid'),
          n = entero(contenido(e, 'indexcount'));
        if (n < 2 || n > 40) throw Error('Tamaño de eje no admitido.');
        return zona(
          eje(
            pick((t) => t.getAttribute('uniqueid') === ref, ref),
            'z',
          ),
          def.base,
          n,
          1,
        );
      };
      const carga = ligada(x, 'mg/stk'),
        rpm = ligada(y, 'rpm');
      return {
        id,
        tipo,
        senal,
        unidadSenal,
        unidad: contenido(z, 'units'),
        carga,
        rpm,
        valores: zona(z, def.base, rpm.rows, carga.rows),
      };
    });
  }
  async function binario(buf) {
    if (buf.byteLength !== 0x80000) throw Error('Solo se admiten lecturas completas de 512 KiB.');
    const firma = new TextDecoder().decode(buf.slice(0x70042, 0x70048));
    if (firma !== '430069') throw Error('El identificador interno no coincide con MS430069.');
    const program = await sha(buf.slice(0, 0x70000));
    if (!PROGRAMAS.has(program))
      throw Error(
        'El programa del BIN no coincide con la referencia verificada. No se interpretan mapas de variantes o parches desconocidos.',
      );
    return { hash: await sha(buf), view: new DataView(buf) };
  }
  function extraer(d, view) {
    return d.map((m) => {
      const rpm = leerZona(view, m.rpm).flat(),
        carga = leerZona(view, m.carga).flat();
      for (const grid of [rpm, carga])
        if (grid.some((v, i) => !Number.isFinite(v) || v < 0 || (i && v <= grid[i - 1])))
          throw Error('Se rechazó un eje no creciente: ' + m.id + '.');
      return {
        id: m.id,
        tipo: m.tipo,
        senal: m.senal,
        unidadSenal: m.unidadSenal,
        unidad: m.unidad,
        rpm,
        carga,
        valores: leerZona(view, m.valores),
        definicion: 'MS4X MS430069 512K v1.16; SHA256 ' + XDF_HASH,
      };
    });
  }
  async function comparar(xdf, antes, despues) {
    const pl = planoMapas(await definicion(xdf)),
      [a, b] = await Promise.all([binario(antes), binario(despues)]);
    const ma = extraer(pl, a.view),
      mb = extraer(pl, b.view);
    return {
      antes: ma,
      despues: mb,
      shaAntes: a.hash,
      shaDespues: b.hash,
      unidadCarga: 'mg/stk',
      firmware: 'MS430069',
    };
  }
  return { XDF_HASH, comparar, conversion, zona, leerZona, extraer, igual };
})();
if (typeof module !== 'undefined') module.exports = BinMapas;
