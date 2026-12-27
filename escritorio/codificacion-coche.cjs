'use strict';
/* Lee las opciones de un módulo, las explica y las graba cuando el usuario da permiso.
   Usa los ficheros de codificación de BMW (C_*.PRG) y sus fichas DATEN. De cada bloque solo
   cambian los bits de la opción elegida; el resto se devuelve tal como se leyó. */
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { abrirDaten } = require('./daten-ncs.cjs');
const { motivoSinDatos } = require('./lsz-lectura.cjs');
const textos = require('./codificacion-textos.cjs');

const DATOS = 'C:\\NCSEXPER\\DATEN\\E46';
class CodificacionError extends Error {
  constructor(mensaje, status = 422) {
    super(mensaje);
    this.status = status;
  }
}
const rechazar = (m, status) => {
  throw new CodificacionError(m, status);
};
// Kilómetros, contadores, averías, bastidor y sellos: no se tocan ni al reparar un cuadro.
const INTOCABLE =
  /WEGSTRECKE|ZAEHLER|_COUNTER|LETZTER_SERVICE|^FEHLER_\d|SCHLUESSEL_NR|^(?:GM|SA|VN)_SCHLUESSEL|FAHRGESTELL|CHECKSUM|PRUEFSTEMPEL|CODIERUNG_ERFOLGT/;
// Calibración y protecciones contra atrapamiento o choque: se ven, no se cambian.
const CALIBRACION = /K_ZAHL|KALIBRIER|EINKLEMM|CRASH|KISI|DELTA_LIMIT|_KOMPL$/;
// Las que hay que tocar para que un cuadro marque bien en otro coche, siempre con límites.
const ADAPTABLES = new Set([
  'K_ZAHL_TACHO',
  'K_ZAHL_WEG',
  'KALIBRIERFAKTOR_VERBRAUCH',
  'KUEHLMITTELTEMP_WERT',
]);
const protegida = (clave) =>
  INTOCABLE.test(clave) || (CALIBRACION.test(clave) && !ADAPTABLES.has(clave));
// Lo del servicio no vuelve atrás con una copia: puede haberse hecho un servicio entre medias.
const DE_SERVICIO = /SERVICE|^SIA_|^SI_|SIA_RESET|ZEITINSPEKTION/;
const entre = (a, b) => (i) => i >= a && i <= b;
/* Qué fichero de BMW lee cada índice de codificación. «ident» es el que pregunta el índice. */
const MODULOS = Object.freeze({
  confort: {
    nombre: 'Cierre, ventanillas y confort',
    ident: 'C_GM5',
    fichas: [
      { familia: 'GM5', sgbd: 'C_GM5', vale: entre('01', '02') },
      { familia: 'GM5', sgbd: 'ZKE5', vale: entre('04', '04') },
      { familia: 'GM5', sgbd: 'ZKE5_S12', vale: entre('05', '06') },
    ],
  },
  luces: {
    nombre: 'Luces',
    ident: 'C_LSZA',
    fichas: [
      {
        familia: 'LSZ',
        sgbd: 'C_LSZ',
        vale: entre('26', '29'),
        soloConsulta:
          'Este módulo de luces lleva una suma de control propia. TITÁN lee sus opciones, pero todavía no las graba.',
      },
      { familia: 'LSZ', sgbd: 'C_LSZA', vale: entre('31', '37') },
    ],
  },
  clima: {
    nombre: 'Climatización',
    ident: 'C_IHK',
    fichas: [
      { familia: 'IHK_E46', sgbd: 'C_IHK', variante: /^IHKA/, vale: entre('01', '17') },
      { familia: 'IHKR_E46', sgbd: 'C_IHK', variante: /^IHKR/, vale: entre('01', '14') },
    ],
  },
  cuadro: {
    nombre: 'Cuadro de instrumentos',
    ident: 'C_KMB46',
    fichas: [
      ['KMB_E46', 'C_KMB46', '02', '06'],
      ['KMB_E46', 'KOMBI46R', '07', '08'],
      ['KMBE46M3', 'C_KMB46', '20', '22'],
      ['KMBE46M3', 'KOMBI46R', '23', '24'],
    ].map(([familia, sgbd, a, b]) => ({
      familia,
      sgbd,
      vale: entre(a, b),
    })),
  },
  aparcamiento: {
    nombre: 'Ayuda al aparcamiento',
    ident: 'C_PDC',
    fichas: [{ familia: 'PDC', sgbd: 'C_PDC', vale: entre('01', '03') }],
  },
});
const CABECERA = 21;
const TROZO_PALABRAS = 32;
const MAX_TRABAJOS = 96;

/* Cómo guarda sus datos el cuadro, según los ficheros de BMW (C_KMB46, KOMBI46R y A_KMB46):
   memoria de palabras de 16 bits, primero el byte alto y con dirección de palabra. La suma de
   control es el XOR de un tramo fijo que depende del índice, y se guarda en un byte aparte. */
const cuadroNuevo = (indice) => {
  const n = Number(indice);
  return (n >= 7 && n <= 19) || n >= 23;
};
const SUMA_CUADRO = Object.freeze({
  viejo: { desde: 0x20, hasta: 0xff, byte: 0x3f, largo: 0x200, indice: 0xc8 },
  nuevo: { desde: 0x38, hasta: 0xb6, byte: 0x16e, largo: 0x400, indice: 0x317 },
});
const planoCuadro = (indice) => SUMA_CUADRO[cuadroNuevo(indice) ? 'nuevo' : 'viejo'];
function sumaCuadro(memoria, indice) {
  const p = planoCuadro(indice);
  let calculada = 0;
  for (let i = p.desde * 2; i < p.hasta * 2 + 2; i++) calculada ^= memoria[i];
  const guardada = memoria[p.byte];
  return { correcta: guardada === calculada, guardada, calculada };
}
/* Lo que pide C_CHECKSUM: primera y última palabra del tramo, y en qué byte guarda la suma. */
function buferSuma(indice) {
  const p = planoCuadro(indice),
    b = bufer({ palabras: true, direccion: p.byte >> 1, datos: Buffer.alloc(2) });
  b[0] = 2;
  b[5] = p.desde;
  b[7] = p.hasta;
  b[9 + (p.byte % 2)] = 0xff;
  return b;
}
/* Impulsos que hacen falta para que la aguja marque lo mismo que el GPS. */
function impulsosDesdeGps({ actual, marca, gps }) {
  if (![actual, marca, gps].every((x) => Number.isFinite(x) && x > 0))
    rechazar('Escribe lo que marca la aguja y lo que dice el GPS.');
  return Math.round((actual * marca) / gps);
}

/* Bloque binario que piden los trabajos C_*: cabecera de 21 bytes, datos y 03 final. */
function bufer({ palabras, bloques, bloque, direccion, datos }) {
  const b = Buffer.alloc(CABECERA + datos.length + 1);
  b[0] = 1;
  b[1] = palabras ? 2 : 1;
  b[2] = palabras ? 1 : 0;
  b[3] = bloques ? 1 : 0;
  b.writeUInt16LE(datos.length, 13);
  b.writeUInt16LE(palabras ? datos.length / 2 : datos.length, 15);
  b.writeUInt16LE(bloques ? bloque << 8 : direccion, 17);
  datos.copy(b, CABECERA);
  b[b.length - 1] = 3;
  return b;
}
function extraer(respuesta, pedido) {
  const n = pedido.length - CABECERA - 1;
  if (
    respuesta.length !== pedido.length ||
    respuesta[respuesta.length - 1] !== 3 ||
    !respuesta.subarray(13, CABECERA).equals(pedido.subarray(13, CABECERA))
  )
    rechazar('El módulo ha contestado con un bloque que no corresponde. No se ha usado.', 502);
  return Buffer.from(respuesta.subarray(CABECERA, CABECERA + n));
}
const lugarDe = (z) => z.bloque + ':' + z.direccion;
/* Un trabajo por zona. En memoria corrida, solo la zona 0 usa el trabajo de cabecera (C_C). */
function trabajoZona(ficha, zona, datos, grabar) {
  const bloques = ficha.tipo === 'BLOCK',
    cabecera = bloques || (zona.direccion === 0 && ficha.estructura === 'BYTE');
  return {
    job: (cabecera ? 'C_C_' : 'C_S_') + (grabar ? 'AUFTRAG' : 'LESEN'),
    datos: bufer({ bloques, bloque: zona.bloque, direccion: zona.direccion, datos }),
  };
}
function zonasUtiles(ficha) {
  const vistas = new Set();
  return ficha.bloques.filter((z) => {
    const usada = ficha.funciones.some((f) => f.codificable && dentro(f, z));
    if (!z.codificable || !usada || vistas.has(lugarDe(z))) return false;
    vistas.add(lugarDe(z));
    return true;
  });
}
const dentro = (f, z) =>
  f.bloque === z.bloque &&
  f.direccion >= z.direccion &&
  f.direccion + f.longitud <= z.direccion + z.longitud;

/* Valor que tiene ahora cada función, según los bloques leídos. */
function valorDe(f, zonas) {
  const z = zonas.find((x) => dentro(f, x));
  if (!z) return null;
  const i = f.direccion - z.direccion,
    bits = Buffer.from(z.datos.subarray(i, i + f.longitud));
  for (let k = 0; k < bits.length; k++) bits[k] &= f.mascara[k];
  return { bits, opcion: f.opciones.find((o) => o.datos.equals(bits)) ?? null };
}
/* Opciones del cuadro que admiten un número propio, y hasta dónde. */
function ajusteDe(ficha, f) {
  if (ficha.estructura !== 'WORDMSB' || !f.opciones.length) return null;
  const deBmw = f.opciones.map((o) => numeroDe(f, o.datos));
  if (f.clave === 'K_ZAHL_TACHO')
    return {
      tipo: 'numero',
      unidad: 'imp/km',
      min: Math.ceil(Math.min(...deBmw) * 0.85),
      max: Math.min(Math.floor(Math.max(...deBmw) * 1.15), 24999),
    };
  if (f.clave === 'KALIBRIERFAKTOR_VERBRAUCH')
    return { tipo: 'numero', unidad: '', min: 700, max: 1300 };
  if (f.clave === 'KUEHLMITTELTEMP_WERT')
    return {
      tipo: 'lista',
      unidad: '°C',
      cantidad: deBmw[0].length,
      min: 0,
      // El último punto es la zona roja: adelantarla sí, retrasarla no.
      max: Math.max(...deBmw.map((x) => x.at(-1))),
    };
  return null;
}
function numeroDe(f, bits) {
  if (f.clave === 'KUEHLMITTELTEMP_WERT') return [...bits].filter((_, i) => f.mascara[i]);
  return bits.length === 2 ? bits.readUInt16BE() : null;
}
const conPuntos = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const enLetra = (a, x) =>
  (Array.isArray(x) ? x.join(', ') : conPuntos(x)) + (a.unidad ? ' ' + a.unidad : '');
