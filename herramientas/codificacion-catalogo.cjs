'use strict';

// Metadatos de preferencias ordinarias; no construye ni exporta trazas ni datos de codificación.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const instalado = 'C:\\NCSEXPER\\DATEN\\E46';
const catalogo = path.join(__dirname, '../paginas/codificacion-catalogo.js');
const referencia = path.join(__dirname, '../docs/fichas/codificacion-preferencias-e46.json');
const grupo = [
  [
    'gm5',
    'Confort GM5',
    'GM5.C06',
    [
      [
        'KOMFORTOEFFNUNG_FB',
        'Ventanillas y mando',
        'Abrir ventanillas con el mando',
        'Al mantener pulsado Abrir, se solicita bajar las ventanillas.',
        'nicht_aktiv',
      ],
      [
        'KOMFORTSCHLIESSUNG_FB',
        'Ventanillas y mando',
        'Cerrar ventanillas con el mando',
        'Al mantener pulsado Cerrar, se solicita subir las ventanillas. No sustituye vigilar su recorrido.',
        'nicht_aktiv',
      ],
    ],
  ],
  [
    'lsz',
    'Luces LSZ',
    'LSZ.C37',
    [
      [
        'TAGFAHRLICHT_ECE',
        'Luces diurnas',
        'Luz de día',
        'Solicita iluminación diurna en esta variante de ejemplo. El equipamiento y la normativa pueden variar.',
        'nicht_aktiv',
      ],
      [
        'HEIMLEUCHTEN_SL_V',
        'Al salir del coche',
        'Posición delantera al acompañarte',
        'Incluye las luces de posición delanteras en la iluminación de acompañamiento.',
        'nicht_aktiv',
      ],
      [
        'HEIMLEUCHTEN_SL_H',
        'Al salir del coche',
        'Posición trasera al acompañarte',
        'Incluye las luces de posición traseras en la iluminación de acompañamiento.',
        'nicht_aktiv',
      ],
      ['HEIMLEUCHTEN', 'Sin traducir', null, null, null],
    ],
  ],
  [
    'ike',
    'Cuadro IKE',
    'KMB_E46.C08',
    [
      [
        'SPRACHE',
        'Pantalla del cuadro',
        'Idioma del cuadro',
        'Cambia el idioma de los avisos escritos del cuadro, si esa pantalla los admite.',
        'spanisch',
      ],
      [
        'TEMPERATUR_EINHEIT',
        'Unidades',
        'Unidad de temperatura',
        'El cuadro muestra la temperatura en grados Celsius o Fahrenheit.',
        'grad_c',
      ],
      ['AUSSENTEMP_WARN_AKUSTIK', 'Sin traducir', null, null, null],
    ],
  ],
  [
    'ihka',
    'Climatización IHKA',
    'IHK_E46.C17',
    [
      [
        'TEMPERATUR_EINHEIT',
        'Unidades',
        'Unidad de temperatura',
        'La climatización usa grados Celsius o Fahrenheit en su indicación.',
        'grad_c',
      ],
      [
        'UMLUFT_MEMORY',
        'Preferencias de climatización',
        'Recordar la recirculación',
        'Recuerda el último ajuste de recirculación al volver a encender el sistema.',
        'nicht_aktiv',
      ],
      ['GEBLAESEBALKEN_AUT_MOD_1', 'Sin traducir', null, null, null],
    ],
  ],
];
const palabras = new Map([
  ['aktiv', 'Activado'],
  ['nicht_aktiv', 'Desactivado'],
  ['grad_c', 'Grados Celsius (°C)'],
  ['grad_f', 'Grados Fahrenheit (°F)'],
  ['spanisch', 'Español'],
  ['deutsch', 'Alemán'],
  ['englisch', 'Inglés'],
  ['italienisch', 'Italiano'],
  ['franzoesisch', 'Francés'],
  ['hollaendisch', 'Neerlandés'],
]);
const inglesSeguro = /^(?:[A-Za-z0-9_]{1,48})$/;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function bytesLocales(dir, nombre) {
  const full = path.join(dir, nombre);
  const a = fs.lstatSync(full);
  if (!a.isFile() || a.isSymbolicLink() || a.size < 8 || a.size > 2 * 1024 * 1024)
    throw Error('Origen local no admitido: ' + nombre);
  const b = fs.readFileSync(full);
  const z = fs.lstatSync(full);
  if (a.ino !== z.ino || a.size !== z.size || a.mtimeMs !== z.mtimeMs || b.length !== z.size)
    throw Error('El origen local cambió durante la comprobación.');
  return b;
}
function texto(b) {
  const fin = b.indexOf(0);
  return fin < 0 ? '' : b.toString('latin1', 0, fin);
}
function marcos(bytes) {
  const data = [],
    bloques = new Map();
  let def = null,
    datos = false,
    i = 0,
    contador = 0;
  while (i < bytes.length) {
    const n = bytes[i],
      final = i + n + 4;
    if (final > bytes.length) throw Error('Marco incompleto.');
    const tipo = bytes.readUInt16LE(i + 1),
      carga = bytes.subarray(i + 3, final - 1);
    let crc = 0;
    for (let j = i; j < final - 1; j++) crc ^= bytes[j];
    if (crc !== bytes[final - 1]) throw Error('Control de marco incorrecto.');
    i = final;
    if (contador++ < 2) {
      if (tipo !== contador * 0x100) throw Error('Cabecera DATEN no admitida.');
      continue;
    }
    if (!datos && tipo === 0x300 && carga.length >= 3) {
      if (def && def.length !== 3) throw Error('Definición incompleta.');
      const id = carga.readUInt16LE();
      if (bloques.has(id)) throw Error('Definición duplicada.');
      def = [texto(carga.subarray(2))];
      bloques.set(id, def);
    } else if (!datos && def && [0x400, 0x500].includes(tipo)) {
      if (def.length !== (tipo === 0x400 ? 1 : 2)) throw Error('Orden de definición incorrecto.');
      def.push(texto(carga));
    } else if (!datos && tipo === 0xff00 && carga.length === 0 && def?.length === 3) datos = true;
    else if (datos && bloques.has(tipo)) data.push([tipo, carga]);
    else throw Error('Secuencia DATEN no admitida.');
  }
  if (!datos) throw Error('No hay parte de datos.');
  return { data, bloques };
}
function leerBloque(bloques, nombre, formato, columnas) {
  const encontrados = [...bloques].filter(([, [valor]]) => valor === nombre);
  if (encontrados.length !== 1 || encontrados[0][1].slice(1).join() !== [formato, columnas].join())
    throw Error('No se reconoce la tabla ' + nombre + '.');
  return encontrados[0][0];
}
function diccionario(buf, filtro) {
  const { data, bloques } = marcos(buf);
  const tabla = leerBloque(bloques, 'SWT_EINTRAG', 'WS', 'KEYID,KEYWORD');
  const indices = new Map();
  for (const [tipo, fila] of data) {
    if (tipo !== tabla || fila.length < 3) continue;
    const token = texto(fila.subarray(2));
    if (inglesSeguro.test(token) && filtro(token)) indices.set(fila.readUInt16LE(), token);
  }
  return indices;
}
function preferencias(buf, permitidas, claves, valores) {
  const { data, bloques } = marcos(buf);
  const f = leerBloque(
    bloques,
    'PARZUWEISUNG_FSW',
    '{L}LWW{B}(B){B}{B}',
    'BLOCKNR,WORTADR,BYTEADR,FSW,INDEX,MASKE,EINHEIT,INDIVID',
  );
  const p = leerBloque(bloques, 'PARZUWEISUNG_PSW1', 'W(B)', 'PSW,DATUM');
  const salida = new Map();
  let conjunto = null;
  for (const [tipo, fila] of data) {
    if (tipo === f) {
      // Saltar campos que no son metadatos de presentación. No se guardan ni interpretan.
      const comienzo = fila[0] === 1 ? 11 : fila[0] === 0 ? 7 : -1;
      if (comienzo < 0 || fila.length < comienzo + 2) throw Error('Fila de función incompleta.');
      const nombre = claves.get(fila.readUInt16LE(comienzo));
      conjunto = null;
      if (!permitidas.has(nombre)) continue;
      const coleccion = salida.get(nombre) || [];
      conjunto = new Set();
      coleccion.push(conjunto);
      salida.set(nombre, coleccion);
    } else if (tipo === p && conjunto) {
      if (fila.length < 4) throw Error('Fila de opción incompleta.');
      const opcion = valores.get(fila.readUInt16LE());
      if (opcion) conjunto.add(opcion);
    } else if (tipo !== p) conjunto = null;
  }
  return new Map(
    [...salida].map(([nombre, conjuntos]) => [
      nombre,
      [...conjuntos[0]].filter((x) => conjuntos.every((s) => s.has(x))),
    ]),
  );
}
function leerCatalogo(dir = instalado) {
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.isSymbolicLink()) throw Error('Inventario no verificado.');
  const inventario = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((x) => x.isFile())
    .map((x) => [x.name, fs.lstatSync(path.join(dir, x.name)).size])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const recuentoInventario = inventario.length;
  const huellaInventario = sha(JSON.stringify(inventario));
  const fuentes = {};
  const leer = (n) => {
    const bytes = bytesLocales(dir, n);
    fuentes[n] = sha(bytes);
    return bytes;
  };
  const palabrasPermitidas = new Set(grupo.flatMap(([, , , f]) => f.map(([nombre]) => nombre)));
  const claves = diccionario(leer('SWTFSW06.DAT'), (x) => palabrasPermitidas.has(x));
  const valores = diccionario(
    leer('SWTPSW06.DAT'),
    (x) => palabras.has(x) || /^(?:wert_\d{2}|us|japan|kanada|golf)$/.test(x),
  );
  const modulos = {};
  for (const [id, nombre, archivo, funciones] of grupo) {
    const indice = preferencias(leer(archivo), new Set(funciones.map(([x]) => x)), claves, valores);
    const resultado = [];
    for (const [clave, tema, titulo, descripcion, propuesta] of funciones) {
      const comprobadas = indice.get(clave) || [];
      if (!comprobadas.length) continue;
      const opciones = comprobadas
        .filter((x) => palabras.has(x))
        .map((x) => ({ id: x, nombre: palabras.get(x) }));
      const editable = Boolean(
        titulo && opciones.length > 1 && opciones.some((x) => x.id === propuesta),
      );
      resultado.push({
        clave,
        tema,
        titulo,
        descripcion,
        editable,
        fabricaDemo: editable ? propuesta : null,
        opciones: editable
          ? opciones.sort((a, b) =>
              a.id === propuesta
                ? -1
                : b.id === propuesta
                  ? 1
                  : a.nombre.localeCompare(b.nombre, 'es'),
            )
          : [],
        sinTraducir: editable ? comprobadas.filter((x) => !palabras.has(x)) : comprobadas,
      });
    }
    if (resultado.some((x) => x.editable)) modulos[id] = { nombre, archivo, funciones: resultado };
  }
  const candidatas = [
    { id: 'pdc', nombre: 'Ayuda al aparcamiento (PDC)', archivos: ['PDC.C01', 'PDC.C02', 'PDC.C03'], motivo: 'C01 y C02 ofrecen perfiles de plataforma, no niveles de volumen. En C03, el volumen trasero tiene claves sin escala documentada y el delantero usa perfiles de plataforma. No se ofrece cambiar los avisos acústicos.' },
    { id: 'rls', nombre: 'Sensor de lluvia y luz (RLS)', archivos: ['RLS.C02'], motivo: 'La función del limpiaparabrisas consultada tiene valores sin significado verificado. No se ofrece cambiar una función de visibilidad.' },
    { id: 'radio', nombre: 'Radio', archivos: [], motivo: 'No se localizó una ficha Cxx reconocible de radio en este inventario E46.' },
    { id: 'motor', nombre: 'Motor', archivos: [], motivo: 'No se localizó una ficha Cxx de DME MS43/MS42 en este inventario E46.' },
  ].map(({ archivos, ...datos }) => ({
    ...datos,
    referencias: archivos.filter((n) => inventario.some(([nombre]) => nombre === n)).map((n) => {
      leer(n);
      return { archivo: n, sha256: fuentes[n] };
    }),
  }));
  const carga = {
    formato: 'titan-preferencias-e46/1',
    recuentoInventario,
    huellaInventario,
    fuentes,
    modulos,
    candidatas,
  };
  return { ...carga, huella: sha(JSON.stringify(carga)) };
}
function generar(data) {
  return (
    "'use strict';\n// Generado con herramientas/codificacion-catalogo.cjs; solo metadatos.\n" +
    '(function (raiz) {\n  const catalogo = ' +
    JSON.stringify(data, null, 2).replaceAll('\n', '\n  ') +
    ";\n  if (typeof module === 'object') module.exports = catalogo;\n  else raiz.TitanCatalogoCodificacion = catalogo;\n})(globalThis);\n"
  );
}
if (require.main === module) {
  if (process.platform !== 'win32' || process.argv.length !== 2)
    throw Error('Usa solo el Windows que tiene las fichas locales de E46.');
  const resultado = leerCatalogo();
  fs.writeFileSync(referencia, JSON.stringify(resultado, null, 2) + '\n');
  fs.writeFileSync(catalogo, generar(JSON.parse(fs.readFileSync(referencia, 'utf8'))));
  console.log(
    resultado.recuentoInventario +
      ' archivos inventariados; huella del catálogo ' +
      resultado.huella,
  );
}
module.exports = { leerCatalogo, generar, marcos, preferencias, diccionario };
