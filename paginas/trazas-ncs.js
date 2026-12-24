/* Lee únicamente exportaciones civiles ya legibles. No interpreta cadenas brutas FA/ZCS. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TitanTrazasNCS = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const modulos = Object.freeze(['motor', 'cuadro', 'dsc', 'clima', 'luces', 'confort', 'airbag']);
  const maxTexto = 1024 * 1024,
    maxOpciones = 4096;
  const key = /^[A-Z0-9][A-Z0-9_./%-]{0,88}$/i;
  const value = /^[A-Z0-9][A-Z0-9_./%-]{0,39}$/i;
  const seguro =
    /^(?:GM|SA|VN|FG|CS|ZCS|FVIN|ISN|VIN|FIN|CAS|EWS|FEM|BDC)$|EWS|WEGFAHR|IMMOBILI|INMOVILI|SECURITY|SEGURIDAD|ACCESS[_-]?(?:CODE|KEY)|TOKEN|SECRET|PASSWORD|PASSPHRASE|PASSWORT|GEHEIMCODE|CODEWORT|SCHLUE?SSEL|TRANSPONDER|STARTFREIGABE|FAHRGESTELL|CHASSIS|BASTIDOR|FZ_IDENT|(?:^|[_.-])(?:VIN|FIN|ISN|FG_?NR|KEY|PIN|PWS|DWA|WFS)(?:[_.-]|$)/i;
  const vin = /(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/i;
  const opaque = /^(?:0x)?[A-F0-9]{12,}$/i;
  const secretHeader =
    /^\s*(?:[;/#*]+\s*)?(?:modul(?:o|e)?|steuerger[aä]t|ecu|sgbd)\s*[:=]\s*(?:EWS(?:[_ -]?\d+)?|CAS(?:[_ -]?\d+)?|FEM|BDC|IMMOBILIZER|INMOVILIZADOR)(?:[^\w]|$)/i;
  const opcionesES = Object.freeze({
    GETRIEBE: 'Caja de cambios',
    GETRIEBEART: 'Tipo de cambio',
    GETRIEBE_TYP: 'Tipo de cambio',
    AUTOMATIKGETRIEBE: 'Caja automática',
    SCHALTGETRIEBE: 'Caja manual',
    TAGFAHRLICHT: 'Luces diurnas',
    HEIMLEUCHTEN: 'Alumbrado de acompañamiento',
    NEBELSCHEINWERFER: 'Faros antiniebla',
    TEMPERATUR_EINHEIT: 'Unidad de temperatura',
    ZEIT_EINHEIT: 'Formato horario',
    SPRACHE: 'Idioma',
    KLIMAANLAGE: 'Climatización',
    KOMFORTOEFFNUNG: 'Apertura de confort',
  });
  const valoresES = Object.freeze({
    aktiv: 'activado',
    nicht_aktiv: 'desactivado',
    ja: 'sí',
    nein: 'no',
    manuell: 'manual',
    automatik: 'automática',
    schaltgetriebe: 'manual',
    automatikgetriebe: 'automática',
    deutsch: 'alemán',
    spanisch: 'español',
  });
  const plain = (x) =>
    x !== null &&
    typeof x === 'object' &&
    !Array.isArray(x) &&
    [null, Object.prototype].includes(Object.getPrototypeOf(x));
  const formatText = (x) =>
    typeof x === 'string' &&
    x.length <= maxTexto &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\uFFFD]/.test(x);
  const isSensitive = (x) => seguro.test(x) || vin.test(x) || opaque.test(x);
  function verificarModulo(modulo) {
    if (typeof modulo !== 'string' || !modulos.includes(modulo))
      throw Error('Módulo fuera del catálogo de trazas de taller; no se ha leído la exportación.');
    return modulo;
  }
  function origenSeguro(origen) {
    if (
      typeof origen !== 'string' ||
      ![
        'no-verificado',
        'simulado',
        'sintetico',
        'taller',
        'original',
        'captura',
        'real',
        'importado',
      ].includes(origen)
    )
      throw Error('Origen declarado no válido.');
    return origen;
  }
  function banderas({ origen = 'no-verificado', completa = false } = {}, omitidas = 0) {
    return {
      origen: origenSeguro(origen),
      completa: completa === true && omitidas === 0,
      pruebaFabrica: false,
      omitidas,
    };
  }
  function traducir(nombre, valor) {
    const n = nombre.toUpperCase(),
      v = valor.toLowerCase();
    const t = Object.hasOwn(opcionesES, n) ? opcionesES[n] : null;
    const u = Object.hasOwn(valoresES, v) ? valoresES[v] : null;
    return t || u ? { texto: t && u ? t + ': ' + u : t || u, orientativa: true } : null;
  }
  function registrar(lista, seen, nombre, valor) {
    if (typeof nombre !== 'string' || typeof valor !== 'string')
      throw Error('La opción normalizada debe aportar nombre y valor como texto.');
    nombre = nombre.trim();
    valor = valor.trim();
    if (isSensitive(nombre) || isSensitive(valor)) return false;
    if (!key.test(nombre) || !value.test(valor))
      throw Error('La opción no corresponde a un par ordinario de texto.');
    const id = nombre.toUpperCase();
    if (seen.has(id)) throw Error('La exportación contiene una opción duplicada.');
    if (lista.length >= maxOpciones) throw Error('La exportación supera el límite de opciones.');
    seen.add(id);
    lista.push({ nombre, valor, traduccion: traducir(nombre, valor) });
    return true;
  }
  function parsearTraza(texto, { modulo, origen = 'no-verificado', completa = false } = {}) {
    verificarModulo(modulo);
    origenSeguro(origen);
    if (!formatText(texto) || !texto.trim())
      throw Error('La traza debe ser texto legible exportado por el programa de taller.');
    const lines = texto.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    if (lines.some((line) => secretHeader.test(line)))
      throw Error('Exportación de módulo excluido; no se ha leído la traza.');
    let pendiente = null,
      omitidas = 0;
    const opciones = [],
      seen = new Set();
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || /^(?:;|\/\/|#)/.test(line)) continue;
      if (/^(?:FSW_PSW(?:\.TRC)?|NCS Expert)\s*$/i.test(line) && !pendiente && !opciones.length)
        continue;
      const pair = /^([A-Z0-9][A-Z0-9_./%-]{0,88})\s*[=:]\s*(.*?)$/i.exec(line);
      if (pendiente !== null) {
        if (!/^[ \t]/.test(raw) || pair)
          throw Error('Falta el valor indentado de una opción en la traza.');
        if (!registrar(opciones, seen, pendiente, line)) omitidas++;
        pendiente = null;
      } else if (pair) {
        if (!registrar(opciones, seen, pair[1], pair[2])) omitidas++;
      } else {
        if (!key.test(line)) throw Error('Línea no reconocida en la traza de opciones.');
        pendiente = line;
      }
    }
    if (pendiente !== null) throw Error('Falta el valor de la última opción.');
    if (!opciones.length) throw Error('La traza no contiene opciones ordinarias legibles.');
    return {
      formato: 'ncs-fsw-psw/1',
      modulo,
      ...banderas({ origen, completa }, omitidas),
      opciones,
    };
  }
  function descriptor(v, campo) {
    if (
      typeof v !== 'string' ||
      v.length > 65 ||
      isSensitive(v) ||
      !/^[\p{L}\d][\p{L}\d .()-]{0,64}$/u.test(v.trim())
    )
      throw Error('Descriptor de ' + campo + ' no válido en el export normalizado.');
    return v.trim();
  }
  function pares(opts) {
    if (Array.isArray(opts)) {
      if (opts.length > maxOpciones) throw Error('La exportación supera el límite de opciones.');
      return opts.map((x) => {
        if (!plain(x) || !Object.hasOwn(x, 'nombre') || !Object.hasOwn(x, 'valor'))
          throw Error('Cada opción necesita nombre y valor en la exportación normalizada.');
        return [x.nombre, x.valor];
      });
    }
    if (!plain(opts) || Object.keys(opts).length > maxOpciones)
      throw Error('Las opciones deben estar ya decodificadas en el formato de taller.');
    return Object.entries(opts);
  }

  function jsonEstricto(texto) {
    let resultado;
    const clean = texto.replace(/^\uFEFF/, '');
    try {
      resultado = JSON.parse(clean);
    } catch {
      throw Error('JSON de taller no válido.');
    }
    const lex = /"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g,
      stack = [];
    for (const m of clean.matchAll(lex)) {
      const x = m[0];
      if (x === '{' || x === '[') {
        if (stack.length >= 24) throw Error('JSON de taller demasiado anidado.');
        stack.push(x === '{' ? new Set() : null);
      } else if (x === '}' || x === ']') stack.pop();
      else if (x.startsWith('"') && stack.at(-1) && /^\s*:/.test(clean.slice(m.index + x.length))) {
        const k = JSON.parse(x),
          used = stack.at(-1);
        if (used.has(k)) throw Error('El JSON de taller contiene una clave duplicada.');
        used.add(k);
      }
    }
    return resultado;
  }
  function parsearOrden(entrada, ot = {}) {
    if (typeof entrada === 'string') {
      if (!formatText(entrada) || !entrada.trimStart().startsWith('{'))
        throw Error('Solo se admite el JSON de taller ya decodificado.');
      entrada = jsonEstricto(entrada);
    }
    if (
      !plain(entrada) ||
      !Object.hasOwn(entrada, 'opciones') ||
      Object.keys(entrada).some((k) => !['formato', 'modelo', 'caja', 'opciones'].includes(k))
    )
      throw Error('Solo se admite {formato, modelo, caja, opciones}, en claro y sin otros campos.');
    const { formato } = entrada;
    if (!['FA', 'ZCS'].includes(formato)) throw Error('Formato de taller no admitido.');
    const modelo = descriptor(entrada.modelo, 'modelo'),
      caja = descriptor(entrada.caja, 'caja');
    let omitidas = 0;
    const opciones = [],
      seen = new Set();
    for (const [n, v] of pares(entrada.opciones)) {
      if (!registrar(opciones, seen, n, v)) omitidas++;
    }
    if (!opciones.length) throw Error('La orden no contiene opciones ordinarias legibles.');
    return { formato, modelo, caja, ...banderas(ot, omitidas), opciones };
  }
  function mapa(snapshot) {
    const lista = [],
      seen = new Set();
    for (const [n, v] of pares(Array.isArray(snapshot) ? snapshot : snapshot?.opciones))
      registrar(lista, seen, n, v);
    return new Map(lista.map((x) => [x.nombre.toUpperCase(), x]));
  }
  function compararOpciones(antes, despues) {
    if (antes?.modulo) verificarModulo(antes.modulo);
    if (despues?.modulo) verificarModulo(despues.modulo);
    if (antes?.modulo && despues?.modulo && antes.modulo !== despues.modulo)
      throw Error('Solo se pueden comparar trazas del mismo módulo.');
    const a = mapa(antes),
      b = mapa(despues);
    return [...new Set([...a.keys(), ...b.keys()])].sort().flatMap((k) => {
      const old = a.get(k),
        now = b.get(k);
      if (old?.valor === now?.valor) return [];
      return [
        {
          nombre: now?.nombre ?? old.nombre,
          antes: old?.valor ?? null,
          despues: now?.valor ?? null,
          tipo: !old ? 'añadida' : !now ? 'retirada' : 'cambiada',
          traduccionAntes: old?.traduccion ?? null,
          traduccionDespues: now?.traduccion ?? null,
        },
      ];
    });
  }
  return Object.freeze({ parsearTraza, parsearOrden, compararOpciones, modulos });
});