const cabe = (a, x) =>
  a.tipo === 'lista'
    ? Array.isArray(x) &&
      x.length === a.cantidad &&
      x.every((y, i) => Number.isInteger(y) && y >= a.min && y <= a.max && (!i || y > x[i - 1]))
    : Number.isInteger(x) && x >= a.min && x <= a.max;
/* Valor pedido, ya comprobado: el nombre que le da BMW o un número propio dentro de límites. */
function normalizar(ficha, f, titulo, valor) {
  if (typeof valor === 'string' && f.opciones.some((o) => o.id === valor)) return valor;
  const a = ajusteDe(ficha, f);
  if (!a || typeof valor === 'string') rechazar('Valor no disponible para ' + titulo + '.');
  if (!cabe(a, valor))
    rechazar(
      titulo +
        (a.tipo === 'lista'
          ? ': hacen falta ' +
            a.cantidad +
            ' puntos enteros, cada uno mayor que el anterior y sin pasar de ' +
            enLetra(a, a.max) +
            '.'
          : ': tiene que ser un número entero entre ' + a.min + ' y ' + a.max + '.'),
    );
  const deBmw = f.opciones.find((o) => String(numeroDe(f, o.datos)) === String(valor));
  return deBmw?.id ?? valor;
}
/* Dos constantes del cuadro se guardan junto a su complemento. */
const conComplemento = (ficha, clave) => {
  const f = ficha.funciones.find((x) => x.codificable && x.clave === clave + '_KOMPL');
  return /^K_ZAHL_(TACHO|WEG)$/.test(clave) && f ? f : null;
};
const contrario = (b) => Buffer.from(b.map((x) => x ^ 0xff));

function explicar(ficha, zonas, soloConsulta) {
  const grupos = new Map(),
    m3 = /^KMBE46M3/i.test(ficha.archivo);
  for (const f of ficha.funciones.filter((x) => x.codificable)) {
    const v = valorDe(f, zonas);
    if (!v) continue;
    // El complemento lo calcula TITÁN: no es una opción.
    if (/^K_ZAHL_.*_KOMPL$/.test(f.clave)) continue;
    const k = conComplemento(ficha, f.clave),
      par = k && valorDe(k, zonas);
    if (par && !contrario(v.bits).equals(par.bits)) v.roto = true;
    if (!grupos.has(f.clave)) grupos.set(f.clave, []);
    grupos.get(f.clave).push({ f, v });
  }
  return [...grupos].map(([clave, sitios]) => {
    const [tema, titulo, ayuda] = textos.funciones[clave] ?? [],
      [{ f, v }] = sitios,
      ajuste = sitios.length === 1 ? ajusteDe(ficha, f) : null,
      numero = ajuste ? numeroDe(f, v.bits) : null,
      roto = sitios.some((x) => x.v.roto),
      ids = new Set(sitios.map(({ v }) => v.opcion?.id ?? null)),
      deBmw = ids.size === 1 && !roto ? [...ids][0] : null,
      valor = deBmw ?? (ajuste && !roto && cabe(ajuste, numero) ? numero : null),
      nombre = (id) => {
        const o = ajuste && f.opciones.find((x) => x.id === id);
        return o ? enLetra(ajuste, numeroDe(f, o.datos)) + ' (BMW)' : textos.nombreValor(id);
      },
      posibles = sitios[0].f.opciones
        .map((o) => o.id)
        .filter((id) => sitios.every(({ f }) => f.opciones.some((o) => o.id === id)));
    const editable =
      !soloConsulta &&
      !protegida(clave) &&
      (ajuste !== null ||
        ((valor !== null || ADAPTABLES.has(clave)) &&
          posibles.length > 1 &&
          posibles.length <= 24));
    return {
      clave,
      tema: (tema === textos.ADAPTAR && !m3 ? 'Ajustar el cuadro' : tema) ?? null,
      titulo: titulo ?? clave,
      ayuda: ayuda ?? '',
      valor,
      valorTexto:
        deBmw !== null
          ? nombre(deBmw)
          : valor !== null
            ? enLetra(ajuste, valor) + ' (valor propio)'
            : 'Valor propio (' + sitios.map(({ v }) => v.bits.toString('hex')).join(', ') + ')',
      editable,
      ...(!editable
        ? {
            motivoConsulta:
              soloConsulta ||
              (protegida(clave)
                ? 'Opción protegida.'
                : valor === null
                  ? 'Valor sin identificar en esta ficha.'
                  : 'Sin alternativas de edición validadas para esta ficha.'),
          }
        : {}),
      opciones: editable ? posibles.map((id) => ({ id, nombre: nombre(id) })) : [],
      ...(editable && ajuste ? { ajuste: { ...ajuste, actual: numero } } : {}),
    };
  });
}
function bitsDe(f, valor) {
  if (typeof valor === 'string') return f.opciones.find((o) => o.id === valor)?.datos;
  const b = Buffer.alloc(f.longitud);
  if (!Array.isArray(valor)) b.writeUInt16BE(valor);
  else {
    let n = 0;
    for (let i = 0; i < b.length; i++) if (f.mascara[i]) b[i] = valor[n++];
  }
  return b;
}
function ponerBits(f, zonas, bits) {
  const z = zonas.find((x) => dentro(f, x));
  if (!z || !bits) rechazar('Valor no disponible para ' + f.clave + '.');
  const i = f.direccion - z.direccion;
  for (let k = 0; k < f.longitud; k++) z.datos[i + k] = (z.datos[i + k] & ~f.mascara[k]) | bits[k];
}
/* Pone una opción en los bloques: toca solo los bits de su máscara. */
function aplicar(ficha, zonas, clave, valor) {
  for (const f of ficha.funciones.filter((x) => x.codificable && x.clave === clave)) {
    const bits = bitsDe(f, valor),
      k = conComplemento(ficha, clave);
    ponerBits(f, zonas, bits);
    if (k) ponerBits(k, zonas, contrario(bits));
  }
}
const copiarZonas = (zonas) => zonas.map((z) => ({ ...z, datos: Buffer.from(z.datos) }));
const enTexto = (zonas) =>
  zonas.map(({ bloque, direccion, datos }) => ({
    bloque,
    direccion,
    datos: datos.toString('hex').toUpperCase(),
  }));

/* En los cuadros de M3 viejos BMW da el factor de la corrección aparte, con el mismo nombre. */
function fichaCuadro(ficha) {
  const x = ficha.funciones.find(
    (f) => f.clave === 'BC_V_KORREKTUR' && !f.codificable && f.longitud === 2,
  );
  if (!x) return ficha;
  const { bloque, direccion, longitud } = x;
  return {
    ...ficha,
    bloques: [...ficha.bloques, { bloque, direccion, longitud, codificable: true }],
    funciones: ficha.funciones.map((f) =>
      f === x ? { ...f, clave: 'BC_V_KORREKTUR_FACTOR', codificable: true } : f,
    ),
  };
}
const enHex = (b) => b.toString('hex').toUpperCase();
const vistas = (utiles, memoria) =>
  utiles.map((z) => ({
    ...z,
    datos: Buffer.from(memoria.subarray(z.direccion, z.direccion + z.longitud)),
  }));
/* Palabras que cambian entre dos estados de la memoria, juntas si van seguidas. */
function tramosCambiados(antes, despues) {
  const tramos = [];
  for (let i = 0; i < antes.length; i += 2) {
    if (antes[i] === despues[i] && antes[i + 1] === despues[i + 1]) continue;
    const u = tramos.at(-1);
    if (u && u.direccion + u.largo === i && u.largo < TROZO_PALABRAS) u.largo += 2;
    else tramos.push({ direccion: i, largo: 2 });
  }
  return tramos.map(({ direccion, largo }) => ({
    direccion,
    largo,
    antes: Buffer.from(antes.subarray(direccion, direccion + largo)),
    despues: Buffer.from(despues.subarray(direccion, direccion + largo)),
  }));
}
/* Bits que ocupan en la memoria las funciones que cumplen una condición. */
function mascaraDe(ficha, largo, vale) {
  const m = Buffer.alloc(largo);
  for (const f of ficha.funciones.filter(vale))
    for (let i = 0; i < f.longitud && f.direccion + i < largo; i++)
      m[f.direccion + i] |= f.mascara[i];
  return m;
}
const intocables = (ficha, largo) => mascaraDe(ficha, largo, (f) => INTOCABLE.test(f.clave));
/* Funciones que no están igual en dos memorias. No cuentan contadores, sellos ni servicio. */
function funcionesDistintas(ficha, a, b) {
  const aparte = mascaraDe(
    ficha,
    a.length,
    (f) => INTOCABLE.test(f.clave) || DE_SERVICIO.test(f.clave),
  );
  return ficha.funciones.filter(
    (f) =>
      f.codificable &&
      f.mascara.some((m, i) => {
        const k = f.direccion + i;
        return (a[k] ^ b[k]) & m & ~aparte[k];
      }),
  );
}
const pedidoPalabras = (tramo, datos, grabar) => ({
  job: grabar ? 'C_S_AUFTRAG' : 'C_S_LESEN',
  datos: bufer({ palabras: true, direccion: tramo.direccion / 2, datos }),
});

