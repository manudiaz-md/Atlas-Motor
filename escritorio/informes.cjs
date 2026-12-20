'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const TITULOS = { vehiculo: 'Informe del vehículo', conexion: 'Informe de conexión' };
const NOMBRE_SEGURO =
  /^\d{4}-\d{2}-\d{2} \d{4} Informe (?:del vehículo|de conexión)(?: \((?:[2-9]|[1-9]\d+)\))?\.(?:html|pdf)$/;
const CLAVE_PRIVADA =
  /(?:\b(?:vin|bastidor|chassis|chasis|fahrgestell(?:nummer)?|fg[_ -]?(?:nr|nummer)|fgstnr)\b|ID_FG_NR)/i;
const VIN = /(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/gi;
const SIN_DATOS = 'No disponible';

function limpiar(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v !== 'string') return '';
  return v
    .slice(0, 2048)
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(
      /(?:[\p{L}\d_ -]*?(?:\bVIN\b|\bbastidor\b|\bch[áa]sis\b|\bchassis\b|\bfahrgestell(?:nummer)?\b|\bfg[_ -]?(?:nr|nummer)\b|ID_FG_NR))\s*[:=]\s*["']?[A-Z0-9][A-Z0-9 -]{3,}/giu,
      '[dato omitido]',
    )
    .replace(VIN, '[dato omitido]')
    .trim();
}
function mostrar(v) {
  return limpiar(v) || SIN_DATOS;
}
function objeto(x) {
  return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
}
function lista(x) {
  return Array.isArray(x) ? x.slice(0, 120) : [];
}
function estado(x) {
  x = limpiar(x).toLowerCase();
  if (['correcto', 'respondio', 'respondió', 'ok', 'verificado', 'conectado'].includes(x))
    return 'Respondió';
  if (['parcial', 'incompleto'].includes(x)) return 'Respuesta parcial';
  if (
    [
      'error',
      'sin respuesta',
      'no respondio',
      'no respondió',
      'sin-respuesta',
      'no-responde',
    ].includes(x)
  )
    return 'Sin respuesta';
  return 'No comprobado';
}
function datos(x) {
  if (Array.isArray(x))
    return lista(x)
      .map((argumento) => {
        if (typeof argumento === 'string') return limpiar(argumento);
        const { etiqueta, nombre, clave, valor, unidad } = objeto(argumento);
        const id = limpiar(etiqueta ?? nombre ?? clave);
        return id && !CLAVE_PRIVADA.test(id) && limpiar(valor)
          ? id + ': ' + mostrar(valor) + (limpiar(unidad) ? ' ' + limpiar(unidad) : '')
          : '';
      })
      .filter(Boolean);
  return Object.entries(objeto(x))
    .slice(0, 120)
    .flatMap(([clave, valor]) =>
      CLAVE_PRIVADA.test(clave) || !limpiar(clave) || !limpiar(valor)
        ? []
        : [limpiar(clave) + ': ' + limpiar(valor)],
    );
}
function textoDeError(x) {
  if (typeof x === 'string') return limpiar(x);
  const a = objeto(x);
  return [a.codigo, a.mensaje ?? a.error ?? a.motivo].map(limpiar).filter(Boolean).join(' · ');
}
function notaOrigen(x) {
  return ['simulado', 'simulacion', 'demo', 'sintetico'].includes(limpiar(x).toLowerCase())
    ? 'Datos simulados. No corresponden a una lectura del vehículo.'
    : 'Resume los datos recibidos. Una ausencia de datos no demuestra que un módulo esté sin averías.';
}
function crearDocumento(tipo, tituloNota, ahora) {
  return {
    titulo: TITULOS[tipo],
    fecha: ahora.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }),
    nota: tituloNota,
    secciones: [],
  };
}
function seccion(doc, titulo, lineas) {
  doc.secciones.push({ titulo, lineas: lineas.length ? lineas : [SIN_DATOS] });
}
function detalles(x) {
  const d = objeto(x);
  return [
    ['Variante', d.variante ?? d.VARIANTE],
    ['Número de pieza', d.numeroPieza ?? d.numeroBMW ?? d.ID_BMW_NR],
    ['Hardware', d.hardware ?? d.numeroHW ?? d.ID_HW_NR],
    ['Software', d.software ?? d.numeroSW ?? d.ID_SW_NR],
  ].map(([k, v]) => k + ': ' + mostrar(v));
}
function mostrarAveria(entrada) {
  const x = objeto(entrada);
  const traduccion = limpiar(x.traduccion);
  const presencia = x.activa ?? x.presente;
  return [
    'Código ' +
      mostrar(x.codigo ?? x.F_ORT_NR) +
      ' · ' +
      (presencia === true
        ? 'Activa'
        : presencia === false
          ? 'No activa'
          : 'Actividad no confirmada'),
    'Original (alemán): ' + mostrar(x.aleman ?? x.original ?? x.texto ?? x.F_ORT_TEXT),
    ...(traduccion ? ['Traducción orientativa: ' + traduccion] : []),
    'Frecuencia: ' + mostrar(x.frecuencia ?? x.F_HFK),
  ];
}
const VEHICULO_HTML =
  /^(\d{4}-\d{2}-\d{2} \d{4}) Informe del vehículo(?: \((?:[2-9]|[1-9]\d+)\))?\.html$/;
