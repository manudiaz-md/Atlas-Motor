'use strict';
/* Definiciones y opciones de MS4X (ms4x.net, GPL-3). TITÁN las trae de su sitio oficial, las
   guarda en el equipo y mira si hay versiones nuevas. No descarga ni guarda firmware. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

class MapaError extends Error {
  constructor(mensaje, status = 422) {
    super(mensaje);
    this.status = status;
  }
}
const hash = (algoritmo, b) => createHash(algoritmo).update(b).digest('hex');

/* Versiones que TITÁN ha comprobado contra los archivos de serie. Una más nueva se puede usar,
   pero se avisa de que todavía no está revisada. */
const REVISADAS = Object.freeze({
  // La misma que comprueba la página de mapas.
  'Siemens_MS43_MS430069_ENG_512K_v1.16.xdf': require('../paginas/mapa-bin.js').XDF_HASH,
  'Siemens_MS42_0110C6_ENG_512K_v1.3.xdf':
    'ab94fbfc9c21f2e8829e338df9f214e992c7bc9acbefdab3a5799eafdf5a41bb',
  'Siemens_MS43_MS430069_Community_Patchlist_v2.9.2.xdf':
    '0bdfc536e658364475300db1cfeddd22ef372649f69656ca2f77f47cd0881425',
  'Siemens_MS42_0110C6_Community_Patchlist_v1.7.1.xdf':
    '8de9c6e65996f8c492c24c711d7b0f3ba07c83a3c6df9edaf3da5e8d3a091e18',
});
const FAMILIAS = Object.freeze({
  MS43: {
    listado: 'https://api.github.com/repos/ms4x-net/ms43/contents/definitions',
    definicion: (v) => new RegExp('^Siemens_MS43_MS' + v + '_ENG_512K_v([\\d.]+)\\.xdf$'),
    parches: {
      430069: {
        pagina: 'https://www.ms4x.net/wiki/TunerPro_MS43_Community_Patchlist',
        nombre: /File:(Siemens_MS43_MS430069_Community_Patchlist_v([\d.]+)\.xdf)/g,
      },
    },
  },
  MS42: {
    listado: 'https://api.github.com/repos/ms4x-net/ms42/contents/definitions',
    definicion: (v) => new RegExp('^Siemens_MS42_' + v + '_ENG_512K_v([\\d.]+)\\.xdf$'),
    parches: {
      '0110C6': {
        pagina: 'https://www.ms4x.net/wiki/TunerPro_MS42_Community_Patchlist',
        nombre: /File:(Siemens_MS42_0110C6_Community_Patchlist_v([\d.]+)\.xdf)/g,
      },
    },
  },
});
/* Lo que hay en el repositorio de MS4X, explicado. Las fechas se piden a GitHub. */
const PUBLICO = 'https://github.com/ms4x-net/';
const REPOSITORIOS = Object.freeze({
  ms43: {
    titulo: 'MS43 · M54 (320, 325 y 330)',
    trae: 'Las definiciones de todas las versiones, los mapas de serie de cada motor y cómo se comporta el cambio SMG.',
    titan: 'De aquí salen los nombres y valores de tus mapas MS43.',
    uso: 'dentro',
  },
  ms42: {
    titulo: 'MS42 · M52TU (320, 323 y 328)',
    trae: 'Las definiciones de la versión 0110C6 y sus mapas de serie.',
    titan: 'De aquí salen los nombres y valores de tus mapas MS42.',
    uso: 'dentro',
  },
  'MS43X-Custom-Firmware': {
    titulo: 'MS43X · programa propio',
    trae: 'Un programa nuevo para la MS43: soplado de turbo, etanol, salida lanzada, cambio sin soltar gas y anti-lag.',
    titan:
      'TITÁN no lo prepara: quita el inmovilizador, obliga a calibrar el motor entero y MS4X lo da solo para circuito.',
    uso: 'fuera',
  },
  ms4x_flasher: {
    titulo: 'MS4X Flasher',
    trae: 'El programa que lee y graba la centralita y algunos cambios automáticos.',
    titan: 'Con él se graba el archivo que prepara TITÁN.',
    uso: 'aparte',
  },
  ms41: {
    titulo: 'MS41 · M52 (E36 y E39)',
    trae: 'Las definiciones de la MS41.',
    titan: 'Es de coches más antiguos. TITÁN no la abre.',
    uso: 'fuera',
  },
  alpina: {
    titulo: 'Archivo Alpina',
    trae: 'Programas originales de motores y cambios Alpina, guardados para que no se pierdan.',
    titan: 'Es un archivo histórico. TITÁN no lo usa.',
    uso: 'fuera',
  },
});
const GUIAS = Object.freeze(
  [
    ['MS43 explicada', 'Qué hace cada tabla de la 330', 'Siemens_MS43'],
    ['MS42 explicada', 'Qué hace cada tabla de la 323', 'Siemens_MS42'],
    ['Opciones de la MS43', 'La lista completa, una a una', 'TunerPro_MS43_Community_Patchlist'],
    ['Opciones de la MS42', 'La lista completa, una a una', 'TunerPro_MS42_Community_Patchlist'],
    ['Del 2.5 M52TU al M54', 'Por qué el 323 da menos que el 325', 'M52TUB25_Tuning'],
    ['Sin válvula de ralentí', 'Pieza y valores para quitarla', 'ICV_Delete_Values'],
  ].map(([titulo, resumen, pagina]) => ({
    titulo,
    resumen,
    enlace: 'https://www.ms4x.net/index.php?title=' + pagina,
  })),
);
const DOMINIOS = new Set(['api.github.com', 'raw.githubusercontent.com', 'www.ms4x.net']);
const LIMITE = 12 * 1024 * 1024;