// ---- Rescate de un cuadro mal codificado: qué hay en su memoria y qué debería haber.
const GUIAS = 'Lo dicen guías de usuarios, no un documento de BMW.';
const SUGERIDAS = Object.freeze({ DREHZAHL_KENNLINIE: ['kennlinie_03', GUIAS] });
const VUELTAS = 'DREHZAHL_KENNLINIE';
const pesoDe = (f) =>
  [...f.mascara].reduce((n, x) => n + x.toString(2).replaceAll('0', '').length, 0);
const bitsEn = (f, memoria) =>
  Buffer.from(f.mascara.map((m, i) => m & (memoria[f.direccion + i] ?? 0)));
const opcionEn = (f, memoria) => {
  const b = bitsEn(f, memoria);
  return f.opciones.find((o) => o.datos.equals(b)) ?? null;
};
const comprobables = (ficha) =>
  ficha.funciones.filter((f) => f.codificable && !INTOCABLE.test(f.clave) && f.opciones.length);
/* Cuánto se parece una memoria a una ficha. No cuentan las opciones que valen con cualquier dato. */
function puntuar(ficha, memoria) {
  let bien = 0,
    total = 0,
    correctas = 0,
    funciones = 0;
  for (const f of comprobables(ficha)) {
    const bits = pesoDe(f);
    if (bits < 8 && f.opciones.length >= 2 ** bits) continue;
    const peso = Math.min(bits, 16),
      ok = opcionEn(f, memoria) !== null;
    total += peso;
    funciones++;
    if (ok) {
      bien += peso;
      correctas++;
    }
  }
  return { puntos: total ? Math.round((100 * bien) / total) : 0, correctas, funciones };
}
/* Una lectura solo vale si encaja y si la otra forma de leer encaja mucho menos. */
const MIN_PUNTOS = 50,
  VENTAJA = 25;
function elegirLectura(fichas, lecturas) {
  const notas = lecturas.map((m) =>
    m ? Math.max(...fichas.map((f) => puntuar(f, m).puntos)) : null,
  );
  const [a, b] = notas.map((x) => x ?? 0),
    mejor = a >= b ? 0 : 1;
  return {
    notas,
    elegida: Math.max(a, b) >= MIN_PUNTOS && Math.abs(a - b) >= VENTAJA ? mejor : null,
  };
}
const seSolapan = (f, g) => {
  for (let i = 0; i < f.longitud; i++) {
    const k = f.direccion + i - g.direccion;
    if (k >= 0 && k < g.longitud && f.mascara[i] & g.mascara[k]) return true;
  }
  return false;
};
/* ¿Lo que hay en el sitio de esta función es lo que pondría la ficha de otro cuadro? */
function pareceDe(f, memoria, otras) {
  for (const o of otras) {
    const g = comprobables(o).filter((x) => seSolapan(f, x)),
      bits = g.reduce((n, x) => n + pesoDe(x), 0);
    if (bits >= 8 && g.every((x) => opcionEn(x, memoria)))
      return { ficha: o.archivo, funciones: g.map((x) => x.clave) };
  }
  return null;
}
/* ¿Esta memoria es de un cuadro de otra familia? Lo es si otra ficha encaja mejor, o si en el
   sitio de alguna función hay valores válidos que en la otra ficha significan otra cosa. */
function familiaAjena(ficha, memoria, otras) {
  const mejor = otras
    .map((o) => ({ archivo: o.archivo, puntos: puntuar(o, memoria).puntos }))
    .sort((a, b) => b.puntos - a.puntos)[0];
  if (mejor && mejor.puntos > puntuar(ficha, memoria).puntos)
    return { ficha: mejor.archivo, encajaMejor: true };
  for (const f of comprobables(ficha)) {
    if (opcionEn(f, memoria) || ajusteDe(ficha, f)) continue;
    const p = pareceDe(f, memoria, otras);
    if (p && !p.funciones.includes(f.clave)) return { ficha: p.ficha, encajaMejor: false };
  }
  return null;
}
/* Una curva es una lista de pares: lo que mide el motor y lo que gira la aguja. */
function paresDe(clave, bits) {
  if (clave !== VUELTAS || bits.length % 4) return null;
  return Array.from({ length: bits.length / 4 }, (_, i) => [
    bits.readUInt16BE(i * 4),
    bits.readUInt16BE(i * 4 + 2),
  ]);
}
const sube = (pares) =>
  pares.every(([a, b], i) => !i || (a >= pares[i - 1][0] && b >= pares[i - 1][1]));
const nombrePares = (p) => p.map(([a, b]) => conPuntos(a) + ' rpm → ' + conPuntos(b)).join(' · ');

/* Función por función: qué hay, qué admite BMW y qué habría que grabar. */
function revisarFuncion(ficha, f, memoria, otras) {
  const [, titulo, ayuda] = textos.funciones[f.clave] ?? [],
    bits = bitsEn(f, memoria),
    opcion = opcionEn(f, memoria),
    ajuste = ajusteDe(ficha, f),
    k = conComplemento(ficha, f.clave),
    par = k && contrario(bitsEn(k, memoria)),
    roto = !!par && !par.equals(bits),
    pares = paresDe(f.clave, bits),
    enTitulo = (o) => {
      const p = paresDe(f.clave, o.datos);
      if (p) return textos.nombreValor(o.id) + ': ' + nombrePares(p);
      return ajuste ? enLetra(ajuste, numeroDe(f, o.datos)) : textos.nombreValor(o.id);
    };
  let estado = 'invalido';
  if (INTOCABLE.test(f.clave)) estado = 'intocable';
  else if (opcion && !roto) estado = 'correcto';
  const parecido = estado === 'invalido' && !opcion ? pareceDe(f, memoria, otras) : null;
  if (estado === 'invalido' && !roto && !parecido && ajuste && cabe(ajuste, numeroDe(f, bits)))
    estado = 'dudoso';
  // Con un solo valor de BMW no hay duda. Con varios elige el propietario.
  const otra = roto ? (f.opciones.find((o) => o.datos.equals(par)) ?? null) : null;
  let propuesta = null,
    sugerida = null,
    origen = null;
  if (estado === 'invalido') {
    // Si el valor y su complemento son dos valores de BMW distintos, no se sabe cuál es el bueno.
    if (opcion) propuesta = otra ? null : opcion.id;
    else if (f.opciones.length === 1) propuesta = f.opciones[0].id;
    if (otra && !opcion)
      [sugerida, origen] = [otra.id, 'Es lo que dice su complemento, que sigue bien.'];
    else if (f.opciones.some((o) => o.id === SUGERIDAS[f.clave]?.[0]))
      [sugerida, origen] = SUGERIDAS[f.clave];
  }
  let actualTexto = opcion ? textos.nombreValor(opcion.id) : enHex(bits);
  if (pares) actualTexto = nombrePares(pares);
  else if (ajuste) actualTexto = enLetra(ajuste, numeroDe(f, bits));
  return {
    clave: f.clave,
    titulo: titulo ?? f.clave,
    ayuda: ayuda ?? '',
    direccion: f.direccion,
    estado,
    hex: enHex(bits),
    actual: opcion?.id ?? null,
    actualTexto,
    complementoRoto: roto,
    complementoTexto: otra && enTitulo(otra),
    ...(pares ? { pares, creciente: sube(pares) } : {}),
    validos: f.opciones.map((o) => ({
      id: o.id,
      nombre: enTitulo(o),
      hex: enHex(o.datos),
      ...(pares ? { pares: paresDe(f.clave, o.datos) } : {}),
    })),
    pareceDe: parecido?.ficha ?? null,
    pareceFunciones: parecido?.funciones ?? [],
    propuesta,
    sugerida,
    origenSugerencia: origen,
  };
}
function revisarFunciones(ficha, memoria, otras) {
  const revisables = ficha.funciones.filter(
      (f) => f.codificable && f.opciones.length && !/^K_ZAHL_.*_KOMPL$/.test(f.clave),
    ),
    lista = revisables.map((f) => revisarFuncion(ficha, f, memoria, otras));
  // Si se le grabó otra ficha, hay que mirar también lo que allí significa otra cosa.
  const ajena = otras.find((o) => lista.some((x) => x.pareceDe === o.archivo));
  if (ajena)
    lista.forEach((x, i) => {
      const f = revisables[i];
      if (x.estado !== 'correcto' || f.opciones.length < 2) return;
      const g = comprobables(ajena).filter((y) => y.clave !== x.clave && seSolapan(f, y));
      if (!g.length || !g.every((y) => opcionEn(y, memoria))) return;
      x.estado = 'dudoso';
      x.pareceDe = ajena.archivo;
      x.pareceFunciones = g.map((y) => y.clave);
    });
  return lista;
}

/* Después de grabar, un fallo del disco no puede ocultar cómo ha quedado el módulo: se avisa. */
function intentar(avisos, texto, fn, siFalla = null) {
  if (!avisos) return fn();
  try {
    return fn();
  } catch {
    if (!avisos.includes(texto)) avisos.push(texto);
    return siFalla;
  }
}
const AVISO_REGISTRO = 'No se ha podido anotar el resultado en el registro de TITÁN.',
  AVISO_COPIA =
    'No se ha podido guardar en disco la copia de cómo queda. Lee otra vez el módulo antes de otro cambio.',
  AVISO_LISTA = 'No se han podido leer las copias guardadas.';

