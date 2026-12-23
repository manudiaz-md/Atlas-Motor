/* TITÁN: análisis de registros CSV local, sin comunicación con el vehículo. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TitanBanco = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const PROTOCOLOS = Object.freeze({
    ralenti: 'Ralentí en caliente: 120 s, refrigerante a 80 °C o más.',
    crucero90: 'Crucero estable: 90 km/h en 5.ª, ventana mínima de 30 s.',
    crucero120: 'Crucero estable: 120 km/h en 5.ª, ventana mínima de 30 s.',
    aceleracion:
      'Aceleración registrada en rodillos o circuito: 3.ª, pedal al 95 % o más, de 2000 a 6500 rpm.',
    frio: 'Arranque en frío: motor inicialmente parado y refrigerante a 30 °C o menos; observar 10 s de marcha.',
  });
  const LIMITES = Object.freeze({
    frioC: 30,
    calienteC: 80,
    tensionV: 12.2,
    ralentiS: 120,
    cruceroS: 30,
    frioS: 10,
    cruceroToleranciaKmh: 3,
    pedalMin: 95,
    rpmDesde: 2000,
    rpmHasta: 6500,
    temperaturaComparableC: 5,
    tensionComparableV: 0.5,
  });
  const clean = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const key = (s) =>
    clean(s)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const names = {
    t: [
      'tiempo',
      'tiempo s',
      'tiempo ms',
      'segundos',
      'time',
      'time s',
      't',
      't s',
      'timestamp',
      'marca temporal',
      'fecha',
      'fecha hora',
    ],
    rpm: [
      'regimen del motor',
      'regimen motor',
      'regimen',
      'regimen rpm',
      'rpm',
      'engine speed',
      'motor rpm',
      'motordrehzahl',
    ],
    velocidad: [
      'velocidad',
      'velocidad vehiculo',
      'velocidad del vehiculo',
      'velocidad km h',
      'speed',
      'speed kmh',
      'speed kph',
      'vehicle speed',
      'fahrgeschwindigkeit',
    ],
    temperatura: [
      'temperatura',
      'temperatura refrigerante',
      'temperatura del refrigerante',
      'temperatura de refrigerante',
      'temperatura motor',
      'temperatura de motor',
      'temperatura del motor',
      'temperatura c',
      'temp refrigerante',
      'temp refrigerante c',
      'temp motor',
      'temp c',
      'coolant temperature',
      'coolant c',
      'kuehlmitteltemperatur',
    ],
    tension: [
      'tension',
      'tension de alimentacion',
      'tension de la bateria',
      'tension bateria',
      'tension de bateria',
      'voltaje',
      'voltaje bateria',
      'tension v',
      'voltaje v',
      'battery voltage',
      'battery v',
      'batt v',
      'versorgungsspannung',
    ],
    pedal: [
      'pedal',
      'pedal acelerador',
      'posicion pedal',
      'pedal del acelerador',
      'posicion del pedal',
      'pedal pct',
      'pedal percent',
      'accelerator pedal',
      'accelerator position',
      'fahrpedal',
      'fahrpedalstellung',
    ],
    marcha: ['marcha', 'marcha actual', 'marcha engranada', 'gear', 'getriebegang'],
    averias: ['averias activas', 'fallos activos', 'active faults', 'active fault count'],
  };
  const knownUnit = {
    t: new Map([
      ['s', 's'],
      ['sec', 's'],
      ['seg', 's'],
      ['segundos', 's'],
      ['ms', 'ms'],
      ['iso8601', 'iso'],
      ['iso', 'iso'],
    ]),
    rpm: new Map([
      ['rpm', 'rpm'],
      ['rev/min', 'rpm'],
      ['1/min', 'rpm'],
      ['min-1', 'rpm'],
    ]),
    velocidad: new Map([
      ['km/h', 'km/h'],
      ['kmh', 'km/h'],
      ['kph', 'km/h'],
      ['m/s', 'm/s'],
      ['mph', 'mph'],
    ]),
    temperatura: new Map([
      ['°c', 'c'],
      ['c', 'c'],
      ['celsius', 'c'],
      ['°f', 'f'],
      ['f', 'f'],
      ['k', 'k'],
    ]),
    tension: new Map([
      ['v', 'V'],
      ['volt', 'V'],
      ['voltios', 'V'],
      ['mv', 'mV'],
    ]),
    pedal: new Map([
      ['%', '%'],
      ['pct', '%'],
      ['porcentaje', '%'],
    ]),
    marcha: new Map([
      ['marcha', 'marcha'],
      ['gear', 'marcha'],
      ['-', 'marcha'],
    ]),
    averias: new Map([
      ['cantidad', 'cantidad'],
      ['fallos', 'cantidad'],
      ['count', 'cantidad'],
      ['-', 'cantidad'],
    ]),
  };
  const unit = (id, s) => knownUnit[id].get(clean(s).replace(/\s+/g, ''));
  const implied = {
    t: {
      'tiempo s': 's',
      'tiempo ms': 'ms',
      segundos: 's',
      'time s': 's',
      't s': 's',
      timestamp: 'iso',
      'marca temporal': 'iso',
      fecha: 'iso',
      'fecha hora': 'iso',
    },
    rpm: { rpm: 'rpm', 'motor rpm': 'rpm', 'regimen rpm': 'rpm' },
    velocidad: { 'velocidad km h': 'km/h', 'speed kmh': 'km/h', 'speed kph': 'km/h' },
    temperatura: {
      'temperatura c': 'c',
      'temp c': 'c',
      'temp refrigerante c': 'c',
      'coolant c': 'c',
    },
    tension: { 'tension v': 'V', 'voltaje v': 'V', 'battery v': 'V', 'batt v': 'V' },
    pedal: { 'pedal pct': '%', 'pedal percent': '%' },
    marcha: {
      marcha: 'marcha',
      'marcha actual': 'marcha',
      'marcha engranada': 'marcha',
      gear: 'marcha',
      getriebegang: 'marcha',
    },
    averias: {
      'averias activas': 'cantidad',
      'fallos activos': 'cantidad',
      'active faults': 'cantidad',
      'active fault count': 'cantidad',
    },
  };
  const lim = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  const n = (s) => {
    if (typeof s !== 'string') return null;
    const x = s.trim();
    if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(x)) return null;
    const v = Number(x.replace(',', '.'));
    return Number.isFinite(v) ? v : null;
  };
  const isoValue = (s) =>
    typeof s === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i.test(s.trim())
      ? Date.parse(s.trim()) / 1000
      : NaN;
  const dec = (v, p = 3) => (v === null || !Number.isFinite(v) ? null : +v.toFixed(p));
  const average = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  function splitCSV(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 1048576 || text.includes('\0'))
      throw Error('CSV local vacío, inválido o superior a 1 MiB.');
    text = text.replace(/^\uFEFF/, '');
    const head = text.split(/\r?\n|\r/, 1)[0].replace(/"(?:[^"]|"")*"/g, '');
    const separator = head.includes(';') ? ';' : head.includes('\t') ? '\t' : ',';
    const lines = [];
    let row = [],
      value = '',
      quote = false,
      closed = false;
    function field() {
      row.push(value.trim());
      value = '';
      closed = false;
    }
    function line() {
      field();
      if (row.some((x) => x !== '')) lines.push(row);
      row = [];
      if (lines.length > 10002) throw Error('El CSV supera las 10 000 muestras.');
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            value += '"';
            i++;
          } else {
            quote = false;
            closed = true;
          }
        } else value += c;
      } else if (c === separator) field();
      else if (c === '\r' || c === '\n') {
        line();
        if (c === '\r' && text[i + 1] === '\n') i++;
      } else if (c === '"') {
        if (value.trim() || closed) throw Error('Comillas CSV inválidas.');
        value = '';
        quote = true;
      } else {
        if (closed && !/\s/.test(c)) throw Error('Comillas CSV inválidas.');
        value += c;
      }
      if (value.length > 4096 || row.length > 125)
        throw Error('Una celda o fila del CSV supera el límite local.');
    }
    if (quote) throw Error('Hay una celda CSV con comillas sin cerrar.');
    if (value !== '' || row.length) line();
    if (lines.length < 2 || lines[0].length < 2)
      throw Error('Faltan encabezados o muestras del CSV.');
    if (lines.some((r) => r.length !== lines[0].length))
      throw Error('El CSV contiene filas con un número de columnas distinto.');
    return lines;
  }
  function identify(s) {
    const suffix = /\s*(?:\(([^()]+)\)|\[([^\[\]]+)\])\s*$/.exec(s);
    const title = key(suffix ? s.slice(0, suffix.index) : s);
    const id = Object.keys(names).find((k) => names[k].includes(title));
    if (!id) return null;
    const explicit = suffix?.[1] ?? suffix?.[2];
    return {
      id,
      headerUnit: explicit ? unit(id, explicit) : implied[id]?.[title],
      unknownUnit: !!explicit && !unit(id, explicit),
    };
  }
  function convert(id, u, raw) {
    if (!u || !raw) return null;
    let v = u === 'iso' ? isoValue(raw) : n(raw);
    if (!Number.isFinite(v)) return null;
    if (u === 'ms') v /= 1000;
    if (u === 'm/s') v *= 3.6;
    if (u === 'mph') v *= 1.609344;
    if (u === 'f') v = ((v - 32) * 5) / 9;
    if (u === 'k') v -= 273.15;
    if (u === 'mV') v /= 1000;
    switch (id) {
      case 't':
        return Number.isFinite(v) ? v : null;
      case 'rpm':
        return lim(v, 0, 18000) ? v : null;
      case 'velocidad':
        return lim(v, 0, 500) ? v : null;
      case 'temperatura':
        return lim(v, -80, 200) ? v : null;
      case 'tension':
        return lim(v, 0, 35) ? v : null;
      case 'pedal':
        return lim(v, 0, 100) ? v : null;
      case 'marcha':
        return Number.isInteger(v) && lim(v, 0, 10) ? v : null;
      case 'averias':
        return Number.isInteger(v) && lim(v, 0, 1000) ? v : null;
      default:
        return null;
    }
  }
  const safeLabel = /^[\p{L}\d][\p{L}\d .+-]{0,32}$/u;
  const vin = /(?:^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?:$|[^A-Z0-9])/i;
  function conditionText(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim();
    return safeLabel.test(s) && !vin.test(s) && !/(?:vin|bastidor|token|clave|contraseña)/i.test(s)
      ? s
      : null;
  }
  function conditions(x) {
    const rawSha = typeof x?.sha256 === 'string' ? x.sha256.trim() : '';
    const entorno = conditionText(x?.entorno);
    const controlado = { 'banco de rodillos': 'rodillos', 'circuito cerrado': 'circuito' };
    const alias = clean(entorno);
    return {
      combustible: conditionText(x?.combustible),
      entorno: Object.hasOwn(controlado, alias) ? controlado[alias] : entorno,
      sha256: /^[a-f0-9]{64}$/i.test(rawSha) ? rawSha.toLowerCase() : null,
    };
  }
  function read(text, avisos) {
    const all = splitCSV(text),
      header = all[0],
      columns = header.map(identify);
    const seen = new Set();
    for (const c of columns) {
      if (!c) continue;
      if (seen.has(c.id)) throw Error('Hay más de una columna para ' + c.id + '.');
      seen.add(c.id);
    }
    const time = columns.findIndex((c) => c?.id === 't');
    if (time < 0) throw Error('Falta el tiempo medido de las muestras.');
    const unitsRow = !!unit('t', all[1][time]);
    const availability = {};
    columns.forEach((c, i) => {
      if (!c) return;
      const rawUnit = unitsRow ? all[1][i] : '';
      const rowUnit = rawUnit ? unit(c.id, rawUnit) : undefined;
      if (
        c.unknownUnit ||
        (rawUnit && !rowUnit) ||
        (rowUnit && c.headerUnit && c.headerUnit !== rowUnit)
      ) {
        availability[c.id] = null;
        avisos.push(
          'Unidad no válida o contradictoria en «' + c.id + '». El canal se deja sin dato.',
        );
        return;
      }
      availability[c.id] = rowUnit || c.headerUnit || null;
      if (!availability[c.id])
        avisos.push('No consta una unidad inequívoca en «' + c.id + '». No se imputan muestras.');
    });
    if (!availability.t)
      throw Error('La unidad de tiempo no está identificada (s, ms o ISO 8601).');
    const from = unitsRow ? 2 : 1,
      rows = [];
    let base = null,
      last = null;
    for (let i = from; i < all.length; i++) {
      const raw = all[i],
        data = {
          t: null,
          rpm: null,
          velocidad: null,
          temperatura: null,
          tension: null,
          pedal: null,
          marcha: null,
          averias: null,
        };
      for (const [j, c] of columns.entries())
        if (c) data[c.id] = convert(c.id, availability[c.id], raw[j]);
      if (data.t === null || (last !== null && data.t <= last))
        throw Error(
          'El tiempo debe ser válido, creciente y sin duplicados (fila ' + (i + 1) + ').',
        );
      base ??= data.t;
      last = data.t;
      data.t -= base;
      rows.push(data);
    }
    if (rows.length < 2 || rows.length > 10000)
      throw Error('Se requieren de 2 a 10 000 muestras válidas.');
    return rows;
  }
  function splitRuns(rows, allowed, gap) {
    const runs = [];
    let run = [];
    for (const r of rows) {
      if (run.length && r.t - run.at(-1).t > gap) {
        runs.push(run);
        run = [];
      }
      if (allowed(r)) run.push(r);
      else if (run.length) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length) runs.push(run);
    return runs;
  }
  const warm = (r) =>
    lim(r.temperatura, LIMITES.calienteC, 200) && lim(r.tension, LIMITES.tensionV, 35);
  const activeFaultOk = (r) => r.averias === null || r.averias === 0;
  const duration = (x) => x.at(-1).t - x[0].t;
  function windowFor(rows, p, c, gap, notes) {
    const longest = (runs) =>
      runs.sort((a, b) => duration(b) - duration(a) || a[0].t - b[0].t)[0] ?? null;
    if (p === 'ralenti') {
      const found = longest(
        splitRuns(
          rows,
          (r) => warm(r) && lim(r.velocidad, 0, 1) && lim(r.rpm, 450, 1100) && activeFaultOk(r),
          gap,
        ),
      );
      if (found && duration(found) >= LIMITES.ralentiS) return found;
      notes.push(
        'No hay 120 s seguidos a 80 °C o más, detenido (0–1 km/h), entre 450 y 1100 rpm y con tensión desde 12,2 V.',
      );
      return null;
    }
    if (p === 'crucero90' || p === 'crucero120') {
      const kmh = p === 'crucero90' ? 90 : 120,
        tol = LIMITES.cruceroToleranciaKmh;
      if (rows.every((r) => r.marcha === null)) notes.push('El CSV no acredita la 5.ª marcha.');
      const found = longest(
        splitRuns(
          rows,
          (r) =>
            warm(r) &&
            r.marcha === 5 &&
            lim(r.velocidad, kmh - tol, kmh + tol) &&
            lim(r.rpm, 450, 18000) &&
            activeFaultOk(r),
          gap,
        ),
      );
      if (found && duration(found) >= LIMITES.cruceroS) return found;
      notes.push(
        'No hay 30 s seguidos en 5.ª a ' +
          kmh +
          ' ± ' +
          tol +
          ' km/h, refrigerante desde 80 °C y tensión desde 12,2 V.',
      );
      return null;
    }
    if (p === 'aceleracion') {
      if (!['rodillos', 'circuito'].includes(clean(c.entorno))) {
        notes.push(
          'Aceleración no acreditada: declara rodillos o circuito. No se admiten registros de vía pública.',
        );
        return null;
      }
      if (rows.every((x) => x.pedal === null) || rows.every((x) => x.marcha === null)) {
        notes.push('Aceleración no acreditada: falta telemetría de pedal o marcha.');
        return null;
      }
      const runs = splitRuns(
        rows,
        (r) =>
          warm(r) &&
          r.marcha === 3 &&
          lim(r.pedal, LIMITES.pedalMin, 100) &&
          lim(r.rpm, 450, 18000) &&
          activeFaultOk(r),
        gap,
      );
      for (const run of runs) {
        let start = -1;
        for (let i = 0; i < run.length; i++) {
          if (i > 0 && run[i].rpm < run[i - 1].rpm - 100) start = -1;
          if (run[i].rpm <= LIMITES.rpmDesde) start = i;
          if (start >= 0 && i > start && run[i].rpm >= LIMITES.rpmHasta) {
            const chosen = run.slice(start, i + 1);
            if (chosen.length >= 3) return chosen;
          }
        }
      }
      notes.push(
        'No se midió una subida completa de 2000 a 6500 rpm en 3.ª con pedal al 95 % o más, refrigerante desde 80 °C y tensión desde 12,2 V.',
      );
      return null;
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i];
      if (
        !lim(a.rpm, 0, 50) ||
        !lim(a.temperatura, -80, LIMITES.frioC) ||
        !lim(a.tension, LIMITES.tensionV, 35) ||
        !activeFaultOk(a) ||
        rows[i + 1].t - a.t > gap
      )
        continue;
      // Admite muestras de arranque entre parado y marcha estable, por un máximo de 5 s.
      let start = -1;
      for (let j = i + 1; j < rows.length && rows[j].t - a.t <= 5; j++) {
        if (
          rows[j].t - rows[j - 1].t > gap ||
          !lim(rows[j].rpm, 0, 18000) ||
          !activeFaultOk(rows[j])
        )
          break;
        if (rows[j].rpm >= 450) {
          start = j;
          break;
        }
      }
      if (start < 0) continue;
      for (let j = start + 1; j < rows.length; j++) {
        if (
          rows[j].t - rows[j - 1].t > gap ||
          !lim(rows[j].rpm, 450, 18000) ||
          !activeFaultOk(rows[j])
        )
          break;
        if (rows[j].t - rows[start].t >= LIMITES.frioS) return rows.slice(i, j + 1);
      }
    }
    notes.push(
      'No consta motor inicialmente parado, refrigerante a 30 °C o menos, tensión inicial desde 12,2 V y 10 s de marcha tras el arranque.',
    );
    return null;
  }
  function analizar(textoCSV, protocolo, condiciones = {}) {
    if (typeof protocolo !== 'string' || !Object.hasOwn(PROTOCOLOS, protocolo))
      throw Error('Protocolo de banco desconocido.');
    const avisos = [],
      condition = conditions(condiciones),
      rows = read(textoCSV, avisos),
      elapsed = duration(rows);
    const dt = rows
      .slice(1)
      .map((r, i) => r.t - rows[i].t)
      .sort((a, b) => a - b);
    const median =
      dt.length % 2 ? dt[(dt.length - 1) / 2] : (dt[dt.length / 2 - 1] + dt[dt.length / 2]) / 2;
    const gap = Math.min(5, Math.max(0.5, 3 * median));
    if (dt.at(-1) > gap)
      avisos.push(
        'Hay huecos de muestreo; las ventanas no saltan intervalos de más de ' + dec(gap) + ' s.',
      );
    const selected = windowFor(rows, protocolo, condition, gap, avisos);
    const calc = selected || rows;
    if (!selected)
      avisos.push('Protocolo no acreditado. Las métricas son descriptivas del registro completo.');
    if (calc.some((r) => r.averias === null))
      avisos.push(
        'No consta la ausencia de averías activas en todas las muestras; este registro no sustituye su comprobación.',
      );
    if (protocolo === 'aceleracion')
      avisos.push(
        'No se estima potencia ni par: este análisis no valida masa, relaciones ni diámetro de rueda.',
      );
    if (!condition.sha256)
      avisos.push('Sin huella SHA-256 declarada; no se atribuye el registro a un BIN.');
    if (!condition.combustible) avisos.push('Combustible no indicado.');
    if (calc.some((r) => r.tension !== null && r.tension < LIMITES.tensionV))
      avisos.push('Se observó tensión por debajo de 12,2 V.');
    const vals = (id) => calc.map((x) => x[id]).filter(Number.isFinite);
    const mean = (id) => dec(average(vals(id)));
    const max = (id) => {
      const v = vals(id);
      return v.length ? dec(Math.max(...v)) : null;
    };
    const min = (id) => {
      const v = vals(id);
      return v.length ? dec(Math.min(...v)) : null;
    };
    const segment = selected
      ? {
          valido: true,
          inicioS: dec(selected[0].t),
          finS: dec(selected.at(-1).t),
          duracionS: dec(duration(selected)),
          muestras: selected.length,
        }
      : { valido: false, inicioS: null, finS: null, duracionS: null, muestras: 0 };
    return {
      protocolo,
      frecuenciaHz: dec((rows.length - 1) / elapsed),
      muestras: rows.length,
      duracionS: dec(elapsed),
      serie: rows.map(({ t, rpm, velocidad, temperatura, tension }) => ({
        t: dec(t, 6),
        rpm,
        velocidad,
        temperatura,
        tension,
      })),
      metricas: {
        rpmMedia: mean('rpm'),
        rpmMax: max('rpm'),
        velocidadMedia: mean('velocidad'),
        temperaturaMedia: mean('temperatura'),
        temperaturaInicial: dec(calc[0].temperatura),
        tensionMin: min('tension'),
        tensionMedia: mean('tension'),
        duracionSegmentoS: segment.duracionS,
      },
      avisos,
      segmento: segment,
      condiciones: condition,
    };
  }
  function comparar(a, b) {
    const avisos = [],
      diferencias = {};
    let comparables = true;
    const block = (s) => {
      comparables = false;
      avisos.push(s);
    };
    if (
      !a ||
      !b ||
      !Object.hasOwn(PROTOCOLOS, a.protocolo) ||
      !Object.hasOwn(PROTOCOLOS, b.protocolo)
    )
      return { comparables: false, avisos: ['Faltan dos análisis válidos.'], diferencias };
    if (a.protocolo !== b.protocolo) block('Los protocolos son distintos.');
    if (a.segmento?.valido !== true || b.segmento?.valido !== true)
      block('Al menos un registro no contiene una ventana acreditable del protocolo.');
    const c = conditions(a.condiciones),
      d = conditions(b.condiciones);
    if (!c.combustible || !d.combustible || clean(c.combustible) !== clean(d.combustible))
      block('El combustible es distinto o no consta en los dos registros.');
    if ((c.entorno || d.entorno) && clean(c.entorno) !== clean(d.entorno))
      block('El entorno es distinto o no consta en los dos registros.');
    const am = a.metricas || {},
      bm = b.metricas || {};
    function compareField(id, threshold, label) {
      if (!Number.isFinite(am[id]) || !Number.isFinite(bm[id]))
        block(label + ' no consta en los dos registros.');
      else if (Math.abs(am[id] - bm[id]) > threshold)
        block(label + ' difiere más de ' + threshold + ' entre registros.');
    }
    compareField(
      'temperaturaInicial',
      LIMITES.temperaturaComparableC,
      'La temperatura inicial (°C)',
    );
    compareField('tensionMedia', LIMITES.tensionComparableV, 'La tensión media (V)');
    if (!c.sha256 || !d.sha256)
      avisos.push(
        'Falta una huella declarada para identificar la versión de uno o ambos registros.',
      );
    else if (c.sha256 !== d.sha256)
      avisos.push(
        'Las huellas declaradas son distintas; no se verificó el BIN de ningún registro.',
      );
    for (const id of [
      'rpmMedia',
      'rpmMax',
      'velocidadMedia',
      'temperaturaMedia',
      'temperaturaInicial',
      'tensionMin',
      'tensionMedia',
      'duracionSegmentoS',
    ])
      if (Number.isFinite(am[id]) && Number.isFinite(bm[id]))
        diferencias[id] = dec(bm[id] - am[id]);
    if (!comparables && Object.keys(diferencias).length)
      avisos.push(
        'Las diferencias B − A son aritméticas, no una comparación válida de rendimiento.',
      );
    return { comparables, avisos, diferencias };
  }
  function demo(p) {
    if (!Object.hasOwn(PROTOCOLOS, p)) throw Error('Protocolo de banco desconocido.');
    const out = [
      'Tiempo;Régimen del motor;Velocidad;Temperatura refrigerante;Tensión;Pedal;Marcha;Averías activas',
      's;rpm;km/h;°C;V;%;marcha;cantidad',
    ];
    const count = p === 'ralenti' ? 126 : p === 'frio' ? 14 : p === 'aceleracion' ? 11 : 36;
    for (let i = 0; i < count; i++) {
      const rpm =
        p === 'ralenti'
          ? 720 + (i % 5) * 3
          : p === 'frio'
            ? i === 0
              ? 0
              : 900 + (i % 4) * 20
            : p === 'aceleracion'
              ? 2000 + i * 450
              : 2200 + (i % 5) * 5;
      const speed =
        p === 'ralenti' || p === 'frio'
          ? 0
          : p === 'aceleracion'
            ? 43 + i * 7
            : p === 'crucero90'
              ? 90 + (i % 3) * 0.3
              : 120 + (i % 3) * 0.3;
      out.push(
        [
          i,
          rpm,
          dec(speed, 1),
          p === 'frio' ? 19 + i * 0.1 : 88,
          13.4,
          p === 'aceleracion' ? 98 : 0,
          p === 'aceleracion' ? 3 : p.startsWith('crucero') ? 5 : 0,
          0,
        ].join(';'),
      );
    }
    return out.join('\r\n') + '\r\n';
  }
  function lecturasTransmision(csv) {
    const avisos = [];
    const rows = read(csv, avisos);
    if (avisos.some((x) => x.includes('marcha')))
      throw Error('Revisa la unidad de marcha en el CSV.');
    return rows.map(({ t, rpm, velocidad, marcha }) => ({ t, rpm, velocidad, marcha }));
  }
  return Object.freeze({ lecturasTransmision, analizar, comparar, PROTOCOLOS, LIMITES, demo });
});
