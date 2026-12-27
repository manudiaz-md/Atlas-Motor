'use strict';
// Biblioteca de archivos de trabajo: originales protegidos, huellas y copias de TITÁN.
const fs = require('node:fs');
const path = require('node:path');
const { rutas, sha256, asegurar, leerJson, escribirJson, fallar } = require('./base.cjs');

const MAX = 16 * 1024 * 1024;
const EXTENSIONES = new Set(['.bin', '.trc', '.man', '.json', '.csv', '.txt', '.hex', '.ori', '.mod']);
const {alcance}=require('../../escritorio/alcance-copia.cjs');
const mapa=/^Sesiones\/[^/]+\/(mapa actual|propuesta [0-9]+)\.bin$/;
const CARPETAS_COPIA = ['Sesiones','copias', 'capturas', 'pruebas de banco'];
const idRe = /^[0-9a-f]{64}$/;

function crearBiblioteca({ env = process.env, clock = Date.now } = {}) {
  const { datos } = rutas(env);
  const base = asegurar(path.join(datos, 'biblioteca'));
  const entrada = asegurar(path.join(base, 'entrada'));
  const fIndice = path.join(base, 'indice.json');
  const indice = () => leerJson(fIndice, {});

  function carpetasPermitidas() {
    return [entrada, ...leerJson(path.join(base, 'carpetas.json'), [])];
  }
  function dentro(file, dir) {
    const rel = path.relative(dir, file);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  }

  /* Conserva bytes exactos con nombre por huella. Nunca sobrescribe. */
  function guardar(bytes, nombre, extra = {}) {
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX)
      fallar('Archivo vacío o mayor de 16 MiB.');
    const id = sha256(bytes);
    const limpio = path.basename(nombre).replace(/[^\p{L}\d ._()-]/gu, '_').slice(-100);
    const ext = path.extname(limpio).toLowerCase();
    const destino = path.join(base, 'archivos', id + ext);
    asegurar(path.dirname(destino));
    const todo = indice();
    if (!todo[id]) {
      try {
        fs.writeFileSync(destino, bytes, { flag: 'wx' });
        fs.chmodSync(destino, 0o444);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
      todo[id] = {
        id,
        nombre: limpio,
        ext,
        bytes: bytes.length,
        fecha: new Date(clock()).toISOString(),
        ...extra,
      };
      escribirJson(fIndice, todo);
    }
    return todo[id];
  }

  function importar(ruta) {
    if (typeof ruta !== 'string' || !ruta) fallar('Indica la ruta del archivo.');
    const completa = path.isAbsolute(ruta) ? path.resolve(ruta) : path.join(entrada, ruta);
    let real;
    try {
      real = fs.realpathSync(completa);
    } catch {
      fallar('No existe el archivo indicado.', 'no_encontrado', 404);
    }
    if (!carpetasPermitidas().some((d) => fs.existsSync(d) && dentro(real, fs.realpathSync(d))))
      fallar(
        'Fuera de las carpetas permitidas. Copia el archivo en ' +
          entrada +
          ' o autoriza su carpeta en el Centro de control IA.',
        'permiso',
        403,
      );
    if (!EXTENSIONES.has(path.extname(real).toLowerCase()))
      fallar('Tipo de archivo no admitido.');
    if (fs.statSync(real).size > MAX) fallar('Archivo mayor de 16 MiB.');
    return guardar(fs.readFileSync(real), path.basename(real), { procedencia: 'importado' });
  }

  function leer(id) {
    const ficha = idRe.test(id) ? indice()[id] : null;
    if (!ficha) fallar('Archivo desconocido en la biblioteca: ' + id, 'no_encontrado', 404);
    const file = path.join(base, 'archivos', ficha.id + ficha.ext);
    const bytes = fs.readFileSync(file);
    if (sha256(bytes) !== ficha.id) fallar('El original ya no coincide con su huella.', 'integridad');
    return { ficha, bytes, ruta: file };
  }

  function permitirCarpeta(dir) {
    const real = fs.realpathSync(path.resolve(dir));
    if (!fs.statSync(real).isDirectory() || path.parse(real).root === real)
      fallar('Elige una carpeta concreta, no una unidad entera.');
    const f = path.join(base, 'carpetas.json');
    escribirJson(f, [...new Set([...leerJson(f, []), real])]);
  }

  /* Copias creadas por el motor (identificación, averías, trazas NCS, originales). */
  function copias() {
    const out = [];
    const recorrer = (rel) => {
      let entradas;
      try {
        if(fs.lstatSync(path.join(datos,rel)).isSymbolicLink())return;
        entradas = fs.readdirSync(path.join(datos, rel), { withFileTypes: true });
      } catch (e) {
        if (e.code === 'ENOENT') return;
        throw e;
      }
      for (const e of entradas) {
        const sub = rel + '/' + e.name;
        if (e.isDirectory()) recorrer(sub);
        else if (e.isFile() && !e.name.endsWith('.tmp') && out.length < 5000) {
          if(sub.startsWith('Sesiones/')&&!mapa.test(sub))continue;
          try{out.push(verificarCopia(sub))}catch(e){out.push({archivo:sub,integra:false,restaurable:false,error:e.code||e.message})}
        }
      }
    };
    CARPETAS_COPIA.forEach(recorrer);
    return out;
  }
  function leerCopia(archivo) {
    if(typeof archivo==='string'&&archivo.startsWith('Sesiones/')&&!mapa.test(archivo))fallar('Ruta de mapa no válida.');
    return leerSeguro(archivo);
  }
  function leerSeguro(archivo){
    if (
      typeof archivo !== 'string' ||
      !CARPETAS_COPIA.some((c) => archivo.startsWith(c + '/')) ||
      archivo.split('/').some((p) => p === '..' || p === '.' || /[\\:]/.test(p))
    )
      fallar('Ruta de copia no válida.');
    const file = path.join(datos, archivo);
    if (!fs.existsSync(file)) fallar('No existe esa copia.', 'no_encontrado', 404);
    let p=datos;
    for(const nombre of archivo.split('/')){
      p=path.join(p,nombre);
      if(!nombre||fs.lstatSync(p).isSymbolicLink())fallar('Enlace no permitido.');
    }
    const st=fs.statSync(file);
    if(!st.isFile()||st.nlink!==1||st.size>MAX)fallar('Archivo no válido.');
    return fs.readFileSync(file);
  }
  /* Las copias del motor llevan la huella de sus datos: detecta alteraciones. */
  function verificarCopia(archivo) {
    const bytes=leerCopia(archivo);
    let meta=null;
    if(mapa.test(archivo)){
      try{meta=JSON.parse(leerSeguro(archivo.replace(/mapa actual\.bin$/,'sesion.json').replace(/\.bin$/,'.json')))}
      catch(e){return {...alcance(archivo,bytes),integra:false,error:e.code||e.message}}
    }
    return alcance(archivo,bytes,meta);
  }

  return {
    base,
    entrada,
    guardar,
    importar,
    leer,
    listar: () => Object.values(indice()),
    permitirCarpeta,
    carpetasPermitidas,
    copias,
    leerCopia,
    verificarCopia,
  };
}

module.exports = { crearBiblioteca };