function crearCodificacionCoche({
  store,
  datos = DATOS,
  run = require('./ediabas-rev6.cjs').runCodificacion,
  runGrupo = require('./ediabas-rev6.cjs').runGrupo,
}) {
  let daten = null;
  const lecturas = new Map(),
    planes = new Map();
  let ocupado = false;

  function abrir() {
    try {
      daten ??= abrirDaten(datos);
    } catch {
      rechazar('No están los datos de BMW del E46 (' + path.normalize(datos) + ').', 503);
    }
    return daten;
  }
  async function enExclusiva(fn) {
    if (ocupado) rechazar('Hay otra lectura o grabación en curso.', 409);
    ocupado = true;
    try {
      return await fn();
    } finally {
      ocupado = false;
    }
  }
  const moduloValido = (id) => {
    if (typeof id !== 'string' || !Object.hasOwn(MODULOS, id))
      rechazar('Ese módulo no se codifica desde TITÁN.', 404);
    return MODULOS[id];
  };
  /* Devuelve los trabajos hechos, o dice por qué no se pudo. */
  async function pedir(sgbd, trabajos, opciones) {
    const r = await run(sgbd, trabajos, opciones);
    const fallo = r.exit === 0 ? r.trabajos.find((t) => t.estado !== 'OKAY') : null;
    const motivo = motivoSinDatos(
      fallo?.error ? { exit: 6, error: fallo.error } : r.exit === 0 ? {} : r,
    );
    if (motivo) rechazar(motivo, 502);
    if (r.exit === 7) rechazar('Un fichero de BMW no es el original. No se ha usado.', 503);
    if (r.exit !== 0 || fallo || r.trabajos.length !== trabajos.length)
      rechazar(
        'El módulo no completó la operación (' +
          (fallo ? fallo.estado + (fallo.error ? ' ' + fallo.error : '') : r.exit) +
          ').',
        502,
      );
    return r.trabajos;
  }
  function identidadDe(campos) {
    if (!/^\d{7,11}$/.test(campos.ID_BMW_NR ?? ''))
      rechazar('El módulo no ha dado su referencia BMW.', 502);
    return campos;
  }
  const indiceDe = (campos) => {
    const m = /^0*([0-9A-F]{1,2})$/i.exec(campos.ID_COD_INDEX ?? '');
    if (!m) rechazar('El módulo no ha dado su índice de codificación.', 502);
    return m[1].toUpperCase().padStart(2, '0');
  };
  async function elegirFicha(id) {
    const m = moduloValido(id);
    abrir();
    const [t] = await pedir(m.ident, [{ job: 'IDENT' }]);
    const identidad = identidadDe(t.campos),
      indice = indiceDe(identidad);
    let posibles = m.fichas.filter((f) => f.vale(indice));
    if (posibles.some((f) => f.variante)) {
      // El climatizador manual y el automático comparten índices: lo aclara su variante.
      const g = await runGrupo(id, 'identificar');
      const motivo = motivoSinDatos(g);
      if (motivo) rechazar(motivo, 502);
      posibles = posibles.filter((f) => f.variante.test(g.resolvedVariant ?? ''));
    }
    let ficha = posibles.length === 1 ? daten.ficha(posibles[0].familia, indice) : null;
    if (ficha?.estructura === 'WORDMSB') ficha = fichaCuadro(ficha);
    if (!ficha)
      rechazar('No hay ficha de BMW para este módulo (índice de codificación ' + indice + ').');
    return { ...posibles[0], ficha, identidad, indice };
  }
  const leerZonas = (ficha, zonas) =>
    zonas.map((z) => trabajoZona(ficha, z, Buffer.alloc(z.longitud), false));
  /* Memoria del cuadro en trozos cortos. Con porPalabra la dirección cuenta palabras, que es lo
     que esperan los ficheros de BMW; la otra forma solo sirve para comprobarlo. */
  async function leerMemoria(sgbd, largo, porPalabra = true) {
    const partes = [];
    for (let i = 0; i < largo; i += TROZO_PALABRAS)
      partes.push({
        job: 'C_S_LESEN',
        datos: bufer({
          palabras: true,
          direccion: porPalabra ? i / 2 : i,
          datos: Buffer.alloc(TROZO_PALABRAS),
        }),
      });
    const [ident, ...r] = await pedir(sgbd, [{ job: 'IDENT' }, ...partes]);
    return {
      ident: ident.campos,
      memoria: Buffer.concat(r.map((x, k) => extraer(x.datos, partes[k].datos))),
    };
  }
  /* Dos constantes del cuadro se guardan junto a su complemento: así se sabe que se ha leído
     la dirección correcta y no otra zona de la memoria. */
  function cuadroCuadra(ficha, zonas) {
    const una = (clave) => {
      const f = ficha.funciones.find((x) => x.clave === clave);
      return f ? valorDe(f, zonas) : null;
    };
    return ['K_ZAHL_TACHO', 'K_ZAHL_WEG'].every((clave) => {
      const a = una(clave),
        b = una(clave + '_KOMPL');
      return a && b && a.bits.every((x, i) => (x ^ b.bits[i]) === 0xff);
    });
  }
  async function leerCuadro(e) {
    const { largo } = planoCuadro(e.indice);
    for (const porPalabra of [true, false]) {
      let r;
      try {
        r = await leerMemoria(e.sgbd, largo, porPalabra);
      } catch (error) {
        if (porPalabra) throw error;
        break;
      }
      if (!cuadroCuadra(e.ficha, vistas(zonasUtiles(e.ficha), r.memoria))) continue;
      if (!mismoModulo(identidadDe(r.ident), e.identidad))
        rechazar('El módulo ha cambiado durante la lectura. Repítela.', 502);
      return anotarCuadro(e, r.memoria, porPalabra);
    }
    return rechazar(
      'La memoria del cuadro no coincide con su ficha de BMW. No se interpreta. Usa «Reparar un cuadro mal codificado».',
      502,
    );
  }
  async function leerModulo(id) {
    const e = await elegirFicha(id);
    if (e.ficha.estructura === 'WORDMSB') return leerCuadro(e);
    return anotar(id, e, await leerBloques(e));
  }
  async function leerBloques({ sgbd, ficha, identidad }) {
    const utiles = zonasUtiles(ficha),
      pedidos = leerZonas(ficha, utiles);
    const [ident, ...r] = await pedir(sgbd, [{ job: 'IDENT' }, ...pedidos]);
    if (!mismoModulo(identidadDe(ident.campos), identidad))
      rechazar('El módulo ha cambiado durante la lectura. Repítela.', 502);
    return utiles.map((z, k) => ({ ...z, datos: extraer(r[k].datos, pedidos[k].datos) }));
  }
  /* Guarda la copia y deja la lectura lista para preparar cambios sobre ella. Con «avisos», que es
     después de grabar, un fallo del disco se cuenta en vez de cortar. */
  function anotar(modulo, e, zonas, mas = {}, avisos = null) {
    const { sgbd, familia, ficha, identidad, indice, soloConsulta } = e;
    const l = {
      id: randomUUID(),
      modulo,
      fecha: new Date().toISOString(),
      sgbd,
      familia,
      ficha,
      identidad,
      indice,
      soloConsulta: soloConsulta ?? null,
      zonas,
      ...mas,
      copia: intentar(avisos, AVISO_COPIA, () => guardar(modulo, ficha, identidad, zonas, mas)),
    };
    if (l.copia) lecturas.set(modulo, l);
    else lecturas.delete(modulo);
    return l;
  }
  function anotarCuadro(e, memoria, porPalabra, avisos = null) {
    const ajena = familiaAjena(e.ficha, memoria, otrasFamilias(e));
    let soloConsulta = null;
    if (!porPalabra)
      soloConsulta =
        'Este cuadro no contesta con las direcciones que usa BMW. Se lee, pero TITÁN no lo graba.';
    else if (ajena)
      soloConsulta =
        'Este cuadro dice usar ' +
        e.ficha.archivo +
        ', pero su memoria ' +
        (ajena.encajaMejor ? 'encaja mejor con ' : 'tiene valores de ') +
        ajena.ficha +
        '. Grabar con esa ficha podría estropearlo: aquí solo se consulta. Usa «Reparar un cuadro mal codificado».';
    return anotar(
      'cuadro',
      { ...e, soloConsulta },
      vistas(zonasUtiles(e.ficha), memoria),
      { memoria, suma: sumaCuadro(memoria, e.indice) },
      avisos,
    );
  }
  const CLAVES_IDENTIDAD = ['ID_BMW_NR', 'ID_HW_NR', 'ID_COD_INDEX', 'ID_DIAG_INDEX', 'ID_SW_NR'];
  const mismoModulo = (a, b) => CLAVES_IDENTIDAD.every((k) => a?.[k] === b?.[k]);
  // Para deshacer se compara todo lo que dice el módulo de sí mismo, no solo sus referencias.
  const mismaUnidad = (a, b) =>
    Object.keys({ ...a, ...b }).every((k) => a[k] === b[k]) && mismoModulo(a, b);
  const copiasDe = (modulo) => store.codificacionesGuardadas(modulo).filter((x) => !x.reparacion);
  /* Una copia por contenido distinto: leer dos veces lo mismo no llena la carpeta. */
  function guardar(modulo, ficha, identidad, zonas, { memoria, otraLectura = null }) {
    const bloques = enTexto(zonas),
      // Del cuadro se guarda además la memoria entera, se entienda o no.
      bruto = memoria && {
        palabra: enHex(memoria),
        byte: otraLectura && enHex(otraLectura),
      },
      ultima = copiasDe(modulo)[0];
    if (
      ultima &&
      mismoModulo(ultima.identidad, identidad) &&
      JSON.stringify(ultima.bloques) === JSON.stringify(bloques) &&
      JSON.stringify(ultima.bruto) === JSON.stringify(bruto)
    )
      return ultima.archivo;
    return store.guardarCodificacion({
      modulo,
      ficha: ficha?.archivo ?? null,
      identidad,
      bloques,
      ...(bruto ? { bruto } : {}),
    }).archivo;
  }
  function publica(l, avisos = null) {
    return {
      lectura: l.id,
      modulo: { id: l.modulo, nombre: MODULOS[l.modulo].nombre },
      fecha: l.fecha,
      referencia: l.identidad.ID_BMW_NR,
      ficha: l.ficha?.archivo ?? null,
      soloConsulta: l.soloConsulta,
      ...(l.suma ? { sumaCorrecta: l.suma.correcta } : {}),
      copia: l.copia,
      copias: intentar(avisos, AVISO_LISTA, () => copias(l.modulo, l), []).filter(
        (c) => c.archivo !== l.copia,
      ),
      funciones: l.rescate ? [] : explicar(l.ficha, l.zonas, l.soloConsulta),
      ...(l.rescate ? { rescate: l.rescate } : {}),
    };
  }
  function coincideCopia(c, l) {
    return (
      !!c.ficha &&
      CLAVES_IDENTIDAD.every((k) => String(c.identidad?.[k] ?? '').trim()) &&
      c.ficha === l.ficha?.archivo &&
      mismoModulo(c.identidad, l.identidad)
    );
  }
  function copias(modulo, l) {
    moduloValido(modulo);
    return copiasDe(modulo).map((c) => ({
      archivo: c.archivo,
      fecha: c.fecha,
      referencia: c.identidad?.ID_BMW_NR,
      origen: 'ARCHIVO',
      integra: true,
      alcance: 'opciones de codificación',
      restaurada: false,
      identidadCompatible: l ? coincideCopia(c, l) : null,
    }));
  }
  /* «modulo» es su nombre. Para reparar un cuadro es { id: 'cuadro', rescate: true } y, si se
     quiere, la ficha con la que comparar («ficha») o un volcado de su memoria («volcado»). */
  const leer = ({ modulo }) =>
    enExclusiva(async () => {
      if (modulo?.rescate !== true) return publica(await leerModulo(modulo));
      if (modulo.id !== 'cuadro') rechazar('Solo se repara el cuadro.');
      return modulo.volcado === undefined
        ? publica(await leerRescate(modulo.ficha))
        : analizarVolcado(modulo);
    });

  function candidata(familia, indice) {
    const m = MODULOS.cuadro.fichas.find((x) => x.familia === familia && x.vale(indice)),
      f = m && abrir().ficha(familia, indice);
    return f ? { ...m, indice, ficha: fichaCuadro(f) } : null;
  }
  const todasLasFichas = () =>
    ['KMBE46M3', 'KMB_E46'].flatMap((familia) =>
      Array.from({ length: 30 }, (_, i) => candidata(familia, String(i).padStart(2, '0'))).filter(
        Boolean,
      ),
    );
  /* La ficha la elige quien repara. Nunca se deduce del coche en el que está montado. */
  function fichaPedida(nombre) {
    if ([undefined, null, ''].includes(nombre)) return null;
    const [, familia, indice] = /^(KMBE46M3|KMB_E46)\.C(\d\d)$/i.exec(String(nombre)) ?? [];
    const c = familia && candidata(familia.toUpperCase(), indice);
    if (!c) rechazar('Esa ficha no es de un cuadro E46.');
    return c;
  }
  const mismoPlano = (a, b) => cuadroNuevo(a.indice) === cuadroNuevo(b.indice);
  // Primero la ficha del índice que dice tener: es la que habría usado otro programa.
  const otrasFamilias = (e, propia = null) =>
    todasLasFichas()
      .filter((c) => c.familia !== e.familia && mismoPlano(c, e))
      .sort((a, b) => (b.indice === propia?.indice) - (a.indice === propia?.indice))
      .map((c) => c.ficha);
  function concluir({ base, propia, pedida, indice, suma, funciones }) {
    const de = (clave) => funciones.find((x) => x.clave === clave),
      m3 = base.familia === 'KMBE46M3',
      vueltas = de(VUELTAS),
      ajenas = [
        ...new Set(
          funciones.filter((x) => x.estado === 'invalido' && x.pareceDe).map((x) => x.pareceDe),
        ),
      ],
      dicho = [];
    if (!pedida)
      dicho.push(
        'No has elegido ficha: se compara con ' +
          base.ficha.archivo +
          ' y no se propone nada. Mira la esfera y la etiqueta del cuadro, y elígela.',
      );
    if (propia && base.familia !== propia.familia) {
      const escala = de('TACHO_SKALA_ENDWERT')?.estado === 'correcto';
      if (!m3) dicho.push('Este cuadro dice ser de M3 (índice ' + propia.indice + ').');
      else
        dicho.push(
          'Este cuadro dice ser de un E46 normal (índice ' +
            propia.indice +
            ')' +
            (escala
              ? ', pero su escala de velocidad es la que BMW da al M3.'
              : '. En su memoria no hay una señal clara de que sea de M3: compruébalo en la etiqueta y en la esfera.'),
        );
      dicho.push(
        'TITÁN no cambia el índice. Mientras siga así, otro programa volverá a usar la ficha equivocada.',
      );
    }
    if (ajenas.length)
      dicho.push(
        'Hay valores que no son de esta ficha y sí de ' +
          ajenas.join(', ') +
          (pedida
            ? ': parece que se le grabó la configuración de otro cuadro.'
            : ': o el cuadro es de ese tipo, o se le grabó la configuración de otro.'),
      );
    if (vueltas?.estado === 'invalido')
      dicho.push(
        'La curva del cuentavueltas no es ninguna de las de BMW' +
          (vueltas.creciente ? '' : ' y no sube de forma ordenada') +
          '. Puede explicar que la aguja se vaya al fondo.',
      );
    if (!suma.correcta)
      dicho.push(
        'La suma de control no corresponde a lo que hay guardado. Puede ser parte de la avería. TITÁN la recalcula al grabar.',
      );
    if (de('CODIERUNG_ERFOLGT')?.hex === 'FF')
      dicho.push(
        'El cuadro consta como no codificado: alguna codificación no terminó. TITÁN no puede quitar esa marca.',
      );
    if (indice.contesta && Number(indice.enMemoria) !== Number(indice.contesta))
      dicho.push(
        'El índice guardado en la memoria (' +
          indice.enMemoria +
          ') no es el que contesta el cuadro (' +
          indice.contesta +
          ').',
      );
    return dicho;
  }
  /* Compara una memoria con las fichas de BMW y lo cuenta. No decide qué se graba. */
  function informar({ memoria, propia, elegida, pedida, indiceLeido, identidad }) {
    const fichas = todasLasFichas()
        .map((c) => ({ archivo: c.ficha.archivo, ...puntuar(c.ficha, memoria) }))
        .sort((a, b) => b.puntos - a.puntos || b.correctas - a.correctas),
      fabricante =
        [identidad.ID_LIEF_TEXT, identidad.ID_LIEF_NR].filter(Boolean).join(' · ') || null,
      comun = { ficha: elegida?.ficha.archivo ?? null, fabricante, fichas };
    if (!elegida)
      return { ...comun, suma: null, confirmarFicha: null, conclusiones: [], funciones: [] };
    const otras = otrasFamilias(elegida, propia),
      revisadas = revisarFunciones(elegida.ficha, memoria, otras),
      // Sin ficha elegida a propósito no se propone nada: podría ser la equivocada.
      funciones = pedida
        ? revisadas
        : revisadas.map((x) => ({
            ...x,
            propuesta: null,
            sugerida: null,
            origenSugerencia: null,
          })),
      suma = sumaCuadro(memoria, elegida.indice),
      lugar = planoCuadro(elegida.indice).indice,
      indice = { contesta: indiceLeido, enMemoria: enHex(memoria.subarray(lugar, lugar + 1)) },
      ajena = familiaAjena(elegida.ficha, memoria, otras),
      siempre = ajena?.encajaMejor === true,
      deOtra = funciones.find((x) => x.pareceDe)?.pareceDe;
    return {
      ...comun,
      fichaPedida: pedida,
      // Con «siempre», cualquier valor pide confirmar la ficha. Si no, solo los que son de otra.
      confirmarFicha:
        siempre || deOtra
          ? {
              ficha: elegida.ficha.archivo,
              siempre,
              motivo: siempre
                ? 'La memoria encaja mejor con ' + ajena.ficha + '.'
                : 'Hay valores válidos de ' + deOtra + ' que se perderían.',
            }
          : null,
      fichaDelIndice: propia?.ficha.archivo ?? null,
      indice,
      suma,
      conclusiones: concluir({ base: elegida, propia, pedida, indice, suma, funciones }),
      funciones,
    };
  }
  /* Lee la memoria aunque esté mal, la guarda entera y dice qué no cuadra. No graba nada. */
  async function leerRescate(nombre) {
    const pedida = fichaPedida(nombre);
    const [t] = await pedir(MODULOS.cuadro.ident, [{ job: 'IDENT' }]);
    const identidad = t.campos,
      indiceLeido =
        /^0*(\d{1,2})$/.exec(identidad.ID_COD_INDEX ?? '')?.[1].padStart(2, '0') ?? null,
      propia =
        indiceLeido && (candidata('KMBE46M3', indiceLeido) ?? candidata('KMB_E46', indiceLeido)),
      elegida = pedida ?? propia,
      sgbd = elegida?.sgbd ?? MODULOS.cuadro.ident,
      { largo } = elegida ? planoCuadro(elegida.indice) : SUMA_CUADRO.viejo;
    const una = await leerMemoria(sgbd, largo, true);
    if (!mismoModulo(una.ident, identidad))
      rechazar('El módulo ha cambiado durante la lectura. Repítela.', 502);
    const otra = await leerMemoria(sgbd, largo, false).catch(() => null);
    const origen = { sgbd, propia, elegida, pedida: !!pedida, identidad, indiceLeido };
    return anotarRescate(origen, una.memoria, otra?.memoria ?? null);
  }
  function anotarRescate(origen, memoria, otraLectura, avisos = null) {
    const { sgbd, propia, elegida, identidad } = origen,
      fichas = todasLasFichas().filter((c) => !elegida || mismoPlano(c, elegida)),
      { notas, elegida: forma } = elegirLectura(
        fichas.map((c) => c.ficha),
        [memoria, otraLectura],
      ),
      informe = informar({ ...origen, memoria: forma === 1 ? otraLectura : memoria }),
      motivos = [];
    if (forma === null)
      motivos.push('No está claro cómo ordena este cuadro su memoria. Se ha guardado tal cual.');
    if (forma === 1) motivos.push('Este cuadro no contesta con las direcciones que usa BMW.');
    if (!propia) motivos.push('El cuadro no da un índice de codificación válido.');
    if (!elegida) motivos.push('Elige con qué ficha de BMW se compara.');
    if (propia && !mismoPlano(propia, elegida))
      motivos.push('Esa ficha guarda los datos en otros sitios que la del índice de este cuadro.');
    if (!/^\d{7,11}$/.test(identidad.ID_BMW_NR ?? ''))
      motivos.push('El cuadro no ha dado su referencia BMW.');
    return anotar(
      'cuadro',
      {
        sgbd,
        familia: elegida?.familia,
        ficha: elegida?.ficha,
        indice: elegida?.indice,
        identidad,
        soloConsulta: motivos.length ? 'Todavía no se puede grabar. ' + motivos.join(' ') : null,
      },
      elegida ? vistas(zonasUtiles(elegida.ficha), memoria) : [],
      {
        memoria,
        otraLectura,
        suma: informe.suma,
        origen,
        rescate: {
          ...informe,
          lectura: ['palabra', 'byte'][forma] ?? 'dudosa',
          puntosLectura: { palabra: notas[0], byte: notas[1] },
          puedeGrabar: !motivos.length,
          motivos,
          deshacer: intentar(avisos, AVISO_LISTA, () => contarReparacion(memoria, identidad)),
        },
      },
      avisos,
    );
  }
  /* La última reparación que sigue puesta en este mismo cuadro. Se busca en el disco, así que vale
     aunque se haya cerrado TITÁN. Las que no llegaron a quedar, o ya se deshicieron, no cuentan. */
  function ultimaReparacion(memoria, identidad) {
    const hechas = store
      .codificacionesGuardadas('cuadro')
      .filter((x) => x.reparacion && mismaUnidad(x.identidad, identidad));
    for (const { fecha, ficha: nombre, bruto, reparacion } of hechas) {
      const { ficha } = fichaPedida(nombre),
        original = Buffer.from(bruto.palabra, 'hex');
      if (original.length !== memoria.length) continue;
      const fijos = intocables(ficha, memoria.length),
        anterior = Buffer.from(memoria);
      let sigue = true;
      for (const { direccion, datos: puestos } of reparacion.tramos) {
        const dejo = Buffer.from(puestos, 'hex');
        for (let i = 0; i < dejo.length; i++) {
          const k = direccion + i;
          if ((memoria[k] ^ dejo[i]) & ~fijos[k]) sigue = false;
          anterior[k] = (memoria[k] & fijos[k]) | (original[k] & ~fijos[k]);
        }
      }
      if (anterior.equals(memoria)) continue;
      return { fecha, ficha, anterior, sigue };
    }
    return null;
  }
  const YA_NO =
    'Lo que grabó la última reparación ha cambiado después. No se puede deshacer sin perder ese cambio.';
  function contarReparacion(memoria, identidad) {
    const r = ultimaReparacion(memoria, identidad);
    if (!r) return null;
    const utiles = zonasUtiles(r.ficha);
    return {
      posible: r.sigue,
      motivo: r.sigue ? null : YA_NO,
      fecha: r.fecha,
      ficha: r.ficha.archivo,
      cambios: r.sigue
        ? diferencias(r.ficha, vistas(utiles, memoria), vistas(utiles, r.anterior))
        : [],
    };
  }
  /* Volcado de la EEPROM en un archivo: el mismo informe, sin tocar el cuadro ni guardar nada. */
  function analizarVolcado({ volcado, ficha }) {
    const bytes = Buffer.from(
      typeof volcado === 'string' && volcado.length <= 2800 ? volcado : '',
      'base64',
    );
    if (![512, 1024, 2048].includes(bytes.length))
      rechazar('El volcado del cuadro tiene que ser de 512, 1024 o 2048 bytes.');
    const pedida = fichaPedida(ficha),
      fichas = todasLasFichas().filter(
        (c) => bytes.length >= planoCuadro(c.indice).largo && (!pedida || mismoPlano(c, pedida)),
      );
    if (!fichas.length) rechazar('El volcado es más corto que la memoria de esa ficha.');
    const girado = Buffer.from(bytes).swap16(),
      { notas, elegida: forma } = elegirLectura(
        fichas.map((c) => c.ficha),
        [bytes, girado],
      ),
      memoria = forma === 1 ? girado : bytes,
      nota = (c) => puntuar(c.ficha, memoria).puntos,
      elegida = pedida ?? fichas.reduce((a, b) => (nota(b) > nota(a) ? b : a)),
      informe = informar({
        memoria,
        propia: null,
        elegida,
        pedida: !!pedida,
        indiceLeido: null,
        identidad: {},
      });
    return {
      lectura: null,
      modulo: { id: 'cuadro', nombre: MODULOS.cuadro.nombre },
      fecha: new Date().toISOString(),
      referencia: null,
      ficha: elegida.ficha.archivo,
      soloConsulta: 'Es un archivo: TITÁN lo analiza, pero no graba nada desde él.',
      sumaCorrecta: informe.suma.correcta,
      copia: null,
      copias: [],
      funciones: [],
      rescate: {
        ...informe,
        lectura: ['normal', 'girada'][forma] ?? 'dudosa',
        puntosLectura: { normal: notas[0], girada: notas[1] },
        puedeGrabar: false,
        motivos: forma === null ? ['No está claro el orden de los bytes de este archivo.'] : [],
        deshacer: null,
      },
    };
  }

  /* Qué cambia de una lectura a otra, dicho con el nombre de cada opción. */
  function diferencias(ficha, zonasAntes, zonas) {
    const antes = new Map(explicar(ficha, zonasAntes, null).map((f) => [f.clave, f]));
    return explicar(ficha, zonas, null)
      .filter((f) => f.valorTexto !== antes.get(f.clave).valorTexto)
      .map((f) => ({
        clave: f.clave,
        titulo: f.titulo,
        antesTexto: antes.get(f.clave).valorTexto,
        despuesTexto: f.valorTexto,
      }));
  }
  const SUMA = 'SUMA_DE_CONTROL';
  const conZonas = (memoria, zonas) => {
    const m = Buffer.from(memoria);
    for (const z of zonas) z.datos.copy(m, z.direccion);
    return m;
  };
  /* «zonas» es cómo deben quedar los bloques. Al deshacer, «memoria» y «ficha» son las de entonces. */
  function crearPlan(l, { zonas, pedidas, memoria, ficha = l.ficha, soloSuma, avisos = [] }) {
    const deshace = !!memoria,
      esperada = l.memoria ? (memoria ?? conZonas(l.memoria, zonas)) : null,
      utiles = deshace && zonasUtiles(ficha),
      cambios = deshace
        ? diferencias(ficha, vistas(utiles, l.memoria), vistas(utiles, esperada))
        : diferencias(ficha, l.zonas, zonas),
      bloques = deshace ? [] : zonas.filter((z, i) => !z.datos.equals(l.zonas[i].datos)),
      // El cuadro no se graba por bloques: solo las palabras que cambian y la suma de control.
      tramos = esperada && tramosCambiados(l.memoria, esperada);
    if (!(tramos ?? bloques).length && !soloSuma)
      rechazar('El módulo ya está así: no hay nada que grabar.');
    // Con la identificación, la suma y el reinicio tiene que caber en una sola orden.
    if (tramos?.length > MAX_TRABAJOS - 3)
      rechazar('Son demasiados cambios de una vez. Hazlos en dos partes.');
    if (cambios.some((c) => c.clave === 'K_ZAHL_WEG'))
      avisos.push(
        'Los kilómetros se contarán con el valor nuevo desde ahora. Los ya marcados no cambian.',
      );
    if (soloSuma)
      cambios.push({
        clave: SUMA,
        titulo: 'Suma de control',
        antesTexto: 'No corresponde',
        despuesTexto: 'Recalculada',
      });
    const plan = {
      id: randomUUID(),
      lectura: l,
      ficha,
      zonas,
      bloques,
      tramos,
      esperada,
      deshace,
      cambios,
      arrastrados: pedidas ? cambios.filter((c) => c.clave !== SUMA && !pedidas.has(c.clave)) : [],
    };
    // Solo vale el último plan de cada módulo.
    for (const [k, p] of planes) if (p.lectura.modulo === l.modulo) planes.delete(k);
    planes.set(plan.id, plan);
    return {
      plan: plan.id,
      modulo: { id: l.modulo, nombre: MODULOS[l.modulo].nombre },
      cambios,
      tambienCambia: plan.arrastrados.map((c) => c.titulo),
      copia: l.copia,
      avisos,
    };
  }
  function lecturaVigente(modulo, id) {
    moduloValido(modulo);
    const l = lecturas.get(modulo);
    if (!l || (id !== undefined && l.id !== id))
      rechazar('Lee otra vez el módulo antes de cambiar nada.', 409);
    if (l.soloConsulta) rechazar(l.soloConsulta);
    return l;
  }
  /* «modulo» es su nombre o, como al leer, un objeto: { id, fichaConfirmada, deshacer }. */
  function preparar({ modulo, lectura, cambios, ...extra }) {
    const { id, fichaConfirmada, deshacer } =
        modulo && typeof modulo === 'object' ? modulo : { ...extra, id: modulo },
      l = lecturaVigente(id, lectura);
    if (deshacer === true) return prepararDeshacer(l);
    if (!Array.isArray(cambios) || !cambios.length || cambios.length > (l.rescate ? 200 : 40))
      rechazar('Elige al menos un cambio.');
    if (l.rescate) return prepararReparacion(l, cambios, fichaConfirmada);
    const funciones = explicar(l.ficha, l.zonas, null),
      zonas = copiarZonas(l.zonas),
      pedidas = new Set(),
      valores = new Map();
    for (const { clave, valor } of cambios) {
      const f = funciones.find((x) => x.clave === clave);
      if (!f?.editable || pedidas.has(clave)) rechazar('Opción no disponible: ' + String(clave));
      if (!f.ajuste && !f.opciones.some((o) => o.id === valor))
        rechazar('Valor no disponible para ' + f.titulo + '.');
      const sitio = l.ficha.funciones.find((x) => x.codificable && x.clave === clave),
        final = f.ajuste ? normalizar(l.ficha, sitio, f.titulo, valor) : valor;
      pedidas.add(clave);
      valores.set(clave, final);
      aplicar(l.ficha, zonas, clave, final);
    }
    const finales = new Map(explicar(l.ficha, zonas, null).map((f) => [f.clave, f.valor]));
    if ([...valores].some(([clave, valor]) => String(finales.get(clave)) !== String(valor)))
      rechazar('Dos de los cambios elegidos se contradicen. Hazlos por separado.');
    const plan = crearPlan(l, { zonas, pedidas });
    const alterada = planes.get(plan.plan).arrastrados.find((c) => protegida(c.clave));
    if (alterada) {
      planes.delete(plan.plan);
      rechazar('Ese cambio alteraría ' + alterada.titulo + ', que está protegido.');
    }
    return plan;
  }
  /* Reparar: solo valores de BMW, elegidos uno a uno. También los que en uso normal no se tocan. */
  function prepararReparacion(l, cambios, fichaConfirmada) {
    const zonas = copiarZonas(l.zonas),
      informe = new Map(l.rescate.funciones.map((x) => [x.clave, x])),
      { propia, elegida } = l.origen,
      pedidas = new Map();
    for (const { clave, valor } of cambios) {
      if (pedidas.has(clave)) rechazar('Opción repetida: ' + String(clave));
      pedidas.set(clave, valor);
      if (clave === SUMA) continue;
      const x = informe.get(clave);
      if (!x || x.estado === 'intocable') rechazar('Opción no disponible: ' + String(clave));
      if (!x.validos.some((o) => o.id === valor))
        rechazar('Valor no disponible para ' + x.titulo + '.');
      aplicar(l.ficha, zonas, clave, valor);
    }
    const { confirmarFicha } = l.rescate,
      valores = [...pedidas.keys()].filter((clave) => clave !== SUMA);
    if (
      confirmarFicha &&
      fichaConfirmada !== confirmarFicha.ficha &&
      (confirmarFicha.siempre ? valores.length : valores.some((x) => informe.get(x).pareceDe))
    )
      rechazar(
        confirmarFicha.motivo +
          ' Antes de grabar valores de ' +
          confirmarFicha.ficha +
          ', el dueño tiene que mirar la esfera y la etiqueta del cuadro y confirmarlo en la pantalla de TITÁN, en «Reparar un cuadro mal codificado».',
      );
    const nueva = conZonas(l.memoria, zonas);
    for (const f of l.ficha.funciones) {
      if (INTOCABLE.test(f.clave) && !bitsEn(f, nueva).equals(bitsEn(f, l.memoria)))
        rechazar('Ese cambio alteraría ' + f.clave + ', que está protegido.');
      if (f.codificable && pedidas.has(f.clave) && opcionEn(f, nueva)?.id !== pedidas.get(f.clave))
        rechazar('Dos de los cambios elegidos se contradicen. Hazlos por separado.');
    }
    const quedan = l.rescate.funciones.filter(
        (x) => x.estado === 'invalido' && !pedidas.has(x.clave),
      ).length,
      avisos = [];
    if (propia.familia !== elegida.familia)
      avisos.push(
        'Vas a grabar valores de ' +
          elegida.ficha.archivo +
          ' en un cuadro que dice usar ' +
          propia.ficha.archivo +
          '. Hazlo solo si el cuadro es físicamente ' +
          (elegida.familia === 'KMBE46M3' ? 'de M3.' : 'de un E46 normal.'),
      );
    if (quedan) avisos.push('Quedan ' + quedan + ' valores que no son de BMW sin reparar.');
    return crearPlan(l, {
      zonas,
      pedidas,
      soloSuma: pedidas.has(SUMA) && !l.suma.correcta,
      avisos,
    });
  }
  /* Repone, desde la copia guardada en disco, solo las palabras que cambió la última reparación. */
  function prepararDeshacer(l) {
    if (!l.rescate)
      rechazar('Para deshacer, lee antes el cuadro con «Reparar un cuadro mal codificado».');
    const r = ultimaReparacion(l.memoria, l.identidad);
    if (!r) rechazar('No hay ninguna reparación de este cuadro que se pueda deshacer.');
    if (!r.sigue) rechazar(YA_NO);
    return crearPlan(l, {
      memoria: r.anterior,
      ficha: r.ficha,
      avisos: ['Vuelve lo que había antes de reparar, aunque no fuera un valor de BMW.'],
    });
  }
  /* Volver a una copia: mismos bloques y mismo módulo físico, byte por byte. Kilómetros, bastidor y
     contadores se quedan como están ahora. */
  function consultarCopia({ sha256, modulo, bytes }) {
    if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256))
      rechazar('SHA-256 no válido.');
    const fuente = bytes ? 'biblioteca' : 'copia';
    if (modulo !== undefined) moduloValido(modulo);
    if (!bytes) {
      for (const id of modulo ? [modulo] : Object.keys(MODULOS)) {
        bytes = store.buscarCodificacion(id, sha256);
        if (bytes) {
          modulo = id;
          break;
        }
      }
      if (!bytes) rechazar('Copia de codificación desconocida o modificada.', 404);
    }
    let c;
    try {
      if (require('node:crypto').createHash('sha256').update(bytes).digest('hex') !== sha256)
        throw Error();
      c = store.validarCodificacion(bytes);
      if (
        c.modulo !== modulo ||
        c.reparacion ||
        typeof c.fecha !== 'string' ||
        new Date(c.fecha).toISOString() !== c.fecha
      )
        throw Error();
    } catch {
      rechazar('Copia de codificación dañada o incompatible.');
    }
    const indice = indiceDe(c.identidad ?? {});
    const def = moduloValido(modulo).fichas.find(
      (x) => x.vale(indice) && x.familia + '.C' + indice === c.ficha,
    );
    if (!def) rechazar('Variante de codificación sin soporte.');
    let ficha;
    try {
      ficha = abrir().ficha(def.familia, indice);
    } catch {
      rechazar('DATEN exacto no disponible.');
    }
    if (!ficha || ficha.archivo.toUpperCase() !== c.ficha) rechazar('Falta la ficha DATEN exacta.');
    if (ficha.estructura === 'WORDMSB') ficha = fichaCuadro(ficha);
    const zonas = zonasUtiles(ficha);
    if (!zonas.length || !Array.isArray(c.bloques) || zonas.length !== c.bloques.length)
      rechazar('Bloques incompletos.');
    const vistas = zonas.map((z) => {
      const b = c.bloques.find((b) => b?.bloque === z.bloque && b?.direccion === z.direccion);
      if (
        typeof b?.datos !== 'string' ||
        b.datos.length !== 2 * z.longitud ||
        !/^[a-f0-9]+$/i.test(b.datos)
      )
        rechazar('Bloque incompatible.');
      return { ...z, datos: Buffer.from(b.datos, 'hex') };
    });
    const opciones = explicar(ficha, vistas, 'Solo consulta')
      .filter(
        (f) =>
          !INTOCABLE.test(f.clave) &&
          !/VIN|FGNR|FAHRGEST|KM_STAND|KILOMETER|ODOM|SCHLUESSEL|KEY_|PASSW|PIN_|ISN|EWS|K_ZAHL|WEGSTRECK|KMSTAND|LAUFLEIST|TACHOSTAND|SCHLUSSEL|SCHLUES|KILOM|BASIS_KM|KM_WERT/i.test(
            f.clave,
          ),
      )
      .map(({ clave: nombre, titulo, valor, valorTexto }) => ({
        nombre,
        titulo,
        valor,
        valorTexto,
        editable: false,
      }));
    const declarado = ['REAL', 'SIMULADO', 'APORTADO'].includes(c.origen) ? c.origen : null;
    return {
      formato: c.formato,
      modulo,
      variante: c.ficha,
      fecha: c.fecha,
      sha256,
      huella: JSON.parse(bytes.toString('utf8')).huella,
      integra: true,
      fuente,
      operacion: 'CONSULTA_LOCAL',
      origen: declarado === 'SIMULADO' ? 'SIMULADO' : 'APORTADO',
      origenDeclarado: declarado,
      verificacionFisica: false,
      restaurable: false,
      opciones,
    };
  }
  function prepararCopia({ modulo, copia }) {
    const l = lecturaVigente(modulo),
      c = copiasDe(modulo).find((x) => x.archivo === copia);
    if (!c) rechazar('Esa copia no existe o está dañada.', 404);
    if (!coincideCopia(c, l)) rechazar('Esa copia es de otro módulo. No se puede grabar en este.');
    const zonas = copiarZonas(l.zonas);
    if (l.memoria) return prepararCopiaCuadro(l, c, zonas);
    if (
      !Array.isArray(c.bloques) ||
      c.bloques.length !== zonas.length ||
      c.bloques.some((b) => typeof b.datos !== 'string' || !/^([a-f0-9]{2})+$/i.test(b.datos))
    )
      rechazar('La copia no tiene todos los bloques del módulo.');
    for (const z of zonas) {
      const b = c.bloques.find((x) => x.bloque === z.bloque && x.direccion === z.direccion);
      const d = Buffer.from(b?.datos ?? '', 'hex');
      if (d.length !== z.longitud) rechazar('La copia no tiene todos los bloques del módulo.');
      for (const f of l.ficha.funciones.filter((x) => INTOCABLE.test(x.clave)))
        for (let i = 0; i < f.longitud; i++) {
          const k = f.direccion + i - z.direccion;
          if (f.bloque === z.bloque && k >= 0 && k < d.length)
            d[k] = (d[k] & ~f.mascara[i]) | (z.datos[k] & f.mascara[i]);
        }
      z.datos = d;
    }
    return crearPlan(l, { zonas });
  }
  /* En el cuadro solo vuelven las opciones: contadores, averías, kilómetros, servicio y sellos
     siguen como están ahora. */
  function prepararCopiaCuadro(l, copia, zonas) {
    if (l.rescate) rechazar('Lee el cuadro con normalidad antes de volver a una copia.');
    const guardadas = zonas.flatMap((z) => {
      const b = copia.bloques.find((x) => x.bloque === z.bloque && x.direccion === z.direccion),
        d = Buffer.from(b?.datos ?? '', 'hex');
      return d.length === z.longitud ? [{ ...z, datos: d }] : [];
    });
    const ahora = new Map(explicar(l.ficha, l.zonas, null).map((f) => [f.clave, f.valor]));
    for (const f of explicar(l.ficha, guardadas, null)) {
      const vuelve = f.editable && f.valor !== null && !DE_SERVICIO.test(f.clave);
      if (vuelve && String(f.valor) !== String(ahora.get(f.clave)))
        aplicar(l.ficha, zonas, f.clave, f.valor);
    }
    return crearPlan(l, { zonas });
  }
  const FINALES = Object.freeze({
    grabado: 'grabado y comprobado',
    devuelto: 'no grabado y devuelto al original',
    'grabado-con-diferencias': 'grabado con diferencias',
    'devuelto-con-diferencias': 'no grabado y devuelto con diferencias',
    'sin-comprobar': 'sin comprobar',
  });
  /* Antes de grabar tiene que estar la copia y poder anotarse: si no, no se empieza. */
  function comprobarDisco(l) {
    let copia = null;
    try {
      copia = store.leerCodificacion(l.copia);
    } catch {}
    if (!copia || (l.memoria && copia.bruto?.palabra !== enHex(l.memoria)))
      rechazar('No está la copia completa de esta lectura. No se ha grabado nada.', 409);
  }
  function antesDeGrabar(fn) {
    try {
      fn();
    } catch {
      rechazar('No se puede escribir en el disco. No se ha grabado nada.', 503);
    }
  }
  const anotarEn = (l) => (resultado, mas) =>
    store.registrar({
      fecha: new Date().toISOString(),
      trabajo: 'codificar',
      modulo: l.modulo,
      variante: l.ficha.archivo,
      resultado,
      ...mas,
    });
  /* La orden empieza preguntando quién contesta. Devuelve el fallo, o nada si todo fue bien. */
  async function mandar(l, ordenes) {
    try {
      const [ident] = await pedir(l.sgbd, [{ job: 'IDENT' }, ...ordenes], { grabar: true });
      return mismoModulo(ident.campos, l.identidad)
        ? null
        : 'El módulo que contestó al grabar no era el mismo.';
    } catch (e) {
      return e.message;
    }
  }
  /* Graba solo las palabras que cambian, recalcula la suma como BMW y vuelve a leer. Si no queda
     exacto, devuelve las palabras de antes una sola vez y también lo comprueba. */
  async function grabarCuadro(plan) {
    const { lectura: l, tramos, esperada } = plan,
      indice = l.origen?.propia.indice ?? l.indice,
      avisos = [],
      registrar = anotarEn(l);
    comprobarDisco(l);
    const estan = (m, campo) =>
        tramos.every((t) => m.subarray(t.direccion, t.direccion + t.largo).equals(t[campo])),
      ahora = await leerMemoria(l.sgbd, l.memoria.length);
    if (
      !mismoModulo(ahora.ident, l.identidad) ||
      !estan(ahora.memoria, 'antes') ||
      funcionesDistintas(l.ficha, l.memoria, ahora.memoria).length
    )
      rechazar(
        'El módulo no está como cuando se leyó. Léelo otra vez. No se ha grabado nada.',
        409,
      );
    antesDeGrabar(() => {
      // Con esto se puede deshacer, aunque TITÁN se cierre a mitad.
      if (l.rescate && !plan.deshace && tramos.length)
        store.guardarCodificacion({
          modulo: l.modulo,
          ficha: l.ficha.archivo,
          identidad: l.identidad,
          bloques: enTexto(l.zonas),
          bruto: { palabra: enHex(l.memoria), byte: null },
          reparacion: {
            tramos: tramos.map((t) => ({ direccion: t.direccion, datos: enHex(t.despues) })),
          },
        });
      registrar('inicio');
    });
    const escribir = (campo) =>
      mandar(l, [
        ...tramos.map((t) => pedidoPalabras(t, t[campo], true)),
        { job: 'C_CHECKSUM', datos: buferSuma(indice) },
        { job: 'SOFTWARE_RESET' },
      ]);
    const mirar = async () => {
      // Tras reiniciarse puede tardar en contestar: se le da una segunda oportunidad.
      for (let intento = 0; intento < 2; intento++) {
        try {
          const r = await leerMemoria(l.sgbd, l.memoria.length);
          if (mismoModulo(r.ident, l.identidad)) return r.memoria;
        } catch {}
      }
      return null;
    };
    const { byte } = planoCuadro(indice),
      nuevo = (m) => m && estan(m, 'despues') && sumaCuadro(m, indice).correcta,
      comoAntes = (m) =>
        m && estan(m, 'antes') && (sumaCuadro(m, indice).correcta || m[byte] === l.memoria[byte]);
    let fallo = await escribir('despues'),
      memoria = await mirar(),
      final = 'sin-comprobar',
      debia = esperada;
    if (nuevo(memoria)) final = 'grabado';
    else {
      // Sin poder leer no se graba a ciegas.
      if (memoria && !comoAntes(memoria)) {
        fallo ??= 'Lo que se ha vuelto a leer no es lo que se pidió.';
        await escribir('antes');
        memoria = await mirar();
      }
      if (comoAntes(memoria)) [final, debia] = ['devuelto', l.memoria];
    }
    // Además de lo pedido, el resto de opciones tiene que seguir igual.
    const distintas = final === 'sin-comprobar' ? [] : funcionesDistintas(l.ficha, debia, memoria);
    if (distintas.length) final += '-con-diferencias';
    intentar(avisos, AVISO_REGISTRO, () => registrar(FINALES[final], { archivo: l.copia }));
    if (final === 'sin-comprobar') {
      lecturas.delete(l.modulo);
      rechazar(
        [
          'Sin comprobar: no uses el cuadro hasta volver a leerlo.',
          ...(fallo ? ['La grabación falló: ' + fallo] : []),
          'La copia anterior está guardada.',
          ...avisos,
        ].join(' '),
        502,
      );
    }
    const despues = l.origen
        ? anotarRescate(l.origen, memoria, null, avisos)
        : anotarCuadro(l, memoria, true, avisos),
      textosAhora = new Map(
        explicar(plan.ficha, vistas(zonasUtiles(plan.ficha), memoria), null).map((f) => [
          f.clave,
          f.valorTexto,
        ]),
      ),
      valorEn = (f, m) => {
        const o = opcionEn(f, m);
        return o ? textos.nombreValor(o.id) : enHex(bitsEn(f, m));
      },
      diferentes = distintas.map((f) => ({
        clave: f.clave,
        titulo: textos.funciones[f.clave]?.[1] ?? f.clave,
        esperadoTexto: valorEn(f, debia),
        ahoraTexto: valorEn(f, memoria),
      })),
      nombres = diferentes.map((x) => x.titulo).join(', ');
    if (despues.suma.correcta) textosAhora.set(SUMA, 'Recalculada');
    else textosAhora.set(SUMA, 'No corresponde');
    return {
      grabado: final === 'grabado',
      final,
      fallo: {
        grabado: null,
        'grabado-con-diferencias':
          'Lo que pediste está grabado, pero hay otros valores que han cambiado: ' + nombres + '.',
        devuelto:
          'No se ha grabado: el cuadro está como antes. ' +
          (fallo ?? 'El cuadro no guardó el cambio.'),
        'devuelto-con-diferencias':
          'No se ha grabado. Lo que pediste está como antes, pero hay otros valores que han cambiado: ' +
          nombres +
          '.',
      }[final],
      avisos,
      diferencias: diferentes,
      cambios: plan.cambios.map((c) => ({
        ...c,
        ahoraTexto: textosAhora.get(c.clave),
        hecho: textosAhora.get(c.clave) === c.despuesTexto,
      })),
      copiaAnterior: l.copia,
      lectura: publica(despues, avisos),
    };
  }
  /* Comprueba que nada ha cambiado desde la lectura, graba, vuelve a leer y dice cómo queda. */
  const grabar = ({ plan: id, confirmado }) =>
    enExclusiva(async () => {
      const plan = planes.get(id);
      if (!plan) rechazar('Prepara otra vez el cambio.', 409);
      if (confirmado !== true) rechazar('Falta tu permiso para grabar.');
      planes.delete(id);
      if (plan.tramos) return grabarCuadro(plan);
      const { lectura: l, bloques } = plan;
      comprobarDisco(l);
      const pedidos = leerZonas(l.ficha, bloques);
      const [ident, ...ahora] = await pedir(l.sgbd, [{ job: 'IDENT' }, ...pedidos]);
      const originales = bloques.map((z) => l.zonas.find((x) => lugarDe(x) === lugarDe(z)));
      if (
        !mismoModulo(ident.campos, l.identidad) ||
        originales.some((z, k) => !extraer(ahora[k].datos, pedidos[k].datos).equals(z.datos))
      )
        rechazar(
          'El módulo no está como cuando se leyó. Léelo otra vez. No se ha grabado nada.',
          409,
        );
      const avisos = [],
        registrar = anotarEn(l),
        alFinal = (resultado) =>
          intentar(avisos, AVISO_REGISTRO, () => registrar(resultado, { archivo: l.copia }));
      antesDeGrabar(() => registrar('inicio'));
      const fallo = await mandar(
        l,
        bloques.map((z) => trabajoZona(l.ficha, z, z.datos, true)),
      );
      let leidas;
      try {
        leidas = await leerBloques(l);
      } catch (e) {
        lecturas.delete(l.modulo);
        alFinal('sin comprobar');
        rechazar(
          [
            fallo ? 'La grabación falló: ' + fallo : 'Se ha grabado.',
            'No se ha podido volver a leer el módulo (' + e.message + ').',
            'Léelo de nuevo antes de usar el coche. La copia anterior está guardada.',
            ...avisos,
          ].join(' '),
          502,
        );
      }
      const despues = anotar(l.modulo, l, leidas, {}, avisos);
      const valores = new Map(
        explicar(l.ficha, despues.zonas, null).map((f) => [f.clave, f.valorTexto]),
      );
      const exacto = plan.zonas.every((z, i) => z.datos.equals(despues.zonas[i].datos));
      alFinal(exacto ? 'grabado y comprobado' : 'grabado con diferencias');
      return {
        grabado: exacto,
        fallo,
        avisos,
        cambios: plan.cambios.map((c) => ({
          ...c,
          ahoraTexto: valores.get(c.clave),
          hecho: valores.get(c.clave) === c.despuesTexto,
        })),
        copiaAnterior: l.copia,
        lectura: publica(despues, avisos),
      };
    });
  return {
    modulos: () => Object.entries(MODULOS).map(([id, { nombre }]) => ({ id, nombre })),
    leer,
    copias,
    preparar,
    prepararCopia,
    consultarCopia,
    grabar,
  };
}
module.exports = {
  crearCodificacionCoche,
  CodificacionError,
  MODULOS,
  bufer,
  buferSuma,
  extraer,
  sumaCuadro,
  impulsosDesdeGps,
};
