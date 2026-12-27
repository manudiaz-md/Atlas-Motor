'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, timingSafeEqual } = require('node:crypto');
const { crearSeguridad } = require('./seguridad.cjs');
const { crearOauth } = require('./oauth.cjs');
const { fallar } = require('./base.cjs');
const { abrirCola, exigir, exacto } = require('./relevo.cjs');
const { crearPoliticas } = require('./relevo-gm5.cjs');
const { servidorRelevo } = require('./relevo-mcp.cjs');

function abrirAcceso(dir, propietario, origenRelevos) {
  const id = 'titan-gm5-c05-154';
  exigir(path.isAbsolute(dir) && fs.realpathSync(dir) === path.normalize(dir));
  const leer = (nombre) => {
    const archivo = path.join(dir, nombre);
    const st = fs.lstatSync(archivo);
    exigir(st.isFile() && st.nlink === 1 && st.size < 100000);
    return fs.readFileSync(archivo, 'utf8');
  };
  const ficha = JSON.parse(leer(id + '.json')).tarea;
  exigir(ficha.id === id);
  const politicas = crearPoliticas(ficha.entradas.map(x => x.clave));
  politicas.get(ficha.tipo).validarEntradas(ficha.entradas);
  const cola = abrirCola(dir, politicas);
  const actor = { alias: 'codex', sujeto: 'local-revisor', rol: 'revisor', tareas: [id] };
  try {
    if (!cola.operar('list_tasks', {}, actor).tareas.length) cola.crear(ficha);
    const { estado, titular, ...actual } = cola.operar('list_tasks', { id }, actor);
    exigir(JSON.stringify(actual) === JSON.stringify(ficha));
  } catch (e) {
    cola.cerrar();
    throw e;
  }
  const autores = crearSeguridad(dir);
  const activos = () => autores.listarClientes().filter(c => !c.revocado);
  const oauth = crearOauth(dir, { origenRelevos, seguridad: {
    comprobarPin: pin => propietario.comprobarPin(pin),
    crearCliente: () => {
      if (activos().length) fallar('Revoca antes al autor anterior.', 'ocupado', 409);
      return autores.crearCliente('Autor relevos GM5', { lecturaReal: false, preparar: false });
    },
    listarClientes: autores.listarClientes,
    revocar: autores.revocar,
  } });
  return {
    oauth,
    clientes: autores.listarClientes,
    pendientes: () => oauth.pendientes().map(p => ({ ...p, relevos: true })),
    resolver(body) {
      if (body.scope !== 'relevos' || body.lecturaReal || body.preparar)
        fallar('Solo relevos.', 'permiso', 403);
      return oauth.resolver(body);
    },
    revocar(idCliente) {
      if (!autores.listarClientes().some(c => c.id === idCliente)) return false;
      autores.revocar(idCliente);
      return true;
    },
    servidor(sujeto) {
      return servidorRelevo(cola, () => activos().find(c => c.id === sujeto),
        new Map([[sujeto, { alias: 'muse', rol: 'autor', tareas: [id] }]]));
    },
    revisar(cabecera, body) {
      const secreto = /^Bearer ([a-f0-9]{64})$/.exec(cabecera ?? '')?.[1];
      let valido = false;
      try {
        const esperado = leer('revisor.sha256').trim();
        valido = secreto && /^[a-f0-9]{64}$/.test(esperado) &&
          timingSafeEqual(Buffer.from(esperado, 'hex'), createHash('sha256').update(secreto).digest());
      } catch {}
      if (!valido) fallar('Revisor no autorizado.', 'permiso', 403);
      exacto(body, Object.hasOwn(body, 'decision') ? ['decision'] : []);
      return cola.revisar(id, actor, body.decision) ?? { ok: true };
    },
    cerrar: cola.cerrar,
  };
}
module.exports = { abrirAcceso };