const compararVersion = (a, b) => {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

/* ---------- Lector XDF ---------- */
const entidades = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texto = (s) =>
  s
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
      if (e[0] !== '#') return entidades[e] ?? m;
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    })
    .trim();
const atributos = (s) =>
  Object.fromEntries([...s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], texto(m[2])]));
const etiqueta = (s, n) => {
  const m = new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>').exec(s);
  return m ? texto(m[1]) : '';
};
const abierta = (s, n) => {
  const m = new RegExp('<' + n + '(\\s[^>]*?)/?>').exec(s);
  return m ? atributos(m[1]) : null;
};
const bloques = (s, n) => [
  ...s.matchAll(new RegExp('<' + n + '(\\s[^>]*)?>([\\s\\S]*?)</' + n + '>', 'g')),
];

/* Las ecuaciones de MS4X son rectas. Se calculan sin ejecutar nada de lo descargado. */
function recta(ecuacion) {
  const s = ecuacion.replace(/\s+/g, '');
  if (!/^[-+*/.()\dX]{1,80}$/.test(s)) throw Error('Ecuación no admitida: ' + ecuacion);
  const evaluar = (x) => {
    let i = 0;
    const suma = () => {
      let v = producto();
      while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + producto() : v - producto();
      return v;
    };
    const producto = () => {
      let v = factor();
      while (s[i] === '*' || s[i] === '/') v = s[i++] === '*' ? v * factor() : v / factor();
      return v;
    };
    const factor = () => {
      if (s[i] === '-') return (i++, -factor());
      if (s[i] === '+') return (i++, factor());
      if (s[i] === 'X') return (i++, x);
      if (s[i] === '(') {
        i++;
        const v = suma();
        if (s[i++] !== ')') throw Error('Paréntesis sin cerrar.');
        return v;
      }
      const m = /^\d*\.?\d+/.exec(s.slice(i)) || /^\d+\.?/.exec(s.slice(i));
      if (!m) throw Error('Ecuación no admitida: ' + ecuacion);
      i += m[0].length;
      return Number(m[0]);
    };
    const v = suma();
    if (i !== s.length) throw Error('Ecuación no admitida: ' + ecuacion);
    return v;
  };
  const b = evaluar(0),
    a = evaluar(1) - b;
  if (
    !Number.isFinite(a) ||
    !Number.isFinite(b) ||
    !a ||
    Math.abs(evaluar(1000) - (1000 * a + b)) > 1e-3 * Math.max(1, Math.abs(1000 * a))
  )
    throw Error('Ecuación no lineal: ' + ecuacion);
  return { a, b };
}
function dato(s) {
  const e = abierta(s, 'EMBEDDEDDATA');
  if (!e?.mmedaddress) return null;
  const m = abierta(s, 'MATH');
  const signo = Number(e.mmedtypeflags || 0);
  return {
    dir: Number(e.mmedaddress),
    bytes: Number(e.mmedelementsizebits) / 8,
    filas: Number(e.mmedrowcount) || 1,
    columnas: Number(e.mmedcolcount) || 1,
    signo: (signo & 1) === 1,
    ...recta(m?.equation || 'X'),
    unidad: etiqueta(s, 'units').replace(/^\[|\]$/g, ''),
  };
}
function leerXdf(bytes) {
  const s = Buffer.isBuffer(bytes) ? bytes.toString('latin1') : bytes;
  if (!s.includes('<XDFFORMAT')) throw new MapaError('El archivo de definiciones no es un XDF.');
  const cab = bloques(s, 'XDFHEADER')[0]?.[2] || '';
  const base = abierta(cab, 'BASEOFFSET') || {};
  const tablas = new Map(),
    porId = new Map();
  let omitidas = 0;
  const alta = (t) => {
    if (t.id) porId.set(t.id, t);
    if (!tablas.has(t.nombre)) tablas.set(t.nombre, t);
  };
  for (const [, atr, cuerpo] of bloques(s, 'XDFTABLE')) {
    try {
      const ejes = Object.fromEntries(
        bloques(cuerpo, 'XDFAXIS').map(([, a, c]) => [atributos(a || '').id, c]),
      );
      const z = dato(ejes.z || '');
      if (!z || ![1, 2].includes(z.bytes)) throw Error();
      const eje = (c) => {
        if (!c) return null;
        const link = abierta(c, 'embedinfo')?.linkobjid;
        const etiquetas = [...c.matchAll(/<LABEL\s([^>]*?)\/?>/g)].map(
          (m) => atributos(m[1]).value,
        );
        return {
          enlace: link || null,
          etiquetas,
          unidad: etiqueta(c, 'units').replace(/^\[|\]$/g, ''),
        };
      };
      alta({
        nombre: etiqueta(cuerpo, 'title'),
        descripcion: etiqueta(cuerpo, 'description').replace(/\r\n?/g, '\n'),
        id: atributos(atr || '').uniqueid,
        ...z,
        x: eje(ejes.x),
        y: eje(ejes.y),
      });
    } catch {
      omitidas++;
    }
  }
  for (const [, atr, cuerpo] of bloques(s, 'XDFCONSTANT')) {
    try {
      const z = dato(cuerpo);
      if (!z || ![1, 2].includes(z.bytes)) throw Error();
      alta({
        nombre: etiqueta(cuerpo, 'title'),
        descripcion: etiqueta(cuerpo, 'description').replace(/\r\n?/g, '\n'),
        id: atributos(atr || '').uniqueid,
        ...z,
        x: null,
        y: null,
        constante: true,
      });
    } catch {
      omitidas++;
    }
  }
  const parches = bloques(s, 'XDFPATCH').map(([, , c]) => ({
    nombre: etiqueta(c, 'title'),
    descripcion: etiqueta(c, 'description').replace(/\r\n?/g, '\n'),
    trozos: [...c.matchAll(/<XDFPATCHENTRY\s([^>]*?)\/?>/g)].map((m) => {
      const e = atributos(m[1]);
      const hex = (v) => Buffer.from((v || '').replace(/[^0-9a-f]/gi, ''), 'hex');
      return {
        nombre: e.name || '',
        dir: Number(e.address),
        largo: Number(e.datasize),
        antes: e.basedata ? hex(e.basedata) : null,
        despues: hex(e.patchdata),
      };
    }),
  }));
  return {
    titulo: etiqueta(cab, 'deftitle'),
    version: etiqueta(cab, 'fileversion'),
    base: (Number(base.offset) || 0) * (base.subtract === '1' ? -1 : 1),
    tablas,
    porId,
    parches,
    omitidas,
  };
}

