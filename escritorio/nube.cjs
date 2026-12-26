'use strict';
/* Copia de seguridad fuera del PC. TITÁN no pide tu cuenta de Google: deja una copia de cada
   sesión en la carpeta de Google Drive para ordenador, y Drive la sube. Solo añade archivos:
   nunca borra ni pisa lo que ya hay en la nube. */
const fs = require('node:fs');
const path = require('node:path');
const { MapaError } = require('./ms4x.cjs');

const RAICES = Object.freeze([
  'Sesiones',
  'copias',
  'capturas',
  'informes',
  'pruebas de banco',
  'Aprendizaje',
  'Grabaciones',
]);

function buscarDrive(existe = fs.existsSync) {
  const casa = process.env.USERPROFILE || '';
  const candidatas = [
    ...'GHIJKLMNOPQRSTUVWXYZDEF'.split('').flatMap((l) => [l + ':\\Mi unidad', l + ':\\My Drive']),
    ...(casa
      ? [
          'Mi unidad',
          'My Drive',
          'Google Drive\\Mi unidad',
          'Google Drive\\My Drive',
          'Google Drive',
        ].map((x) => path.join(casa, x))
      : []),
  ];
  return (
    candidatas.find((c) => {
      try {
        return existe(c);
      } catch {
        return false;
      }
    }) || null
  );
}
function crearNube({ root, buscar = buscarDrive, clock = Date.now }) {
  const fichero = path.join(root, 'nube.json');
  const leer = () => {
    try {
      const a = JSON.parse(fs.readFileSync(fichero, 'utf8'));
      return {
        activa: a.activa !== false,
        carpeta: typeof a.carpeta === 'string' ? a.carpeta : null,
      };
    } catch {
      return { activa: true, carpeta: null };
    }
  };
  let ultima = null,
    enCurso = null;
  function destino() {
    const a = leer();
    const base = a.carpeta || buscar();
    return { ...a, base, ruta: base ? path.join(base, 'TITÁN') : null };
  }
  function estado() {
    const d = destino();
    const comun = { activa: d.activa, carpeta: d.ruta, ultima };
    if (!d.activa) return { ...comun, estado: 'apagada', texto: 'La copia en Drive está apagada.' };
    if (!d.base)
      return {
        ...comun,
        estado: 'sin-drive',
        texto:
          'Las sesiones se guardan en este PC. Para tener copia en la nube, instala Google Drive para ordenador y entra con tu cuenta.',
      };
    if (ultima?.error) return { ...comun, estado: 'error', texto: ultima.error };
    return {
      ...comun,
      estado: 'lista',
      texto: ultima
        ? 'Copiado a tu Drive: ' + ultima.total + ' archivos. Google los sube cuando hay internet.'
        : 'Cada sesión se copia a tu Drive.',
    };
  }
  function configurar({ activa, carpeta }) {
    const a = leer();
    if (activa !== undefined) {
      if (typeof activa !== 'boolean') throw new MapaError('Valor no válido.');
      a.activa = activa;
    }
    if (carpeta !== undefined) {
      if (
        carpeta !== null &&
        (typeof carpeta !== 'string' ||
          !path.isAbsolute(carpeta) ||
          !fs.statSync(carpeta, { throwIfNoEntry: false })?.isDirectory())
      )
        throw new MapaError('Esa carpeta no existe.');
      if (
        carpeta &&
        !path.relative(root, carpeta).startsWith('..') &&
        path.parse(root).root.toLowerCase() === path.parse(carpeta).root.toLowerCase()
      )
        throw new MapaError('Elige una carpeta que no esté dentro de TITÁN.');
      a.carpeta = carpeta;
    }
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(fichero, JSON.stringify(a, null, 2) + '\n');
    return estado();
  }
  async function copiar() {
    const d = destino();
    if (!d.activa || !d.ruta) return estado();
    let nuevos = 0,
      total = 0;
    const recorrer = async (rel) => {
      const origen = path.join(root, rel);
      let lista;
      try {
        lista = await fs.promises.readdir(origen, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of lista) {
        const r = path.join(rel, e.name);
        if (e.isDirectory()) await recorrer(r);
        else if (e.isFile() && !e.name.endsWith('.tmp')) {
          total++;
          const a = path.join(root, r),
            b = path.join(d.ruta, r);
          const sa = await fs.promises.stat(a),
            sb = await fs.promises.stat(b).catch(() => null);
          if (sb?.size === sa.size) continue;
          await fs.promises.mkdir(path.dirname(b), { recursive: true });
          // Si en la nube hay otro con el mismo nombre, se conserva y el nuevo entra al lado.
          const ext = path.extname(b);
          let destinoFinal = b;
          for (let i = 2; destinoFinal !== null; i++) {
            const st = await fs.promises.stat(destinoFinal).catch(() => null);
            if (!st) break;
            if (st.size === sa.size) destinoFinal = null;
            else destinoFinal = b.slice(0, b.length - ext.length) + ' (' + i + ')' + ext;
          }
          if (!destinoFinal) continue;
          await fs.promises.copyFile(a, destinoFinal, fs.constants.COPYFILE_EXCL);
          nuevos++;
        }
      }
    };
    try {
      for (const r of RAICES) await recorrer(r);
      ultima = { fecha: new Date(clock()).toISOString(), nuevos, total };
    } catch (e) {
      ultima = {
        fecha: new Date(clock()).toISOString(),
        nuevos,
        total,
        error:
          e.code === 'ENOSPC'
            ? 'No queda sitio en Drive. Las sesiones siguen en este PC.'
            : 'No pude copiar a Drive. Las sesiones siguen en este PC.',
      };
    }
    return estado();
  }
  /* Una copia a la vez; si llega otra petición, espera a la que está en marcha y repasa. */
  function sincronizar() {
    enCurso = (enCurso ?? Promise.resolve()).then(copiar, copiar);
    return enCurso;
  }
  return { estado, configurar, sincronizar };
}
module.exports = { crearNube, buscarDrive };
