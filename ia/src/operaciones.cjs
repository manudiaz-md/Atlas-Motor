'use strict';
// Tareas largas: estado, progreso, cancelación y eventos.
const { EventEmitter } = require('node:events');
const { randomUUID } = require('node:crypto');
const { fallar } = require('./base.cjs');

function crearOperaciones({ clock = Date.now, registro } = {}) {
  const ops = new Map();
  const eventos = new EventEmitter();
  eventos.setMaxListeners(50);
  const publica = ({ cancelar, ...o }) => o;
  function emitir(o) {
    eventos.emit('operacion', publica(o));
  }
  function crear(tipo, datos) {
    const o = {
      id: randomUUID(),
      tipo,
      datos,
      estado: 'en_curso',
      inicio: new Date(clock()).toISOString(),
      progreso: null,
      cancelar: false,
    };
    ops.set(o.id, o);
    if (ops.size > 200) ops.delete(ops.keys().next().value);
    const cerrar = (estado, extra) => {
      Object.assign(o, extra, { estado, fin: new Date(clock()).toISOString() });
      registro?.anotar({ tipo: 'tarea', id: o.id, clase: tipo, estado });
      emitir(o);
    };
    emitir(o);
    return {
      id: o.id,
      cancelada: () => o.cancelar,
      progreso(p) {
        o.progreso = p;
        emitir(o);
      },
      terminar: (resultado) => cerrar(o.cancelar ? 'cancelada' : 'terminada', { resultado }),
      fallar: (error) => cerrar('fallida', { error }),
    };
  }
  function estado(id) {
    const o = ops.get(id);
    return o ? publica(o) : null;
  }
  function cancelar(id) {
    const o = ops.get(id);
    if (!o) fallar('Operación desconocida.', 'no_encontrado', 404);
    if (o.estado !== 'en_curso') fallar('La operación ya ha terminado.', 'estado', 409);
    o.cancelar = true;
    emitir(o);
    return publica(o);
  }
  return { crear, estado, cancelar, listar: () => [...ops.values()].map(publica), eventos };
}

module.exports = { crearOperaciones };
