'use strict';
const Testo = (() => {
  const cap = 1048576,
    maxFilas = 10000;
  const schema = Object.freeze({
    time: ['t', 's'],
    tiempo: ['t', 's'],
    'régimen del motor': ['rpm', 'rpm'],
    'revoluciones del motor': ['rpm', 'rpm'],
    'carga del motor': ['cargaGenerica', 'mg/stk'],
    'avance de encendido': ['avance', 'deg CRK'],
    'integrador lambda banco 1': ['integradorB1', '%'],
    'integrador lambda banco 2': ['integradorB2', '%'],
    'vanos admisión real': ['admisionReal', 'deg CRK'],
    'vanos admisión consigna': ['admisionConsigna', 'deg CRK'],
    'vanos escape real': ['escapeReal', 'deg CRK'],
    'vanos escape consigna': ['escapeConsigna', 'deg CRK'],
    'temperatura del refrigerante': ['refrigerante', '°C'],
    'temperatura de admisión': ['aire', '°C'],
    'posición de la mariposa': ['mariposa', '%'],
    'tensión de batería': ['bateria', 'V'],
    'tensión de la batería': ['bateria', 'V'],
    'engine speed': ['rpm', 'rpm'],
    'engine load': ['cargaGenerica', 'mg/stk'],
    'ignition angle': ['avance', 'deg CRK'],
    'lambda integrator bank 1': ['integradorB1', '%'],
    'lambda integrator bank 2': ['integradorB2', '%'],
    'intake vanos actual position': ['admisionReal', 'deg CRK'],
    'intake vanos setpoint': ['admisionConsigna', 'deg CRK'],
    'exhaust vanos actual position': ['escapeReal', 'deg CRK'],
    'exhaust vanos setpoint': ['escapeConsigna', 'deg CRK'],
    'coolant temperature': ['refrigerante', '°C'],
    'intake air temperature': ['aire', '°C'],
    'throttle valve position': ['mariposa', '%'],
    'battery voltage': ['bateria', 'V'],
    'knock adaptation cyl 1': ['picado1', 'deg CRK'],
    'knock adaptation cyl 2': ['picado2', 'deg CRK'],
    'knock adaptation cyl 3': ['picado3', 'deg CRK'],
    'knock adaptation cyl 4': ['picado4', 'deg CRK'],
    'knock adaptation cyl 5': ['picado5', 'deg CRK'],
    'knock adaptation cyl 6': ['picado6', 'deg CRK'],
    maf_ti: ['cargaInyeccion', 'mg/stk'],
    maf_iga: ['cargaEncendido', 'mg/stk'],
    maf_ivvt: ['cargaVanos', 'mg/stk'],
  });
  const aliases = {
    'mg/stroke': 'mg/stk',
    'mg/stk': 'mg/stk',
    'deg c': '°C',
    '°c': '°C',
    'deg crk': 'deg CRK',
    '°crk': 'deg CRK',
    s: 's',
    rpm: 'rpm',
    '%': '%',
    v: 'V',
  };
  const norm = (x) => x.trim().toLowerCase().replace(/\s+/g, ' ');
  function tabla(s) {
    if (typeof s !== 'string' || s.length > cap)
      throw Error('CSV demasiado grande. Límite: 1 MiB.');
    const input = s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (input.includes('\u0000') || input.includes('\uFFFD'))
      throw Error('CSV ilegible. Exporta como UTF-8.');
    let rows = [],
      row = [],
      val = '',
      estado = 0;
    function cell() {
      if (row.length >= 128) throw Error('Demasiadas columnas.');
      row.push(val);
      val = '';
      estado = 0;
    }
    function line() {
      cell();
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      if (rows.length > maxFilas + 2) throw Error('Más de 10.000 muestras.');
    }
    for (let i = 0; i < input.length; i++) {
      const c = input[i];
      if (estado === 1) {
        if (c === '"') {
          if (input[i + 1] === '"') {
            val += '"';
            i++;
          } else estado = 2;
        } else {
          val += c;
        }
      } else if (c === ';') {
        cell();
      } else if (c === '\n') {
        line();
      } else if (estado === 2) {
        if (!/\s/.test(c)) throw Error('Texto tras comillas en el CSV.');
      } else if (c === '"') {
        if (val.length) throw Error('Comillas incorrectas en el CSV.');
        estado = 1;
      } else val += c;
      if (val.length > 4096) throw Error('Celda demasiado larga.');
    }
    if (estado === 1) throw Error('Comillas sin cerrar en el CSV.');
    if (val.length || row.length || estado === 2) line();
    return rows;
  }
  function num(v, name, fila) {
    const z = v.trim();
    if (!z || /^(n\/a|null|-)$/i.test(z)) return null;
    if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(z))
      throw Error('Dato no numérico en ' + name + ', fila de datos ' + fila + '.');
    const x = Number(z.replace(',', '.'));
    if (!Number.isFinite(x) || Math.abs(x) > 1e7)
      throw Error('Dato fuera del rango de importación en ' + name + '.');
    return x;
  }
  function importar(raw) {
    const rows = tabla(raw);
    if (rows.length < 3 || rows[0].length < 2)
      throw Error('Se esperan encabezados, fila de unidades y datos separados por punto y coma.');
    const [header, unidades, ...data] = rows;
    const lens = header.length;
    if (unidades.length !== lens || data.some((x) => x.length !== lens))
      throw Error('Las filas no tienen el mismo número de columnas.');
    const indices = new Map(),
      omitidas = [];
    for (let i = 0; i < lens; i++) {
      const n = norm(header[i]);
      if (!Object.hasOwn(schema, n)) {
        omitidas.push(header[i].trim());
        continue;
      }
      const [clave, esperada] = schema[n];
      if (indices.has(clave)) throw Error('Canal duplicado: ' + header[i] + '.');
      if (!Object.hasOwn(aliases, norm(unidades[i])) || aliases[norm(unidades[i])] !== esperada)
        throw Error('Unidad no compatible en ' + header[i] + ': se espera ' + esperada + '.');
      indices.set(clave, i);
    }
    for (const k of ['t', 'rpm'])
      if (!indices.has(k))
        throw Error(
          'Faltan Tiempo o Régimen del motor (Time o Engine speed); no se puede sincronizar el registro.',
        );
    let anterior = -1;
    const muestras = data.map((f, i) => {
      const m = Object.fromEntries([...indices].map(([k, j]) => [k, num(f[j], header[j], i + 1)]));
      if (m.t === null || m.rpm === null || m.t < 0 || m.rpm < 0 || m.t <= anterior)
        throw Error(
          'Tiempo no creciente, RPM o tiempo ausentes en la fila de datos ' + (i + 1) + '.',
        );
      anterior = m.t;
      return m;
    });
    const canales = [...indices].map(([id, i]) => ({
      id,
      encabezado: header[i].trim(),
      unidad: aliases[norm(unidades[i])],
    }));
    return { formato: 'titan-testo/1', canales, omitidas, muestras };
  }
  function arbol(muestras, actual, consigna) {
    const d = muestras.flatMap((m) =>
      m[actual] == null || m[consigna] == null
        ? []
        : [
            {
              t: m.t,
              rpm: m.rpm,
              actual: m[actual],
              consigna: m[consigna],
              error: m[actual] - m[consigna],
            },
          ],
    );
    if (!d.length)
      return { pares: 0, faltan: muestras.length, rmse: null, mae: null, pico: null, series: [] };
    const pico = d.reduce((p, q) => (Math.abs(q.error) > Math.abs(p.error) ? q : p));
    const rmse = Math.sqrt(d.reduce((a, x) => a + x.error ** 2, 0) / d.length);
    return {
      pares: d.length,
      faltan: muestras.length - d.length,
      rmse,
      mae: d.reduce((a, x) => a + Math.abs(x.error), 0) / d.length,
      pico,
      series: d,
    };
  }
  function evaluar(x) {
    const m = x.muestras,
      saltos = [];
    for (let i = 1; i < m.length; i++) {
      const duracion = m[i].t - m[i - 1].t;
      if (duracion > 0.5 + 1e-9) saltos.push({ desde: m[i - 1].t, hasta: m[i].t, duracion });
    }
    return {
      n: m.length,
      segundos: m.at(-1).t - m[0].t,
      rpmMin: m.reduce((a, v) => Math.min(a, v.rpm), Infinity),
      rpmMax: m.reduce((a, v) => Math.max(a, v.rpm), 0),
      saltos,
      admision: arbol(m, 'admisionReal', 'admisionConsigna'),
      escape: arbol(m, 'escapeReal', 'escapeConsigna'),
      cargaPorMapa: {
        inyeccion: x.canales.some((c) => c.id === 'cargaInyeccion'),
        encendido: x.canales.some((c) => c.id === 'cargaEncendido'),
        vanos: x.canales.some((c) => c.id === 'cargaVanos'),
      },
      limite:
        'Estadística de las muestras presentes, no diagnóstico de retenes ni autorización de ajustes. La carga genérica no se asigna a un mapa específico.',
    };
  }
  return { importar, evaluar };
})();
if (typeof module !== 'undefined') module.exports = Testo;
