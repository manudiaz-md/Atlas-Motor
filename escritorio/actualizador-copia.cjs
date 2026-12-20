'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const USUARIO = new Set([
  'capturas',
  'copias',
  'informes',
  'pruebas de banco',
  'expediente agente.jsonl',
  'registro-local.jsonl',
  'registro-lanzador.txt',
]);
const safeId = (x) => typeof x === 'string' && /^[a-f0-9]{32}$/.test(x);
const safeVer = (x) => typeof x === 'string' && /^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(x);
const same = (a, b) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const id = () => randomBytes(16).toString('hex');
async function directory(dir, create = false) {
  if (create) await fs.mkdir(dir, { recursive: true });
  if (!(await fs.lstat(dir)).isDirectory() || !same(await fs.realpath(dir), dir))
    throw Error('Carpeta no verificable.');
}
function nombre(s) {
  if (
    !s ||
    s.length > 150 ||
    /[<>:"/\\|?*\u0000-\u001f]|[ .]$/.test(s) ||
    /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(s)
  )
    throw Error('Nombre no permitido.');
  return s;
}
async function scan(dir, grupo) {
  const salida = [],
    vistos = new Set();
  let total = 0;
  async function walk(rel) {
    for (const n of (await fs.readdir(path.join(dir, rel))).sort()) {
      nombre(n);
      const include = USUARIO.has(n.toLowerCase());
      if (!rel && (grupo === 'app' ? include : !include)) continue;
      const relativo = path.join(rel, n),
        file = path.join(dir, relativo);
      const key = relativo.toLowerCase();
      if (vistos.has(key) || vistos.size >= 8000) throw Error('Inventario local no verificable.');
      vistos.add(key);
      const st = await fs.lstat(file);
      if (st.isSymbolicLink() || !same(await fs.realpath(file), file))
        throw Error('No se copian enlaces ni puntos de reanálisis.');
      if (st.isDirectory()) {
        salida.push([relativo, 'dir']);
        await walk(relativo);
        continue;
      }
      if (
        !st.isFile() ||
        st.nlink !== 1 ||
        st.size > 384 * 1024 ** 2 ||
        (total += st.size) > 2 * 1024 ** 3
      )
        throw Error('Archivo local no permitido.');
      const fh = await fs.open(file, 'r');
      let h;
      try {
        const a = await fh.stat();
        if (a.ino !== st.ino || a.dev !== st.dev || a.size !== st.size)
          throw Error('Archivo cambió.');
        const calc = createHash('sha256');
        let cantidad = 0;
        for await (const b of fh.createReadStream({ autoClose: false })) {
          cantidad += b.length;
          if (cantidad > st.size) throw Error('Archivo cambió.');
          calc.update(b);
        }
        if (cantidad !== st.size || (await fh.stat()).mtimeMs !== st.mtimeMs)
          throw Error('Archivo cambió.');
        h = calc.digest('hex');
      } finally {
        await fh.close();
      }
      salida.push([relativo, 'file', st.size, h]);
    }
  }
  await directory(dir);
  await walk('');
  return salida;
}
const igualdad = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function copiar(origen, destino, arbol) {
  for (const [rel, tipo] of arbol) {
    const from = path.join(origen, rel),
      to = path.join(destino, rel);
    if (tipo === 'dir') await fs.mkdir(to);
    else await fs.copyFile(from, to, require('node:fs').constants.COPYFILE_EXCL);
  }
}
function crearCopias({ root, data }) {
  const app = path.resolve(root),
    datos = path.resolve(data);
  if (app === datos || datos.startsWith(app + path.sep) || app.startsWith(datos + path.sep))
    throw Error('Carpetas solapadas.');
  const transit = path.join(datos, 'Transacciones');
  const backups = path.join(datos, 'Respaldos');
  async function backup({ version }) {
    if (!safeVer(version)) throw Error('Versión no permitida.');
    await directory(backups, true);
    const backupId = id(),
      ficha = path.join(backups, backupId),
      destino = path.join(ficha, 'app');
    await fs.mkdir(ficha);
    await fs.mkdir(destino);
    const arbol = await scan(app, 'app');
    if (!arbol.some(([n, t]) => n === 'TITAN.exe' && t === 'file'))
      throw Error('La instalación no contiene TITÁN.');
    await copiar(app, destino, arbol);
    if (!igualdad(arbol, await scan(destino, 'app')) || !igualdad(arbol, await scan(app, 'app')))
      throw Error('No pudo verificarse la copia anterior.');
    await fs.writeFile(path.join(ficha, 'indice.json'), JSON.stringify({ version, arbol }), {
      flag: 'wx',
    });
    return backupId;
  }
  const journal = path.join(datos, 'Intercambio pendiente.json');
  async function recuperarIntercambio() {
    await directory(transit, true);
    let st;
    try {
      st = await fs.lstat(journal);
    } catch (e) {
      if (e.code === 'ENOENT') return false;
      throw e;
    }
    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.nlink !== 1 ||
      st.size > 200 ||
      !same(await fs.realpath(journal), journal)
    )
      throw Error('Diario no verificable.');
    const { proceso } = JSON.parse(await fs.readFile(journal, 'utf8'));
    if (!safeId(proceso)) throw Error('Diario no verificable.');
    const raiz = path.join(transit, proceso);
    await directory(raiz);
    const apartado = path.join(raiz, 'Conservar');
    try {
      await directory(app);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      await directory(apartado);
      await fs.rename(apartado, app);
    }
    await fs.unlink(journal);
    return true;
  }
  async function restore({ backupId, version }) {
    if (!safeId(backupId) || !safeVer(version)) throw Error('Restauración no permitida.');
    const ficha = path.join(backups, backupId),
      origen = path.join(ficha, 'app'),
      indice = path.join(ficha, 'indice.json');
    await recuperarIntercambio();
    await directory(ficha);
    await directory(origen);
    const st = await fs.lstat(indice);
    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.nlink !== 1 ||
      st.size > 4 * 1024 ** 2 ||
      !same(await fs.realpath(indice), indice)
    )
      throw Error('Índice no verificable.');
    const ref = JSON.parse(await fs.readFile(indice, 'utf8'));
    const arbol = await scan(origen, 'app');
    if (ref?.version !== version || !igualdad(arbol, ref.arbol))
      throw Error('La copia anterior no coincide.');
    const identificador = id(),
      proceso = path.join(transit, identificador);
    await fs.mkdir(proceso);
    const nuevo = path.join(proceso, 'Restaurar'),
      anterior = path.join(proceso, 'Conservar');
    await fs.mkdir(nuevo);
    const user = await scan(app, 'usuario');
    await copiar(origen, nuevo, arbol);
    await copiar(app, nuevo, user);
    if (
      !igualdad(arbol, await scan(nuevo, 'app')) ||
      !igualdad(user, await scan(nuevo, 'usuario')) ||
      !igualdad(user, await scan(app, 'usuario'))
    )
      throw Error('No se pueden conservar con certeza los datos del usuario.');
    // El directorio desplazado íntegro queda conservado; solo se hace el intercambio mismo volumen.
    const marker = await fs.open(journal, 'wx');
    try {
      await marker.writeFile(JSON.stringify({ proceso: identificador }));
      await marker.sync();
    } finally {
      await marker.close();
    }
    try {
      await fs.rename(app, anterior);
      await fs.rename(nuevo, app);
    } catch (e) {
      await recuperarIntercambio();
      throw e;
    }
    await fs.unlink(journal);
    return { version, conservado: anterior };
  }
  return Object.freeze({ backup, restore, recuperarIntercambio });
}
module.exports = { crearCopias };
