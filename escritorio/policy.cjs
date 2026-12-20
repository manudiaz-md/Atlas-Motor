'use strict';
const { obd, sgbd } = require('./config.cjs');
const unit = sgbd.fijos.motor;
function allowed(u, j) {
  return arguments.length === 2 && u === unit && (j === 'IDENT' || j === 'FS_LESEN');
}
const { fields } = require('./bridge.cjs');
const natural = (n) => Number.isSafeInteger(n) && n >= 0;
const safe = (s) =>
  typeof s === 'string' &&
  !!s.trim() &&
  s.length <= 180 &&
  !/[\x00-\x1f\x7f]|VIN|CHASIS|CHASSIS|FAHRGESTELL|FIN\b/i.test(s) &&
  !/[A-HJ-NPR-Z0-9]{17}/i.test(s.replace(/[\s.-]/g, ''));
function filter(job, row) {
  if (!allowed(unit, job) || !row || typeof row !== 'object' || Array.isArray(row)) return {};
  return Object.fromEntries(
    fields[job]
      .filter((k) => k !== 'JOB_STATUS' && Object.hasOwn(row, k))
      .filter((k) => natural(row[k]) || safe(row[k]))
      .map((k) => [k, row[k]]),
  );
}
// Modelo lógico de pruebas. No representa conjuntos físicos.
function validFields(job, data) {
  if (
    !allowed(unit, job) ||
    data?.exit !== 0 ||
    data.complete !== true ||
    data.job !== job ||
    data.unit !== unit ||
    data.error !== 0
  )
    return false;
  if (job === 'IDENT') {
    const r = filter(job, data.identity);
    return (
      /^\d{7,11}$/.test(r.ID_BMW_NR) &&
      typeof r.ID_BMW_NR === 'string' &&
      natural(r.ID_HW_NR) &&
      ['ID_SW_NR', 'ID_COD_INDEX', 'ID_DIAG_INDEX'].every((k) => safe(r[k]))
    );
  }
  if (
    !natural(data.F_ANZ_NR) ||
    !Array.isArray(data.faults) ||
    data.F_ANZ_NR !== data.faults.length
  )
    return false;
  for (const raw of data.faults) {
    const f = filter(job, raw);
    if (
      !natural(f.F_ORT_NR) ||
      !safe(f.F_ORT_TEXT) ||
      !natural(f.F_HFK) ||
      ![0, 1].includes(f.F_VORHANDEN)
    )
      return false;
    for (const k of fields[job].filter((k) => k.startsWith('F_ART')))
      if (Object.hasOwn(raw, k) && !safe(f[k])) return false;
  }
  return true;
}
const ms43 = require('./ms43.cjs');
const pendiente = 'Lectura no validada: falta el paso 2 en Tool32 (JOB_STATUS y conjuntos).';
const decimal = (v, re) => typeof v === 'string' && re.test(v) && v.match(re)[0] === v;
function object(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}
function workRules(schema, job) {
  const r = object(schema) && Object.hasOwn(schema, job) ? schema[job] : null;
  if (!object(r) || !(['ultimo', 'todos'].includes(r.estado) || natural(r.estado))) return null;
  if (job === 'IDENT') return natural(r.ident) ? r : null;
  return (natural(r.contador) || r.contador === 'en-cada-fallo') &&
    object(r.fallos) &&
    natural(r.fallos.desde) &&
    r.fallos.consecutivos === true
    ? r
    : null;
}
function checkResponse(job, data, p = ms43) {
  const refuse = (reason) => ({ valid: false, reason });
  if (p?.JOB_STATUS_OK == null || p?.ESQUEMA_CONJUNTOS == null) return refuse('pendiente-paso-2');
  if (typeof p.JOB_STATUS_OK !== 'string' || !p.JOB_STATUS_OK.trim()) return refuse('contrato');
  if (
    !allowed(unit, job) ||
    data?.exit !== 0 ||
    data.error !== 0 ||
    data.complete !== true ||
    data.job !== job ||
    data.unit !== unit ||
    !Array.isArray(data.rows) ||
    !Array.isArray(data.statuses) ||
    !data.statuses.length
  )
    return refuse('respuesta');
  const simulated = p !== ms43 && p.ESQUEMA_CONJUNTOS === 'simulado';
  const schema = p.ESQUEMA_CONJUNTOS;
  if (simulated ? data.origin !== 'sintetico' : data.origin === 'sintetico')
    return refuse('origen');
  const rules = simulated ? null : workRules(schema, job);
  if (!simulated && !rules) return refuse('conjuntos');
  if (
    data.statuses.some((x) => !natural(x?.set) || x.valor !== p.JOB_STATUS_OK) ||
    new Set(data.statuses.map((x) => x.set)).size !== data.statuses.length
  )
    return refuse('estado');
  if (
    data.rows.some((r) => !natural(r?.set) || !object(r.campos)) ||
    new Set(data.rows.map((r) => r.set)).size !== data.rows.length
  )
    return refuse('filas');
  if (!simulated) {
    const visibleLast = [...data.rows, ...data.statuses].reduce((n, r) => Math.max(n, r.set), 0);
    const lastSet = Object.hasOwn(data, 'lastSet') ? data.lastSet : visibleLast;
    if (!natural(lastSet) || lastSet < visibleLast) return refuse('conjuntos');
    const expected = rules.estado === 'ultimo' ? lastSet : rules.estado;
    if (expected !== 'todos' && data.statuses.some((s) => s.set !== expected))
      return refuse('estado');
  }
  for (const { set, campos } of data.rows) {
    if (
      Object.hasOwn(campos, 'JOB_STATUS') &&
      !data.statuses.some((s) => s.set === set && s.valor === campos.JOB_STATUS)
    )
      return refuse('estado');
    if (
      Object.hasOwn(campos, 'VARIANTE') &&
      (typeof campos.VARIANTE !== 'string' || !/^MS43/.test(campos.VARIANTE))
    )
      return refuse('variante');
  }
  if (job === 'IDENT') {
    const rows = data.rows.filter((r) => Object.hasOwn(r.campos, 'ID_BMW_NR'));
    if (
      !rows.length ||
      rows.some((r) => !decimal(r.campos.ID_BMW_NR, /^\d{7,11}$/)) ||
      new Set(rows.map((r) => r.campos.ID_BMW_NR)).size !== 1 ||
      (!simulated && rows.some((r) => r.set !== rules.ident))
    )
      return refuse('ident');
  } else {
    const counters = data.rows.filter((r) => Object.hasOwn(r.campos, 'F_ANZ_NR'));
    if (!counters.length || counters.some((r) => !decimal(r.campos.F_ANZ_NR, /^\d{1,3}$/)))
      return refuse('contador');
    const n = Number(counters[0].campos.F_ANZ_NR);
    if (counters.some((r) => Number(r.campos.F_ANZ_NR) !== n)) return refuse('contador');
    const faults = data.rows
      .filter((r) => Object.hasOwn(r.campos, 'F_ORT_NR'))
      .sort((a, b) => a.set - b.set);
    if (faults.length !== n || faults.some((r) => !decimal(r.campos.F_ORT_NR, /^\d{1,5}$/)))
      return refuse('fallos');
    if (!simulated) {
      if (faults.some((r, i) => r.set !== rules.fallos.desde + i)) return refuse('fallos');
      if (rules.contador === 'en-cada-fallo') {
        if (
          counters.length !== faults.length ||
          counters.some((r) => !Object.hasOwn(r.campos, 'F_ORT_NR'))
        )
          return refuse('contador');
      } else if (counters.some((r) => r.set !== rules.contador)) return refuse('contador');
    }
  }
  return { valid: true, reason: null };
}
function verify(job, data, p = ms43) {
  return checkResponse(job, data, p).valid;
}
const demoProfile = Object.freeze({ JOB_STATUS_OK: 'SIMULADO', ESQUEMA_CONJUNTOS: 'simulado' });
function fromDemo(job, data) {
  const strings = (obj) =>
    Object.fromEntries(Object.entries(filter(job, obj)).map(([k, v]) => [k, String(v)]));
  const status = { set: 0, valor: 'SIMULADO' };
  const rows =
    job === 'IDENT'
      ? [{ set: 0, campos: { JOB_STATUS: status.valor, ...strings(data.identity) } }]
      : [
          { set: 0, campos: { JOB_STATUS: status.valor, F_ANZ_NR: String(data.F_ANZ_NR) } },
          ...data.faults.map((f, i) => ({ set: i + 1, campos: strings(f) })),
        ];
  return { ...data, rows, statuses: [status] };
}

