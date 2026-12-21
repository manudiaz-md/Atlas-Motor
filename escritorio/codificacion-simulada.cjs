'use strict';
const { createHash } = require('node:crypto');
const { condicionesEscritura } = require('./condiciones-escritura.cjs');
// Banco ficticio de comprobación. La codificación LAB no es un formato BMW.
const models = Object.freeze({
  'LAB-GM5': Object.freeze({ marca: 0x91, cierre: 0x08, paquete: 0x20, dependeCaja: false }),
  'LAB-LCM': Object.freeze({ marca: 0x52, cierre: 0x02, paquete: 0x40, dependeCaja: false }),
  'LAB-CUADRO-ORIG': Object.freeze({ marca: 0xc1, cierre: 0x04, paquete: 0x10, dependeCaja: true }),
  'LAB-DSC-ORIG': Object.freeze({ marca: 0xd9, cierre: 0x01, paquete: 0x08, dependeCaja: true }),
});
const originales = Object.freeze(['LAB-CUADRO-ORIG', 'LAB-DSC-ORIG']);
const destinos = Object.freeze(['LAB-GM5', 'LAB-LCM']);
const copyBytes = (b) => Buffer.from(b);
function normalizaOrden(o) {
  if (
    o?.entorno !== 'simulado' ||
    o.modelo !== 'E46-DEMO' ||
    !['FA', 'ZCS'].includes(o.formato) ||
    !['manual', 'automática'].includes(o.caja) ||
    !Array.isArray(o.opciones) ||
    new Set(o.opciones).size !== o.opciones.length ||
    o.opciones.some((v) => !['LAB-CONFORT', 'LAB-PAQUETE'].includes(v))
  )
    throw Error('Solo se admite una orden de demostración.');
  return {
    entorno: 'simulado',
    formato: o.formato,
    modelo: o.modelo,
    caja: o.caja,
    opciones: [...o.opciones],
  };
}
function calcula(o, id, extra = {}) {
  const orden = normalizaOrden(o);
  if (
    !Object.hasOwn(models, id) ||
    !extra ||
    Array.isArray(extra) ||
    Object.keys(extra).some((x) => x !== 'confort') ||
    (Object.hasOwn(extra, 'confort') &&
      (!destinos.includes(id) || typeof extra.confort !== 'boolean'))
  )
    throw Error('Módulo u opción no admitida en el ensayo.');
  const m = models[id],
    confort = Object.hasOwn(extra, 'confort')
      ? extra.confort
      : orden.opciones.includes('LAB-CONFORT'),
    paquete = orden.opciones.includes('LAB-PAQUETE');
  const flags = (confort ? m.cierre : 0) | (paquete ? m.paquete : 0);
  const caja = m.dependeCaja ? (orden.caja === 'automática' ? 0x0a : 0x0d) : 0;
  return {
    entorno: 'simulado',
    formato: 'TITAN-LAB-1',
    modulo: id,
    opciones: {
      confort,
      paquete,
      caja: m.dependeCaja ? orden.caja : 'no aplica en este modelo ficticio',
    },
    bytes: Buffer.from([0xfa, m.marca, flags, caja]),
  };
}
function isLabBody(id, b) {
  return Buffer.isBuffer(b) && b.length === 4 && b[0] === 0xfa && b[1] === models[id]?.marca;
}
function difBytes(actual, referencia) {
  if (!Buffer.isBuffer(actual) || !Buffer.isBuffer(referencia))
    throw Error('Comparación de bytes no válida.');
  const rows = [];
  for (let i = 0; i < Math.max(actual.length, referencia.length); i++)
    if (actual[i] !== referencia[i])
      rows.push({ indice: i, antes: actual[i] ?? null, despues: referencia[i] ?? null });
  return rows;
}
function verificaOriginales(o, muestras) {
  normalizaOrden(o);
  if (
    !Array.isArray(muestras) ||
    muestras.length !== originales.length ||
    originales.some((id) => muestras.filter((x) => x?.modulo === id).length !== 1)
  )
    return { valido: false, razon: 'Faltan módulos originales o hay duplicados.', detalle: [] };
  const detalle = originales.map((id) => {
    const m = muestras.find((x) => x.modulo === id);
    if (m.origen !== 'simulado' || m.completa !== true || !isLabBody(id, m.bytes))
      return { modulo: id, valido: false, razon: 'Captura ficticia incompleta o de otro módulo.' };
    const cambios = difBytes(m.bytes, calcula(o, id).bytes);
    return { modulo: id, valido: cambios.length === 0, cambios };
  });
  return { valido: detalle.every((x) => x.valido), detalle };
}
function candidatoManual(o) {
  const previa = normalizaOrden(o),
    manual = { ...previa, caja: 'manual' };
  return {
    entorno: 'simulado',
    antes: previa,
    despues: manual,
    modulos: originales
      .map((id) => ({
        modulo: id,
        cambios: difBytes(calcula(previa, id).bytes, calcula(manual, id).bytes),
      }))
      .filter((x) => x.cambios.length),
  };
}
function sesionSimulada({ orden, referencias, donantes }) {
  const o = normalizaOrden(orden),
    proof = verificaOriginales(o, referencias);
  if (
    !Array.isArray(donantes) ||
    donantes.length !== destinos.length ||
    destinos.some(
      (id) =>
        donantes.filter(
          (x) => x?.modulo === id && x.origen === 'simulado' && isLabBody(id, x.bytes),
        ).length !== 1,
    )
  )
    throw Error('Faltan módulos ficticios donantes.');
  const memory = new Map(donantes.map((x) => [x.modulo, copyBytes(x.bytes)])),
    backups = new WeakMap();
  function guardar(id) {
    if (!memory.has(id)) throw Error('Módulo ficticio no encontrado.');
    const token = Object.freeze(Object.create(null));
    backups.set(token, { id, bytes: copyBytes(memory.get(id)) });
    return token;
  }
  function check(id, opts, restore = false) {
    if (!proof.valido) throw Error('Falla la comparación de todos los originales ficticios.');
    if (opts?.origen !== 'simulado')
      throw Error('Solo se admite confirmación del ensayo simulado.');
    const backup = backups.get(opts.copia);
    if (!backup || backup.id !== id || (!restore && !memory.get(id).equals(backup.bytes)))
      throw Error('Falta una copia previa de este módulo, estado y sesión ficticia.');
    const faltan = condicionesEscritura(id === 'LAB-GM5' ? 'confort' : 'luces', {
      lecturaConfirmada: true, // En este banco no hay vehículo: el estado se crea en memoria.
      copiaIntegra: true,
      sha256: createHash('sha256').update(backup.bytes).digest('hex'),
      restauracionSimulada: true,
      contacto: true,
      motorParado: true,
      moduloUnico: true,
      tensionMedidaEnEstePaso: typeof opts.voltaje === 'number',
      tension: opts.voltaje,
      cargador: opts.cargador,
      aceptacionSesion: opts.confirmado,
    });
    if (faltan.length) throw Error('Ensayo: ' + faltan.join('; ') + '.');
    return backup;
  }
  function aplica(id, bytes) {
    if (!isLabBody(id, bytes) || !destinos.includes(id))
      throw Error('No es una codificación de demostración del módulo.');
    const dif = difBytes(memory.get(id), bytes);
    memory.set(id, copyBytes(bytes));
    return { entorno: 'simulado', modulo: id, cambios: dif, despues: copyBytes(memory.get(id)) };
  }
  return Object.freeze({
    guardar,
    leer: (id) => copyBytes(memory.get(id)),
    proponer: (id, opciones) => calcula(o, id, opciones),
    aplicar(id, opts) {
      check(id, opts);
      return aplica(id, calcula(o, id, opts.opciones).bytes);
    },
    restaurar(id, opts) {
      return aplica(id, check(id, opts, true).bytes);
    },
  });
}
module.exports = { calcula, difBytes, verificaOriginales, candidatoManual, sesionSimulada };