const ID_MODULO = /^(?=[a-z0-9-]{1,32}$)[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const ESTADOS = new Set(['Respondió', 'Respuesta parcial', 'Sin respuesta', 'No comprobado']);
const SHA = /^[a-f0-9]{64}$/;
function origenComparable(val) {
  const x = limpiar(val).toLowerCase();
  if (['demo', 'simulado', 'simulacion', 'sintetico'].includes(x)) return 'demo';
  return x === 'fisico' || x === 'físico' ? 'fisico' : null;
}
function moduloComparable(m) {
  if (typeof m.id !== 'string' || !ID_MODULO.test(m.id) || limpiar(m.id) !== m.id) return null;
  const copia = objeto(m.copia);
  const huella = typeof copia.sha256 === 'string' ? copia.sha256.toLowerCase() : '';
  const respuesta = estado(m.estado);
  return {
    id: m.id,
    estado: respuesta,
    averias:
      Array.isArray(m.averias) &&
      m.averias.length <= 120 &&
      (m.averias.length > 0 || respuesta === 'Respondió')
        ? m.averias.length
        : null,
    sha256: copia.verificada === true && SHA.test(huella) ? huella : null,
  };
}
function metaVehiculo(entrada) {
  const origen = origenComparable(objeto(entrada).origen);
  if (!origen) return null;
  const modulos = lista(entrada.modulos).map(objeto).map(moduloComparable).filter(Boolean);
  return modulos.length && new Set(modulos.map((m) => m.id)).size === modulos.length
    ? { origen, modulos }
    : null;
}
const resumenSha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function hashInforme(nombre, cuerpo, carga) {
  return resumenSha(Buffer.from(nombre + '\n' + carga + '\n' + cuerpo, 'utf8'));
}
function htmlConMeta(nombre, cuerpo, meta) {
  if (!meta) return cuerpo;
  const carga = Buffer.from(JSON.stringify(meta), 'utf8').toString('base64');
  return (
    cuerpo + '\n<!-- TITAN-HISTORIAL-1 ' + hashInforme(nombre, cuerpo, carga) + ' ' + carga + ' -->'
  );
}
function interpretarMeta(nombre, cuerpo) {
  const match = /\n<!-- TITAN-HISTORIAL-1 ([a-f0-9]{64}) ([A-Za-z0-9+/=]{1,24000}) -->$/.exec(
    cuerpo,
  );
  if (!match || hashInforme(nombre, cuerpo.slice(0, match.index), match[2]) !== match[1])
    return null;
  try {
    const m = JSON.parse(Buffer.from(match[2], 'base64').toString('utf8'));
    if (
      !m ||
      Object.keys(m).join() !== 'origen,modulos' ||
      !['demo', 'fisico'].includes(m.origen) ||
      !Array.isArray(m.modulos) ||
      !m.modulos.length ||
      m.modulos.length > 120 ||
      !m.modulos.every(
        (row) =>
          row &&
          Object.keys(row).join() === 'id,estado,averias,sha256' &&
          typeof row.id === 'string' &&
          ID_MODULO.test(row.id) &&
          limpiar(row.id) === row.id &&
          ESTADOS.has(row.estado) &&
          (row.averias === null ||
            (Number.isSafeInteger(row.averias) && row.averias >= 0 && row.averias <= 120)) &&
          (row.sha256 === null || (typeof row.sha256 === 'string' && SHA.test(row.sha256))),
      ) ||
      new Set(m.modulos.map((r) => r.id)).size !== m.modulos.length
    )
      return null;
    return m;
  } catch {
    return null;
  }
}
function comparacion(actual, anterior, entrada) {
  if (!actual || !anterior) return [];
  const prev = new Map(anterior.meta.modulos.map((m) => [m.id, m]));
  const nombres = new Map(
    lista(entrada.modulos)
      .map(objeto)
      .map((m) => [m.id, limpiar(m.nombre) || m.id]),
  );
  const lineas = [];
  for (const m of actual.modulos) {
    const p = prev.get(m.id);
    const nombre = nombres.get(m.id);
    if (!p) {
      lineas.push(nombre + ': no figuraba en el informe anterior.');
      continue;
    }
    const dif = [];
    if (p.estado !== m.estado) dif.push('respuesta: ' + p.estado + ' a ' + m.estado);
    if (p.averias !== m.averias && p.averias !== null && m.averias !== null)
      dif.push('averías registradas: ' + p.averias + ' a ' + m.averias);
    if (p.sha256 && m.sha256 && p.sha256 !== m.sha256)
      dif.push('huella de copia verificada: ' + p.sha256 + ' a ' + m.sha256);
    if (dif.length) lineas.push(nombre + ' · ' + dif.join(' · '));
    prev.delete(m.id);
  }
  for (const id of prev.keys()) lineas.push(id + ': no figura en el informe actual.');
  return [
    'Referencia local: ' + anterior.nombre,
    ...(lineas.length ? lineas : ['Sin cambios confirmados entre los campos comparables.']),
  ];
}

function prepararVehiculo(entrada, ahora, cambiosPrevios = []) {
  const { modulos, motor, codificacion, historial, lecturaIA, origen } = objeto(entrada);
  const doc = crearDocumento('vehiculo', notaOrigen(origen), ahora);
  const ms = lista(modulos).map(objeto);
  let completados = 0,
    activos = 0;
  const resumen = [],
    primero = [];
  for (const [i, m] of ms.entries()) {
    const nombre = limpiar(m.nombre ?? m.id) || 'Módulo ' + (i + 1);
    const situacion = estado(m.estado);
    const averias = lista(m.averias);
    const n = averias.filter((a) => a && (a.activa ?? a.presente) === true).length;
    const desconocidas = averias.filter(
      (a) => a && typeof (a.activa ?? a.presente) !== 'boolean',
    ).length;
    completados += situacion === 'Respondió' ? 1 : 0;
    activos += n;
    resumen.push(
      nombre +
        ' · ' +
        situacion +
        (Array.isArray(m.averias) &&
        (!['No comprobado', 'Sin respuesta'].includes(situacion) || averias.length)
          ? ' · ' +
            n +
            ' activas confirmadas' +
            (desconocidas ? ' · ' + desconocidas + ' sin estado confirmado' : '')
          : ' · averías no leídas'),
    );
    if (n) primero.push('Revisar las averías activas de ' + nombre + '.');
    if (situacion !== 'Respondió')
      primero.push('Comprobar la comunicación con ' + nombre + ' antes de darlo por revisado.');
    const copia = typeof m.copia === 'string' ? m.copia : objeto(m.copia).sha256;
    const lineas = [
      'Estado: ' + situacion,
      ...(limpiar(m.motivo) ? ['Motivo: ' + limpiar(m.motivo)] : []),
      ...detalles(m.identificacion ?? m.ident),
      'Copia (SHA-256): ' +
        (typeof copia === 'string' && /^[a-f0-9]{64}$/i.test(copia) ? copia : SIN_DATOS),
      'Averías: ' +
        (averias.length
          ? averias.length + ' registradas'
          : Array.isArray(m.averias) && !['No comprobado', 'Sin respuesta'].includes(situacion)
            ? 'sin registros en la lectura recibida'
            : SIN_DATOS),
      ...averias.flatMap(mostrarAveria),
      'Datos en vivo:',
      ...(datos(m.datosVivos).length ? datos(m.datosVivos) : [SIN_DATOS]),
    ];
    seccion(doc, nombre, lineas);
  }
  doc.secciones.unshift({
    titulo: 'Resumen',
    lineas: [
      ms.length
        ? completados +
          ' de ' +
          ms.length +
          ' módulos con respuesta completa · ' +
          activos +
          ' averías activas confirmadas en los datos recibidos.'
        : 'No hay módulos comprobados.',
      ...resumen,
      'Qué revisar primero:',
      ...(primero.length
        ? primero
        : [
            ms.length
              ? 'Sin prioridades confirmadas en los datos recibidos.'
              : 'Obtener una primera lectura.',
          ]),
    ],
  });
  const md = objeto(motor);
  seccion(doc, 'Motor', [
    ...datos(md.datosVivos),
    'Correcciones de mezcla:',
    ...(datos(md.correccionesMezcla).length ? datos(md.correccionesMezcla) : [SIN_DATOS]),
    'Adaptaciones:',
    ...(datos(md.adaptaciones).length ? datos(md.adaptaciones) : [SIN_DATOS]),
    'Salud del motor (pruebas de banco):',
    ...(datos(md.salud).length ? datos(md.salud) : [SIN_DATOS]),
  ]);
  const cd = objeto(codificacion);
  seccion(doc, 'Codificación', [
    'Orden de fabricación:',
    ...(datos(cd.ordenFabricacion).length ? datos(cd.ordenFabricacion) : [SIN_DATOS]),
    'Opciones relevantes:',
    ...(datos(cd.opciones).length ? datos(cd.opciones) : [SIN_DATOS]),
    'Diferencias con la configuración manual:',
    ...(datos(cd.diferenciasManual).length ? datos(cd.diferenciasManual) : [SIN_DATOS]),
  ]);
  const hd = objeto(historial);
  seccion(doc, 'Historial', [
    'Versiones de BIN y codificación:',
    ...(datos(hd.versiones).length ? datos(hd.versiones) : [SIN_DATOS]),
    'Cambios desde el informe anterior:',
    ...(cambiosPrevios.length
      ? cambiosPrevios
      : datos(hd.cambios).length
        ? datos(hd.cambios)
        : [SIN_DATOS]),
  ]);
  if (limpiar(lecturaIA))
    seccion(doc, 'Lectura de la IA', [
      'Interpretación orientativa, independiente de los datos leídos.',
      limpiar(lecturaIA),
    ]);
  return doc;
}
function prepararConexion(entrada, ahora) {
  const { pasos, versiones, puerto, ediabas, errores, origen } = objeto(entrada);
  const doc = crearDocumento('conexion', notaOrigen(origen), ahora);
  seccion(
    doc,
    'Asistente de conexión',
    lista(pasos).flatMap((paso) => {
      const p = objeto(paso);
      const nombre = limpiar(p.titulo ?? p.nombre ?? p.etiqueta ?? p.id);
      return nombre
        ? [
            nombre + ' · ' + mostrar(p.estado),
            ...[p.detalle ?? p.mensaje, p.causa, p.solucion].map(limpiar).filter(Boolean),
          ]
        : [];
    }),
  );
  seccion(doc, 'Entorno local', [
    'Puerto: ' +
      (typeof puerto === 'string' && /^COM[1-9]\d{0,2}$/i.test(puerto)
        ? puerto.toUpperCase()
        : SIN_DATOS),
    ...datos(versiones),
    ...datos(ediabas),
  ]);
  seccion(doc, 'Últimos errores', lista(errores).map(textoDeError).filter(Boolean));
  return doc;
}
const escapar = (s) =>
  s.replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  );