function simulate(job, data) {
  if (
    data?.origin !== 'sintetico' ||
    data.JOB_STATUS !== 'SIMULADO' ||
    !validFields(job, data) ||
    !verify(job, fromDemo(job, data), demoProfile)
  )
    return null;
  const result = { origin: 'sintetico', verified: false, job };
  if (job === 'IDENT') return { ...result, identity: filter(job, data.identity) };
  return { ...result, F_ANZ_NR: data.F_ANZ_NR, faults: data.faults.map((f) => filter(job, f)) };
}
function makeSession(run, audit, clock, synthetic, p = ms43) {
  let until = 0,
    busy = false;
  return async (u, j, ...extra) => {
    if (extra.length || busy || !allowed(u, j) || (j === 'FS_LESEN' && until <= clock()))
      throw Error('Acción bloqueada. Identifica primero la DME.');
    busy = true;
    until = 0;
    try {
      const meta = {
        date: new Date(clock()).toISOString(),
        port: synthetic ? null : obd.puerto,
        synthetic,
        sgbd: u,
        job: j,
      };
      audit({ ...meta, exit: null, event: 'inicio' });
      if (!synthetic && (p?.JOB_STATUS_OK == null || p?.ESQUEMA_CONJUNTOS == null)) {
        audit({ ...meta, exit: null, error: null, verified: false });
        throw Error(pendiente);
      }
      let result;
      try {
        result = (await run(u, j)) ?? { exit: -1 };
      } catch {
        result = { exit: -1 };
      }
      const demo = synthetic ? simulate(j, result) : null;
      const ok = synthetic ? !!demo : verify(j, result, p);
      const error = Number.isInteger(result.error) ? result.error : null;
      audit({
        ...meta,
        exit: Number.isInteger(result.exit) ? result.exit : -1,
        error,
        verified: !synthetic && ok,
      });
      if (!ok)
        throw Error(
          'Lectura sin verificar. ' +
            (error
              ? 'EDIABAS ' + error
              : {
                  1: 'Revisa la respuesta y la configuración EDIABAS.',
                  2: 'Falta FTDI en ' + obd.puerto + '.',
                  3: 'Cierra las herramientas BMW.',
                  4: 'Configuración no verificada.',
                  5: 'Tiempo agotado.',
                }[result.exit] || 'Respuesta incompleta o estado del trabajo sin confirmar.'),
        );
      if (synthetic) {
        if (j === 'IDENT') until = clock() + 90000;
        return demo;
      }
      throw Error('Lectura física bloqueada');
    } finally {
      busy = false;
    }
  };
}
const session = (run, audit, clock = Date.now, p = ms43) =>
  makeSession(run, audit, clock, false, p);
const demoSession = (run, audit, clock = Date.now) => makeSession(run, audit, clock, true);
module.exports = { allowed, verify, checkResponse, session, unit, filter, simulate, demoSession };