/* Tablas numéricas de 16 por 12 dentro de un trozo de página. */
const leerTablasHtml = (html) =>
  [...html.matchAll(/<table[^>]*>((?:(?!<table)[\s\S])*?)<\/table>/g)]
    .map(([, t]) =>
      [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, f]) =>
        [...f.matchAll(/<td[^>]*>\s*(-?\d+(?:\.\d+)?)\s*<\/td>/g)].map((m) => Number(m[1])),
      ),
    )
    .filter((t) => t.length === 16 && t.every((f) => f.length === 12))
    .slice(0, 2);
const dentro = (t, a, z) =>
  Array.isArray(t) &&
  t.length === 16 &&
  t.every((f) => Array.isArray(f) && f.length === 12 && f.every((v) => v >= a && v <= z));
const vanosValido = (v) => dentro(v?.escape, -107, -78) && dentro(v?.admision, 84, 128);

/* ---------- Descarga, caché y novedades ---------- */
async function descargarOficial(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !DOMINIOS.has(u.hostname))
    throw new MapaError('Dirección de descarga no admitida.');
  let r;
  try {
    r = await fetch(u, {
      headers: { 'User-Agent': 'Mozilla/5.0 (definiciones XDF)' },
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new MapaError('No hay conexión con MS4X. Comprueba internet y vuelve a probar.', 503);
  }
  if (!r.ok || !DOMINIOS.has(new URL(r.url || url).hostname))
    throw new MapaError('MS4X no ha entregado el archivo (código ' + r.status + ').', 503);
  const b = Buffer.from(await r.arrayBuffer());
  if (!b.length || b.length > LIMITE) throw new MapaError('Archivo de MS4X no válido.', 503);
  return b;
}

function crearMs4x({ carpeta, descargar = descargarOficial, clock = Date.now }) {
  const indice = path.join(carpeta, 'indice.json');
  const leerIndice = () => {
    try {
      const i = JSON.parse(fs.readFileSync(indice, 'utf8'));
      return i?.formato === 'titan-ms4x/1' ? i : { formato: 'titan-ms4x/1', activos: {} };
    } catch {
      return { formato: 'titan-ms4x/1', activos: {} };
    }
  };
  const guardarIndice = (i) => {
    fs.mkdirSync(carpeta, { recursive: true });
    const tmp = indice + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(i, null, 2) + '\n');
    fs.renameSync(tmp, indice);
  };
  const clave = (tipo, familia, version) => [tipo, familia, version].join(' ');
  const memoria = new Map();

  async function publicadaDefinicion(familia, version) {
    const f = FAMILIAS[familia];
    const lista = JSON.parse((await descargar(f.listado)).toString('utf8'));
    if (!Array.isArray(lista)) throw new MapaError('Listado de MS4X no válido.', 503);
    const re = f.definicion(version);
    return (
      lista
        .flatMap((x) => {
          const m = re.exec(x?.name || '');
          return m ? [{ archivo: x.name, version: m[1], url: x.download_url, blob: x.sha }] : [];
        })
        .sort((a, b) => compararVersion(b.version, a.version))[0] || null
    );
  }
  async function publicadaParches(familia, version) {
    const p = FAMILIAS[familia].parches[version];
    if (!p) return null;
    const html = (await descargar(p.pagina)).toString('utf8');
    const hallados = [...html.matchAll(p.nombre)].map((m) => ({ archivo: m[1], version: m[2] }));
    return hallados.sort((a, b) => compararVersion(b.version, a.version))[0] || null;
  }
  async function traer(tipo, publicada) {
    let url = publicada.url;
    if (tipo === 'opciones') {
      const ficha = (
        await descargar('https://www.ms4x.net/wiki/File:' + publicada.archivo)
      ).toString('utf8');
      const m = new RegExp(
        '/images/[0-9a-f]/[0-9a-f]{2}/' + publicada.archivo.replaceAll('.', '\\.'),
      ).exec(ficha);
      if (!m) throw new MapaError('No encuentro el archivo de opciones en MS4X.', 503);
      url = 'https://www.ms4x.net' + m[0];
    }
    const b = await descargar(url);
    // GitHub publica la huella de cada archivo: si no cuadra, la descarga llegó mal.
    if (
      publicada.blob &&
      hash('sha1', Buffer.concat([Buffer.from('blob ' + b.length + '\0'), b])) !== publicada.blob
    )
      throw new MapaError('La descarga de MS4X llegó incompleta. Vuelve a probar.', 503);
    const sha256 = hash('sha256', b);
    if (REVISADAS[publicada.archivo] && REVISADAS[publicada.archivo] !== sha256)
      throw new MapaError(
        'El archivo de MS4X no es el que TITÁN conoce con ese nombre. No lo uso.',
      );
    return { b, sha256 };
  }
  function comprobar(tipo, xdf, anterior) {
    if (tipo === 'mapas') {
      if (xdf.tablas.size < 200) throw new MapaError('Las definiciones nuevas están incompletas.');
      if (anterior && anterior.base !== xdf.base)
        throw new MapaError('Las definiciones nuevas usan otro formato. Mantengo las actuales.');
    } else if (
      !xdf.parches.length ||
      xdf.base !== 0 ||
      xdf.parches.some((p) =>
        p.trozos.some(
          (t) =>
            !Number.isInteger(t.dir) ||
            t.despues.length !== t.largo ||
            (t.antes && t.antes.length !== t.largo),
        ),
      )
    )
      throw new MapaError('La lista de opciones nueva no es válida. Mantengo la actual.');
  }
  function instalado(tipo, familia, version) {
    const a = leerIndice().activos[clave(tipo, familia, version)];
    if (!a) return null;
    if (memoria.get(a.sha256)) return { ...a, xdf: memoria.get(a.sha256) };
    try {
      const b = fs.readFileSync(path.join(carpeta, path.basename(a.archivo)));
      if (hash('sha256', b) !== a.sha256) return null;
      const xdf = leerXdf(b);
      memoria.set(a.sha256, xdf);
      return { ...a, xdf };
    } catch {
      return null;
    }
  }
  function diferencias(antes, despues) {
    if (!antes) return null;
    const nombres = (x) => new Set([...x.tablas.keys(), ...x.parches.map((p) => p.nombre)]);
    const a = nombres(antes),
      d = nombres(despues);
    return {
      nuevas: [...d].filter((n) => !a.has(n)).slice(0, 60),
      retiradas: [...a].filter((n) => !d.has(n)).slice(0, 60),
    };
  }
  async function instalar(tipo, familia, version, publicada) {
    const anterior = instalado(tipo, familia, version)?.xdf;
    const { b, sha256 } = await traer(tipo, publicada);
    const xdf = leerXdf(b);
    comprobar(tipo, xdf, anterior);
    fs.mkdirSync(carpeta, { recursive: true });
    const destino = path.join(carpeta, publicada.archivo);
    const tmp = destino + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, b);
    fs.renameSync(tmp, destino);
    const i = leerIndice();
    i.activos[clave(tipo, familia, version)] = {
      archivo: publicada.archivo,
      version: publicada.version,
      sha256,
      revisada: REVISADAS[publicada.archivo] === sha256,
      fecha: new Date(clock()).toISOString(),
    };
    guardarIndice(i);
    memoria.set(sha256, xdf);
    return diferencias(anterior, xdf);
  }
  const buscar = (tipo, familia, version) =>
    tipo === 'mapas' ? publicadaDefinicion(familia, version) : publicadaParches(familia, version);

  /* La primera vez trae los archivos; después trabaja sin internet. */
  async function obtener(tipo, familia, version) {
    const ya = instalado(tipo, familia, version);
    if (ya) return ya;
    const publicada = await buscar(tipo, familia, version);
    if (!publicada) {
      if (tipo === 'opciones') return null;
      throw new MapaError(
        'MS4X no tiene definiciones para la versión ' + familia + ' ' + version + '.',
      );
    }
    await instalar(tipo, familia, version, publicada);
    return instalado(tipo, familia, version);
  }
  async function novedades(familias) {
    const salida = [];
    for (const { familia, version } of familias)
      for (const tipo of ['mapas', 'opciones']) {
        const publicada = await buscar(tipo, familia, version);
        if (!publicada) continue;
        const ya = instalado(tipo, familia, version);
        salida.push({
          tipo,
          familia,
          calibracion: version,
          instalada: ya?.version ?? null,
          publicada: publicada.version,
          hayNueva: !ya || compararVersion(publicada.version, ya.version) > 0,
          revisada: Object.hasOwn(REVISADAS, publicada.archivo),
          archivo: publicada.archivo,
        });
      }
    const i = leerIndice();
    i.consultado = new Date(clock()).toISOString();
    guardarIndice(i);
    return { consultado: i.consultado, versiones: salida };
  }
  async function actualizar(familias) {
    const { versiones, consultado } = await novedades(familias);
    const aplicadas = [];
    for (const v of versiones.filter((x) => x.hayNueva)) {
      const publicada = await buscar(v.tipo, v.familia, v.calibracion);
      aplicadas.push({
        ...v,
        cambios: await instalar(v.tipo, v.familia, v.calibracion, publicada),
      });
    }
    return { consultado, aplicadas, alDia: !aplicadas.length };
  }
  /* Qué tiene publicado MS4X y cuándo lo tocó. Se pregunta una vez al día; sin internet, lo último. */
  async function repositorio(renovar = false) {
    const ultimo = leerIndice().repositorio;
    const guardado = ultimo?.repos?.length ? ultimo : null;
    // Con el reloj atrasado la edad sale negativa: también hay que volver a preguntar.
    const edad = clock() - Date.parse(guardado?.consultado);
    let r = guardado,
      conexion = true;
    if (renovar || !(edad >= 0 && edad < 86400000)) {
      try {
        const lista = JSON.parse(
          (await descargar('https://api.github.com/users/ms4x-net/repos?per_page=100')).toString(
            'utf8',
          ),
        );
        const repos = lista
          .filter((x) => /^[\w.-]{1,80}$/.test(x?.name || '') && x.name !== 'ms4x-net')
          .map((x) => ({
            nombre: x.name,
            descripcion: String(x.description || '').slice(0, 200),
            actualizado: Number.isNaN(Date.parse(x.pushed_at)) ? null : x.pushed_at,
          }));
        // Una lista vacía no es una respuesta: se queda lo último que se sabía.
        if (!repos.length) throw Error();
        r = { consultado: new Date(clock()).toISOString(), repos };
        guardarIndice({ ...leerIndice(), repositorio: r });
      } catch {
        conexion = false;
      }
    }
    const vistos = r?.repos ?? Object.keys(REPOSITORIOS).map((nombre) => ({ nombre }));
    const orden = Object.keys(REPOSITORIOS);
    const puesto = (n) => (orden.includes(n) ? orden.indexOf(n) : orden.length);
    return {
      enlace: PUBLICO.slice(0, -1),
      licencia: 'GPL-3.0',
      consultado: r?.consultado ?? null,
      conexion,
      repositorios: vistos
        .map((x) => {
          const f = REPOSITORIOS[x.nombre];
          return {
            nombre: x.nombre,
            titulo: f?.titulo ?? x.nombre,
            trae: f?.trae ?? x.descripcion ?? '',
            titan: f?.titan ?? 'Es nuevo: TITÁN todavía no lo conoce.',
            uso: f?.uso ?? 'nuevo',
            actualizado: x.actualizado ?? null,
            enlace: PUBLICO + x.nombre,
          };
        })
        .sort((a, b) => puesto(a.nombre) - puesto(b.nombre)),
      guias: GUIAS,
      instalado: estado().activos,
    };
  }
  /* Tablas de VANOS que MS4X publica en su página para el M54B30, escape y admisión. */
  const ficheroVanos = path.join(carpeta, 'vanos-m54b30.json');
  function vanosGuardado() {
    try {
      const v = JSON.parse(fs.readFileSync(ficheroVanos, 'utf8'));
      return vanosValido(v) ? v : null;
    } catch {
      return null;
    }
  }
  async function vanos(renovar = false) {
    const ya = vanosGuardado();
    if (ya && !renovar) return ya;
    const html = (await descargar('https://www.ms4x.net/wiki/Siemens_MS43')).toString('utf8');
    const desde = html.lastIndexOf('id="VANOS_Tweak');
    const [escape, admision] = desde < 0 ? [] : leerTablasHtml(html.slice(desde, desde + 60000));
    const v = { fecha: new Date(clock()).toISOString(), escape, admision };
    if (!vanosValido(v)) {
      if (ya) return ya;
      throw new MapaError('MS4X ha cambiado su página y no encuentro el ajuste de VANOS.', 503);
    }
    fs.mkdirSync(carpeta, { recursive: true });
    fs.writeFileSync(ficheroVanos, JSON.stringify(v) + '\n');
    return v;
  }
  const estado = () => {
    const i = leerIndice();
    return { consultado: i.consultado ?? null, activos: i.activos };
  };
  return { obtener, novedades, actualizar, vanos, repositorio, estado };
}

module.exports = {
  crearMs4x,
  leerXdf,
  recta,
  compararVersion,
  descargarOficial,
  MapaError,
  REVISADAS,
  FAMILIAS,
};