function html(doc) {
  const bloques = doc.secciones
    .map(
      ({ titulo, lineas }) =>
        '<section><h2>' +
        escapar(titulo) +
        '</h2><ul>' +
        lineas.map((l) => '<li>' + escapar(l) + '</li>').join('') +
        '</ul></section>',
    )
    .join('');
  return (
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>' +
    escapar(doc.titulo) +
    '</title><style>body{margin:0;background:#f1f5f9;color:#14243a;font:16px/1.5 system-ui,sans-serif}main{max-width:920px;margin:auto;padding:28px 20px}header{background:#122b49;color:white;border-radius:12px;padding:24px}header b{letter-spacing:.14em}h1{margin:.5em 0}section{background:#fff;margin-top:16px;padding:14px 20px;border-radius:10px;border:1px solid #ccd7e4}h2{font-size:1.15rem;margin:0}ul{margin:8px 0;padding-left:22px}li{overflow-wrap:anywhere;white-space:pre-wrap}@media print{body{background:white;color:black}main{padding:0}header{background:white;color:black;border:1px solid #777}section{border:0;padding:4px 0}h2{break-after:avoid}}</style><main><header><b>TITÁN · INFORME LOCAL</b><h1>' +
    escapar(doc.titulo) +
    '</h1><p>' +
    escapar(doc.fecha) +
    '</p><p>' +
    escapar(doc.nota) +
    '</p></header>' +
    bloques +
    '</main></html>'
  );
}
const WIN_ANSI = {
  '€': 128,
  '‚': 130,
  ƒ: 131,
  '„': 132,
  '…': 133,
  '†': 134,
  '‡': 135,
  ˆ: 136,
  '‰': 137,
  Š: 138,
  '‹': 139,
  Œ: 140,
  Ž: 142,
  '‘': 145,
  '’': 146,
  '“': 147,
  '”': 148,
  '•': 149,
  '–': 150,
  '—': 151,
  '˜': 152,
  '™': 153,
  š: 154,
  '›': 155,
  œ: 156,
  ž: 158,
  Ÿ: 159,
};
function literalPdf(s) {
  return [...s.normalize('NFC')]
    .map((c) => {
      const n = WIN_ANSI[c] ?? c.codePointAt(0);
      if (n >= 32 && n <= 126) return '\\()'.includes(c) ? '\\' + c : c;
      return n >= 128 && n <= 255 ? '\\' + n.toString(8).padStart(3, '0') : '?';
    })
    .join('');
}
function partir(s, ancho) {
  let xs = [...s],
    res = [];
  while (xs.length > ancho) {
    let n = xs.slice(0, ancho + 1).lastIndexOf(' ');
    if (n < Math.floor(ancho / 2)) n = ancho;
    res.push(xs.slice(0, n).join(''));
    xs = xs.slice(n);
    if (xs[0] === ' ') xs.shift();
  }
  return [...res, xs.join('')];
}
function pdf(doc) {
  const paginas = [];
  let cmds = [],
    y;
  const linea = (s, pt, negrita, margen = 44) => {
    cmds.push(
      'BT /' +
        (negrita ? 'F2' : 'F1') +
        ' ' +
        pt +
        ' Tf 1 0 0 1 ' +
        margen +
        ' ' +
        y +
        ' Tm (' +
        literalPdf(s) +
        ') Tj ET',
    );
    y -= pt + 5;
  };
  const empezar = () => {
    cmds = [];
    y = 794;
    linea('TITÁN · INFORME LOCAL', 11, true);
    for (const trozo of partir(doc.titulo, 45)) linea(trozo, 20, true);
    linea(doc.fecha, 10, false);
    for (const trozo of partir(doc.nota, 89)) linea(trozo, 10, false);
    y -= 13;
  };
  const cerrar = () => {
    y = 32;
    linea('Página ' + (paginas.length + 1), 9, false);
    paginas.push(cmds.join('\n') + '\n');
  };
  empezar();
  for (const { titulo, lineas } of doc.secciones) {
    if (y < 110) {
      cerrar();
      empezar();
    }
    for (const trozo of partir(titulo, 56)) {
      if (y < 65) {
        cerrar();
        empezar();
      }
      linea(trozo, 13, true);
    }
    for (const l of lineas)
      for (const trozo of partir(l, 84)) {
        if (y < 62) {
          cerrar();
          empezar();
        }
        linea(trozo, 10, false, 48);
      }
    y -= 11;
  }
  cerrar();
  const ids = paginas.map((_, i) => 5 + i * 2 + ' 0 R').join(' ');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + ids + '] /Count ' + paginas.length + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  paginas.forEach((s, i) => {
    objs.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' +
        (6 + i * 2) +
        ' 0 R >>',
    );
    objs.push('<< /Length ' + Buffer.byteLength(s, 'ascii') + ' >>\nstream\n' + s + 'endstream');
  });
  const trozos = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')],
    offsets = [];
  let pos = trozos[0].length;
  objs.forEach((obj, i) => {
    offsets.push(pos);
    const parte = Buffer.from(i + 1 + ' 0 obj\n' + obj + '\nendobj\n', 'ascii');
    trozos.push(parte);
    pos += parte.length;
  });
  trozos.push(
    Buffer.from(
      'xref\n0 ' +
        (objs.length + 1) +
        '\n0000000000 65535 f \n' +
        offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
        'trailer\n<< /Size ' +
        (objs.length + 1) +
        ' /Root 1 0 R >>\nstartxref\n' +
        pos +
        '\n%%EOF\n',
      'ascii',
    ),
  );
  return Buffer.concat(trozos);
}
function marca(f) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    f.getFullYear() +
    '-' +
    p(f.getMonth() + 1) +
    '-' +
    p(f.getDate()) +
    ' ' +
    p(f.getHours()) +
    p(f.getMinutes())
  );
}
function crearInformes({ root = path.join(__dirname, '..', 'informes'), clock = Date.now } = {}) {
  const carpeta = path.resolve(root);
  function comprobarCarpeta() {
    const st = fs.lstatSync(carpeta);
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('Carpeta de informes no válida.');
  }
  function guardar(preparar, entrada, meta = null) {
    const ahora = new Date(clock());
    if (!Number.isFinite(ahora.getTime())) throw new Error('Fecha de informe no válida.');
    const anterior = meta ? buscarAnterior(meta.origen, marca(ahora)) : null;
    const doc = preparar(entrada, ahora, comparacion(meta, anterior, entrada));
    const cuerpoHtml = html(doc),
      pdfBytes = pdf(doc);
    fs.mkdirSync(carpeta, { recursive: true });
    comprobarCarpeta();
    for (let n = 1; n <= 999; n++) {
      const base = marca(ahora) + ' ' + doc.titulo + (n === 1 ? '' : ' (' + n + ')');
      const nombres = { html: base + '.html', pdf: base + '.pdf' };
      const a = path.join(carpeta, nombres.html),
        b = path.join(carpeta, nombres.pdf);
      const htmlBytes = Buffer.from(htmlConMeta(nombres.html, cuerpoHtml, meta), 'utf8');
      const abiertos = [];
      let error;
      try {
        for (const [nombre, bytes] of [
          [a, htmlBytes],
          [b, pdfBytes],
        ]) {
          const fd = fs.openSync(nombre, 'wx', 0o600);
          abiertos.push(nombre);
          try {
            fs.writeFileSync(fd, bytes);
            fs.fsyncSync(fd);
          } finally {
            fs.closeSync(fd);
          }
        }
        return Object.freeze(nombres);
      } catch (e) {
        error = e;
      }
      for (const archivo of abiertos) {
        try {
          fs.unlinkSync(archivo);
        } catch {
          /* no se enmascara el error original */
        }
      }
      if (error.code !== 'EEXIST') throw error;
    }
    throw new Error('Demasiados informes con el mismo minuto.');
  }
  function leer(nombre, maxBytes = Infinity) {
    if (typeof nombre !== 'string' || !NOMBRE_SEGURO.test(nombre))
      throw new Error('Nombre de informe no permitido.');
    comprobarCarpeta();
    const archivo = path.join(carpeta, nombre);
    const st = fs.lstatSync(archivo);
    if (!st.isFile() || st.isSymbolicLink() || st.size > maxBytes)
      throw new Error('Archivo de informe no válido.');
    const fd = fs.openSync(archivo, 'r');
    try {
      const abierto = fs.fstatSync(fd);
      if (
        abierto.dev !== st.dev ||
        abierto.ino !== st.ino ||
        !abierto.isFile() ||
        abierto.size > maxBytes
      )
        throw new Error('El archivo cambió antes de abrirse.');
      return fs.readFileSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
  function buscarAnterior(origen, marcaActual) {
    let nombres;
    try {
      comprobarCarpeta();
      nombres = fs
        .readdirSync(carpeta, { withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => d.name)
        .filter((n) => VEHICULO_HTML.test(n) && n.slice(0, 15) <= marcaActual)
        .sort(
          (a, b) =>
            b.slice(0, 15).localeCompare(a.slice(0, 15)) ||
            Number(/\((\d+)\)\.html$/.exec(b)?.[1] ?? 1) -
              Number(/\((\d+)\)\.html$/.exec(a)?.[1] ?? 1),
        );
    } catch {
      return null;
    }
    for (const nombre of nombres.slice(0, 80)) {
      try {
        const meta = interpretarMeta(nombre, leer(nombre, 4 * 1024 * 1024).toString('utf8'));
        if (meta?.origen === origen) return { nombre, meta };
      } catch {
        /* informe ajeno, incompleto o ilegible: no es evidencia */
      }
    }
    return null;
  }
  return Object.freeze({
    vehiculo: (e) => guardar(prepararVehiculo, e, metaVehiculo(e)),
    conexion: (e) => guardar(prepararConexion, e),
    leer: (nombre) => leer(nombre),
  });
}
module.exports = { crearInformes };
