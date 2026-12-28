'use strict';
// Node >=22.13. Raíz privada elegida por el operador, nunca por el cliente.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'),
  path = require('node:path');
const version = 'atlas.relevo/1';
const exigir = (ok) => {
  if (!ok) throw Error('Relevo no permitido o estado incompatible.');
};
const idValido = (id) => typeof id === 'string' && /^[a-z][a-z0-9-]{2,63}$/.test(id);
function exacto(o, campos) {
  exigir(
    o &&
      Object.getPrototypeOf(o) === Object.prototype &&
      Object.keys(o).length === campos.length &&
      campos.every((k) => Object.hasOwn(o, k)),
  );
}
function texto(s, max = 240) {
  exigir(
    typeof s === 'string' &&
      s.trim().length &&
      s.length <= max &&
      /^[\p{L}\d ,.;:()¿?¡!%_+-]+$/u.test(s),
  );
  exigir(
    !/\.{2}|(?:^|[^a-z0-9])(?=[a-hj-npr-z0-9]*\d)[a-hj-npr-z0-9]{17,}(?![a-z0-9])|[a-f0-9]{24}|[0-9]{7}|(?:token|password|passwd|secret|credencial|bearer|api_key|vin\b|bastidor|odómetro|kilometraje|wert_?\d|powershell|cmd\.exe|COM\d)/i.test(
      s,
    ),
  );
  return s;
}
function abrirCola(dir, politicas) {
  exigir(
    path.isAbsolute(dir) &&
      fs.lstatSync(dir).isDirectory() &&
      fs.realpathSync(dir) === path.normalize(dir),
  );
  const archivo = path.join(dir, 'relevos.sqlite');
  for (const sufijo of ['', '-journal', '-wal', '-shm']) {
    const st = fs.lstatSync(archivo + sufijo, { throwIfNoEntry: false });
    exigir(!st || (st.isFile() && st.nlink === 1 && !st.isSymbolicLink()));
  }
  const db = new DatabaseSync(archivo);
  db.exec(
    'PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS tareas(id TEXT PRIMARY KEY,estado TEXT NOT NULL, titular TEXT, sujeto TEXT, ficha TEXT NOT NULL, entrega TEXT, revision TEXT) STRICT',
  );
  db.exec(`CREATE TABLE IF NOT EXISTS eventos(
    cursor INTEGER PRIMARY KEY, id TEXT NOT NULL, estado TEXT NOT NULL,
    autor TEXT, relevo TEXT, fecha TEXT DEFAULT CURRENT_TIMESTAMP) STRICT;
    CREATE INDEX IF NOT EXISTS por_tarea ON eventos(id,cursor)`);
  const cuotas = new Map();
  function transicion(id, autor, relevo, fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const resultado = fn();
      cambiar('INSERT INTO eventos(id,estado,autor,relevo) SELECT id,estado,?,? FROM tareas WHERE id=?',
        autor, relevo, id);
      db.exec('COMMIT');
      return resultado;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const fila = (id) => {
    exigir(idValido(id));
    const r = db.prepare('SELECT * FROM tareas WHERE id=?').get(id);
    exigir(r);
    return r;
  };
  const cambiar = (sql, ...args) => exigir(db.prepare(sql).run(...args).changes === 1);
  function crear(ficha) {
    exacto(ficha, ['version', 'id', 'tipo', 'criterio', 'entradas']);
    exigir(ficha.version === version && idValido(ficha.id) && politicas.has(ficha.tipo));
    texto(ficha.criterio);
    politicas.get(ficha.tipo).validarEntradas(ficha.entradas);
    cambiar(
      "INSERT INTO tareas(id,estado,ficha) VALUES(?,'libre',?)",
      ficha.id,
      JSON.stringify(ficha),
    );
  }
  function operar(op, a, actor) {
    if (['claim_task', 'release_task', 'submit_proposal'].includes(op))
      return transicion(a?.id, actor?.alias, op === 'release_task' ? a?.relevo : null,
        () => ejecutar(op, a, actor));
    return ejecutar(op, a, actor);
  }
  function ejecutar(op, a, actor) {
    exigir(
      actor &&
        idValido(actor.alias) &&
        typeof actor.sujeto === 'string' &&
        actor.sujeto.length > 0 &&
        ['autor', 'lector', 'revisor'].includes(actor.rol) &&
        Array.isArray(actor.tareas),
    );
    if (op === 'list_tasks' && a && Object.keys(a).length === 0) {
      exacto(a, []);
      return {
        version,
        tareas: db
          .prepare('SELECT id,estado,titular FROM tareas ORDER BY id')
          .all()
          .filter((r) => actor.tareas.includes(r.id)),
      };
    }
    if (op === 'task_updates') {
      exacto(a, ['id', 'desde']);
      exigir(idValido(a.id) && actor.tareas.includes(a.id));
      exigir(Number.isSafeInteger(a.desde) && a.desde >= 0);
      const ahora = Date.now();
      const cuota = cuotas.get(actor.sujeto);
      if (!cuota || ahora >= cuota.fin) cuotas.set(actor.sujeto, { fin: ahora + 60000, n: 1 });
      else exigir(++cuota.n <= 30);
      const eventos = db.prepare(
        'SELECT cursor,estado,autor,fecha FROM eventos WHERE id=? AND cursor>? ORDER BY cursor LIMIT 20',
      ).all(a.id, a.desde);
      return { version, id: a.id, eventos, cursor: eventos.at(-1)?.cursor ?? a.desde };
    }
    exacto(a, op === 'submit_proposal' ? ['id', 'entrega'] :
      op === 'release_task' ? ['id', 'relevo'] : ['id']);
    const { id } = a;
    exigir(actor.tareas.includes(id));
    const r = fila(id);
    exigir(JSON.parse(r.ficha).version === version);
    const resumen = () => {
      const { estado, titular } = fila(id);
      return { version, id, estado, titular };
    };
    if (op === 'list_tasks')
      return { ...JSON.parse(r.ficha), estado: r.estado, titular: r.titular };
    if (op === 'get_review')
      return { version, id, estado: r.estado, revision: JSON.parse(r.revision) };
    exigir(actor.rol === 'autor');
    if (op === 'get_task' || op === 'release_task') {
      exigir(r.estado === 'reclamada' && r.sujeto === actor.sujeto && r.titular === actor.alias);
      if (op === 'get_task') {
        const historial = db.prepare(
          'SELECT cursor,estado,autor,fecha,relevo FROM eventos WHERE id=? ORDER BY cursor DESC LIMIT 20',
        ).all(id).reverse();
        return { ...JSON.parse(r.ficha), estado: r.estado, titular: r.titular, historial };
      }
      texto(a.relevo);
      cambiar("UPDATE tareas SET estado='libre', titular=NULL, sujeto=NULL WHERE id=? AND estado='reclamada' AND sujeto=? AND titular=?",
        id, actor.sujeto, actor.alias);
    } else if (op === 'claim_task') {
      cambiar(
        "UPDATE tareas SET estado='reclamada',titular=?, sujeto=? WHERE id=? AND estado='libre' AND titular IS NULL",
        actor.alias,
        actor.sujeto,
        id,
      );
    } else {
      exigir(
        op === 'submit_proposal' &&
          r.sujeto === actor.sujeto &&
          r.titular === actor.alias &&
          r.estado === 'reclamada',
      );
      const f = JSON.parse(r.ficha),
        e = a.entrega;
      exacto(e, ['propuesta', 'pruebas', 'relevo']);
      texto(e.relevo);
      exigir(Array.isArray(e.pruebas) && e.pruebas.length > 0 && e.pruebas.length <= 20);
      for (const p of e.pruebas) {
        exacto(p, ['comando', 'prueba', 'resultado']);
        texto(p.comando, 96);
        texto(p.prueba);
        exigir(['PASS', 'FAIL', 'PENDIENTE'].includes(p.resultado));
      }
      politicas.get(f.tipo).validarPropuesta(e.propuesta, f.entradas);
      cambiar(
        "UPDATE tareas SET estado='entregada',entrega=? WHERE id=? AND estado='reclamada' AND titular=? AND sujeto=?",
        JSON.stringify(e),
        id,
        actor.alias,
        actor.sujeto,
      );
    }
    return resumen();
  }
  // Solo API local del operador. No existe ruta MCP para decidir o ejecutar.
  function revisar(id, actor, decision) {
    exigir(actor?.rol === 'revisor' && actor.tareas.includes(id) && idValido(actor.alias));
    const r = fila(id);
    exigir(
      actor.sujeto &&
        r.sujeto !== actor.sujeto &&
        r.titular !== actor.alias &&
        r.estado === 'entregada',
    );
    if (!decision) return { ficha: JSON.parse(r.ficha), entrega: JSON.parse(r.entrega) };
    exacto(decision, ['estado', 'motivo']);
    texto(decision.motivo);
    exigir(['aceptada', 'rechazada'].includes(decision.estado));
    cambiar(
      "UPDATE tareas SET estado=?,revision=? WHERE id=? AND estado='entregada'",
      decision.estado,
      JSON.stringify({ ...decision, revisor: actor.alias }),
      id,
    );
  }
  return {
    crear: (f) => transicion(f?.id, null, null, () => crear(f)),
    operar,
    revisar: (id, actor, decision) => decision
      ? transicion(id, actor?.alias, null, () => revisar(id, actor, decision))
      : revisar(id, actor),
    cerrar: () => db.close(),
  };
}
module.exports = { abrirCola, version, texto, exacto, exigir };
