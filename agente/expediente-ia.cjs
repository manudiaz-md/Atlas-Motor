'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { randomUUID } = require('node:crypto');
const { redactText } = require('../escritorio/almacen-rev6.cjs');
const archivo = 'expediente agente.jsonl',
  cap = 512000,
  lim = 150;
const tipos = ['valor-vivo', 'comprobacion', 'actuador'];
const humano = ['confirmado', 'descartado', 'inconcluso'];
function texto(x, max = 320) {
  if (typeof x !== 'string' || !x.trim() || x.length > max || /[\x00-\x1f\x7f]/.test(x))
    throw fallo(400, 'Texto no válido.');
  return redactText(x.trim());
}
function fallo(status, message) {
  return Object.assign(Error(message), { status });
}
function expediente({ root, clock = Date.now, motor }) {
  if (!path.isAbsolute(root)) throw Error('Ruta local no válida.');
  const file = path.join(root, archivo),
    notas = [],
    p = new Map();
  function regular() {
    try {
      const x = fs.lstatSync(file);
      if (!x.isFile() || x.isSymbolicLink() || x.size > cap)
        throw Error('Expediente no disponible.');
      return x.size;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return null;
    }
  }
  function aplicar(event, reread = false) {
    if (event.clase === 'nota') {
      notas.push(event.nota);
      return;
    }
    if (event.clase === 'prueba') {
      p.set(event.prueba.id, event.prueba);
      return;
    }
    if (event.clase === 'respuesta' || event.clase === 'interpretacion') {
      const x = p.get(event.id);
      if (!x) throw Error('Expediente inconsistente.');
      if (event.clase === 'respuesta')
        Object.assign(x, {
          estado: 'respondida',
          respuesta: event.respuesta,
          fechaRespuesta: event.fecha,
        });
      else
        Object.assign(x, {
          estado: 'registrada',
          interpretacion: event.evaluacion,
          fechaInterpretacion: event.fecha,
        });
      return;
    }
    if (reread) throw Error('Expediente inconsistente.');
  }
  if (regular() !== null) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n'))
      if (line) aplicar(JSON.parse(line), true);
  }
  const fecha = () => new Date(clock()).toISOString();
  function persistir(e) {
    const x = JSON.stringify(e) + '\n';
    if ((regular() ?? 0) + Buffer.byteLength(x) > cap)
      throw fallo(409, 'Límite local del expediente; archívalo antes de añadir más.');
    const fd = fs.openSync(file, 'a', 0o600);
    try {
      fs.writeFileSync(fd, x);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    aplicar(e);
  }
  function plan(x) {
    try {
      return x.planId ? motor.estado(x.planId) : null;
    } catch {
      return null;
    }
  }
  function paraPanel(x) {
    const q = plan(x);
    return {
      ...x,
      planTerminado: q?.estado === 'terminado',
      razon:
        x.aprobable && !q
          ? 'El plan simulado pertenece a otra sesión. Prepara una petición nueva.'
          : null,
    };
  }
  function resumida(x) {
    const { respuesta, pregunta, ...r } = paraPanel(x);
    return { ...r, hayRespuesta: typeof respuesta === 'string' };
  }
  function anotar({ modulo, nota }) {
    if (notas.length >= lim) throw fallo(409, 'Límite de notas.');
    const n = { fecha: fecha(), modulo, texto: texto(nota), autor: 'IA' };
    persistir({ clase: 'nota', nota: n });
    return { fecha: n.fecha, modulo, autor: 'IA', guardada: true };
  }
  function proponer({ modulo, tipo, pregunta }) {
    if (!tipos.includes(tipo) || p.size >= lim) throw fallo(400, 'Petición fuera de alcance.');
    const q = texto(pregunta),
      es = tipo === 'actuador';
    const pl = es ? motor.preparar([{ tipo: 'actuador', modulo }]) : null;
    const x = {
      id: randomUUID(),
      fecha: fecha(),
      modulo,
      tipo,
      pregunta: q,
      estado: es ? 'plan-pendiente' : 'pendiente',
      aprobable: es,
      planId: pl?.id ?? null,
      respuesta: null,
    };
    persistir({ clase: 'prueba', prueba: x });
    return resumida(x);
  }
  function encontrar(id) {
    const x = p.get(id);
    if (!x) throw fallo(404, 'Petición no encontrada.');
    return x;
  }
  function responder({ id, respuesta }) {
    const x = encontrar(id);
    if (
      !['pendiente', 'plan-pendiente'].includes(x.estado) ||
      (x.aprobable && plan(x)?.estado !== 'terminado')
    )
      throw fallo(
        409,
        'Falta completar el plan simulado aprobado o la petición ya fue respondida.',
      );
    persistir({ clase: 'respuesta', id, fecha: fecha(), respuesta: texto(respuesta) });
    return paraPanel(x);
  }
  function registrar({ id, evaluacion }) {
    const x = encontrar(id);
    if (x.estado !== 'respondida' || !humano.includes(evaluacion))
      throw fallo(409, 'Antes debe quedar una respuesta de la persona en TITÁN.');
    persistir({ clase: 'interpretacion', id, fecha: fecha(), evaluacion });
    return resumida(x);
  }
  return {
    anotar,
    proponer,
    responder,
    registrar,
    panel: () => ({ pruebas: [...p.values()].slice(-40).map(paraPanel), notas: notas.slice(-40) }),
    resumen: () => ({ notas: notas.length, pruebas: [...p.values()].slice(-25).map(resumida) }),
  };
}
module.exports = { expediente };
