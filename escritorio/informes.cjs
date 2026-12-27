'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const {
  sortFaults,
  faultStatus,
  faultDescription,
  faultCode,
  faultFrequency,
} = require('../app/averias-taller.js');
const { esPerfil, perfilDeclarado } = require('./perfil-inmovilizador.cjs');
const { textoTension } = require('./primeros-pasos.cjs');
const { semanaBorrado, perfilGm5 } = require('./recoger-vehiculo.cjs');
const TITULOS = {
  vehiculo: 'Informe del vehículo',
  conexion: 'Informe de conexión',
  banco: 'Informe del banco virtual',
};
const NOMBRE_SEGURO =
  /^\d{4}-\d{2}-\d{2} \d{4} Informe (?:del vehículo|de conexión|del banco virtual)(?: \((?:[2-9]|[1-9]\d+)\))?\.(?:html|pdf)$/;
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
function hayLecturaAverias(m, origen) {
  if (!Array.isArray(m.averias) || !['Respondió', 'Respuesta parcial'].includes(estado(m.estado)))
    return false;
  const lectura = m.estadoLecturaAverias;
  if (m.id === 'luces')
    return lectura === 'verificada en el coche' && origenComparable(origen) === 'fisico';
  return (
    lectura === undefined ||
    lectura === 'verificada en el coche' ||
    lectura === 'simulada confirmada'
  );
}
function detalles(x, modulo, ahora) {
  const d = objeto(x);
  const variante = limpiar(d.variante ?? d.VARIANTE);
  const referencia =
    variante !== variante.toLowerCase() && /^[A-Z][A-Z0-9_/-]{1,39}$/.test(variante)
      ? variante
      : 'sin dato';
  const fecha = semanaBorrado({ semana: d.ID_DATUM_KW, ano: d.ID_DATUM_JAHR }, ahora);
  return [
    ['Referencia de diagnóstico', referencia],
    ...(modulo === 'confort' ? [['Tipo de módulo', perfilGm5(d.ID_VARIANTE)]] : []),
    ['Referencia BMW', limpiar(d.numeroPieza ?? d.numeroBMW ?? d.ID_BMW_NR) || 'sin dato'],
    ['Versión de software', d.software ?? d.numeroSW ?? d.ID_SW_NR],
    ['Índice de codificación', d.ID_COD_INDEX],
    ...(fecha ? [['Fabricación', 'semana ' + fecha.semana + ' de ' + fecha.ano]] : []),
  ].flatMap(([k, v]) => (limpiar(v) ? [k + ': ' + limpiar(v)] : []));
}
function evidenciaAveria(f, estadoLeido) {
  const observaciones = [];
  for (const [k, v] of [
    ['tipo', f.tipo],
    ['texto', f.texto],
    ['aleman', f.aleman],
    ['original', f.original],
    ['F_ORT_TEXT', f.F_ORT_TEXT],
    ['presente', f.presente],
    ['activa', f.activa],
  ]) {
    if (limpiar(v) && faultStatus({ [k]: v }).label === estadoLeido)
      observaciones.push(k + ': ' + limpiar(v));
  }
  return observaciones;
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
function moduloComparable(m, origen) {
  if (typeof m.id !== 'string' || !ID_MODULO.test(m.id) || limpiar(m.id) !== m.id) return null;
  const copia = objeto(m.copia);
  const huella = typeof copia.sha256 === 'string' ? copia.sha256.toLowerCase() : '';
  const respuesta = estado(m.estado);
  return {
    id: m.id,
    estado: respuesta,
    averias: hayLecturaAverias(m, origen) && m.averias.length <= 120 ? m.averias.length : null,
    sha256: copia.verificada === true && SHA.test(huella) ? huella : null,
  };
}
function metaVehiculo(entrada) {
  const origen = origenComparable(objeto(entrada).origen);
  if (!origen) return null;
  const modulos = lista(entrada.modulos)
    .map(objeto)
    .map((m) => moduloComparable(m, origen))
    .filter(Boolean);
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
      dif.push(
        'huella de copia verificada: ' + p.sha256.slice(0, 12) + ' a ' + m.sha256.slice(0, 12),
      );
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
  const { modulos, motor, codificacion, historial, lecturaIA, origen, tension } = objeto(entrada);
  const doc = crearDocumento('vehiculo', notaOrigen(origen), ahora);
  const ms = lista(modulos).map(objeto);
  const recibido = objeto(entrada.inmovilizador);
  const inmovilizador = perfilDeclarado(esPerfil(recibido.valor) ? recibido.valor : 'sin-dato', {
    ews: ms.find((m) => m.id === 'ews'),
  });
  const contradiccionSimulada =
    recibido.contradiccion === true && origenComparable(origen) === 'demo';
  doc.nota +=
    ' Inmovilizador: ' +
    inmovilizador.etiqueta +
    (inmovilizador.valor === 'sin-dato' ? '.' : ' (declarado por el usuario).');
  if (contradiccionSimulada)
    doc.nota += ' Aviso: el escenario simulado contradice el perfil declarado.';
  let completados = 0,
    sinRespuesta = 0,
    parciales = 0;
  let lecturasAverias = 0;
  const resumen = [],
    primero = [],
    pendientes = [],
    textoOriginal = [],
    datosTitan = [];
  const md = objeto(motor);
  const lecturaTension = textoTension(tension);
  const lecturaDme =
    lecturaTension && tension?.origen === 'dme'
      ? new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(tension.valor) +
        ' V, leída por la centralita del motor' +
        (origenComparable(origen) === 'demo' ? ' (simulada)' : '')
      : lecturaTension;

  for (const [i, m] of ms.entries()) {
    const nombre = limpiar(m.nombre ?? m.id) || 'Módulo ' + (i + 1);
    const nombreResumen = m.id === 'motor' ? 'Motor' : nombre;
    const situacion = estado(m.estado);
    if (m.id === 'ews' && inmovilizador.ewsNoAplica) {
      pendientes.push(nombre + ': No aplica: coche con Inmo off.');
      const motivoBruto = limpiar(m.motivo);
      datosTitan.push(
        nombre + ' · Respuesta original: ' + situacion + (motivoBruto ? ' · ' + motivoBruto : ''),
      );
      continue;
    }
    if (situacion === 'Respondió') completados++;
    else if (situacion === 'Respuesta parcial') parciales++;
    else if (situacion === 'Sin respuesta') sinRespuesta++;
    const motivo = limpiar(m.motivo);
    if (situacion !== 'Respondió')
      pendientes.push(nombre + ': ' + situacion + (motivo ? '. ' + motivo : '.'));
    if (situacion === 'Sin respuesta' || situacion === 'No comprobado') continue;

    const lecturaConfirmada = hayLecturaAverias(m, origen);
    const averias = lecturaConfirmada ? sortFaults(lista(m.averias)) : [];
    const partes = new Map();
    const identidad = objeto(m.identificacion ?? m.ident);
    const lineas = ['Estado: ' + situacion, ...detalles(identidad, m.id, ahora)];
    for (const [clave, valor] of Object.entries(identidad)) {
      if (
        /^(?:ID_[A-Z0-9_]+|origenVariante|variante|VARIANTE)$/.test(clave) &&
        !CLAVE_PRIVADA.test(clave)
      ) {
        const dato = limpiar(valor);
        if (dato) datosTitan.push(nombre + ' · ' + clave + ': ' + dato);
      }
    }
    if (m.id === 'confort' && lecturaConfirmada) {
      const fechaBorrado = semanaBorrado(m.metaAverias, ahora);
      lineas.push(
        'Último borrado de averías: ' +
          (fechaBorrado
            ? 'semana ' + fechaBorrado.semana + ' de ' + fechaBorrado.ano + '.'
            : 'no consta una fecha válida.'),
      );
    }
    const copia = objeto(m.copia);
    if (
      copia.verificada === true &&
      typeof copia.sha256 === 'string' &&
      SHA.test(copia.sha256.toLowerCase())
    ) {
      lineas.push(
        'Alcance de la copia de diagnóstico limitado a la lectura documentada. Restauración sin verificar.',
      );
      lineas.push('Copia guardada: ' + copia.sha256.slice(0, 12));
      datosTitan.push(nombre + ' · Copia guardada (SHA-256): ' + copia.sha256);
    }
    if (!lecturaConfirmada) lineas.push('Averías: lectura no confirmada en este módulo');
    if (lecturaConfirmada) {
      lecturasAverias++;
      if (!averias.length) lineas.push('Sin averías registradas.');
      for (const a of averias) {
        const f = objeto(a),
          codigo = faultCode(f),
          frecuencia = faultFrequency(f);
        const lecturaEstado = faultStatus(f).label;
        const fuente = evidenciaAveria(f, lecturaEstado);
        const situacionAveria =
          lecturaEstado !== 'Estado sin confirmar' && fuente.length ? lecturaEstado : '';
        if (situacionAveria) {
          const clave = situacionAveria.toLowerCase();
          partes.set(clave, (partes.get(clave) || 0) + 1);
          datosTitan.push(
            nombre +
              ' · ' +
              codigo +
              ' · Fuente del estado «' +
              situacionAveria +
              '»: ' +
              fuente.join(' · '),
          );
        }
        lineas.push(
          codigo +
            ' · ' +
            faultDescription(f).replace(/\.$/, '') +
            (situacionAveria ? ' · ' + situacionAveria : '') +
            (m.id === 'motor' && inmovilizador.valor === 'inmo-off' && f.esperableInmoOff === true
              ? ' · Esperable con Inmo off'
              : '') +
            ' · Frecuencia: ' +
            frecuencia,
        );
        const original = limpiar(f.aleman ?? f.original ?? f.texto ?? f.F_ORT_TEXT);
        if (original) textoOriginal.push(nombre + ' · ' + codigo + ' · ' + original);
      }
    }
    const cantidad = (nombre, etiqueta) => {
      const n = partes.get(nombre) || 0;
      return n ? n + ' ' + etiqueta + (n === 1 ? '' : 's') : '';
    };
    if (averias.length) {
      const estados = [
        cantidad('estática', 'estática'),
        cantidad('intermitente', 'intermitente'),
        ...(partes.has('presente ahora')
          ? [partes.get('presente ahora') + ' presente(s) ahora']
          : []),
        ...(partes.has('no presente ahora')
          ? [partes.get('no presente ahora') + ' no presente(s) ahora']
          : []),
        ...(partes.has('estado sin confirmar')
          ? [partes.get('estado sin confirmar') + ' sin estado confirmado']
          : []),
      ].filter(Boolean);
      resumen.push(
        averias.length +
          (averias.length === 1 ? ' avería' : ' averías') +
          ' en ' +
          nombreResumen +
          (m.id === 'confort' && averias.length === 1 && partes.has('intermitente')
            ? ' (intermitente)'
            : estados.length
              ? ' (' + estados.join(', ') + ')'
              : ''),
      );
      if (partes.has('estática') || partes.has('presente ahora'))
        primero.push('Revisa primero las averías presentes o estáticas de ' + nombreResumen + '.');
    }

    const canales = m.datosVivos ?? (m.id === 'motor' ? md.datosVivos : undefined);
    const vivo = datos(canales)
      .map((l) =>
        l.replace(
          /^(?:Velocidad (?:de )?(?:la )?)?rueda delantera izquierda:/i,
          'Velocidad de la rueda delantera izquierda:',
        ),
      )
      .filter(
        (linea) =>
          !(m.id === 'motor' && lecturaTension && /^Tensi[oó]n(?: de bater[ií]a)?:/i.test(linea)),
      );
    if (vivo.length) lineas.push('Datos en vivo:', ...vivo);
    if (m.id === 'motor') {
      for (const [etiqueta, valor] of [
        ['Correcciones de mezcla', md.correccionesMezcla],
        ['Adaptaciones', md.adaptaciones],
        ['Salud del motor (pruebas de banco)', md.salud],
      ]) {
        const l = datos(valor);
        if (l.length) lineas.push(etiqueta + ':', ...l);
        else pendientes.push(etiqueta + ': pendiente de ficha.');
      }
    }
    seccion(doc, nombre, lineas);
  }

  if (
    !ms.some(
      (m) => m.id === 'motor' && ['Respondió', 'Respuesta parcial'].includes(estado(m.estado)),
    )
  )
    pendientes.push('Adaptaciones y salud del motor: pendientes de lectura.');
  if (ms.length) {
    if (!resumen.length)
      resumen.push(
        lecturasAverias
          ? 'Sin averías en las lecturas recibidas'
          : 'No hay lecturas de averías confirmadas',
      );
    resumen.push(completados + ' de ' + ms.length + ' módulos leídos');
    if (parciales)
      resumen.push(parciales + (parciales === 1 ? ' lectura parcial' : ' lecturas parciales'));
    if (sinRespuesta) resumen.push(sinRespuesta + ' sin respuesta');
    if (inmovilizador.ewsNoAplica) resumen.push('1 no aplica por perfil declarado');
    const noComprobados =
      ms.length - completados - parciales - sinRespuesta - Number(inmovilizador.ewsNoAplica);
    if (noComprobados)
      resumen.push(noComprobados + (noComprobados === 1 ? ' no comprobado' : ' no comprobados'));
  }
  doc.secciones.unshift({
    titulo: 'Resumen',
    lineas: [
      ms.length ? resumen.join(' · ') : 'No hay módulos comprobados.',
      ...(lecturaTension ? ['Tensión de batería: ' + lecturaDme] : []),
      ...primero,
    ],
  });

  const cd = objeto(codificacion),
    hd = objeto(historial);
  const listar = (titulo, grupos) => {
    const lineas = [];
    for (const [etiqueta, valor] of grupos) {
      const l = datos(valor);
      if (l.length) lineas.push(etiqueta + ':', ...l);
      else pendientes.push(titulo + ' · ' + etiqueta + ': sin datos.');
    }
    if (lineas.length) seccion(doc, titulo, lineas);
  };
  listar('Codificación', [
    ['Orden de fabricación', cd.ordenFabricacion],
    ['Opciones relevantes', cd.opciones],
    ['Diferencias con la configuración manual', cd.diferenciasManual],
  ]);
  listar('Historial', [
    ['Versiones de BIN y codificación', hd.versiones],
    ['Cambios desde el informe anterior', cambiosPrevios.length ? cambiosPrevios : hd.cambios],
  ]);
  if (limpiar(lecturaIA))
    seccion(doc, 'Lectura de la IA', [
      'Interpretación orientativa, independiente de los datos leídos.',
      limpiar(lecturaIA),
    ]);
  if (pendientes.length) seccion(doc, 'Pendiente', pendientes);
  for (const [titulo, contenido] of [
    ['Texto original de BMW', textoOriginal],
    ['Datos de TITÁN', datosTitan],
  ]) {
    if (!contenido.length) continue;
    seccion(doc, titulo, contenido);
    doc.secciones.at(-1).tecnica = true;
  }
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
function notaBanco() {
  return 'Banco virtual: estimaciones en simulación, pendientes de contraste con el coche y el banco de potencia. No corresponden a una medición del vehículo, salvo donde se indique «medido en dinamómetro». No se graba nada en el coche.';
}
function prepararBanco(entrada, ahora) {
  const e = objeto(entrada);
  const doc = crearDocumento('banco', notaBanco(), ahora);
  const estado = objeto(e.estado);
  const ficha = objeto(estado.ficha);
  seccion(doc, 'Resumen', [
    'Coche: ' + mostrar(ficha.nombre ?? estado.coche),
    'Motor: ' + mostrar(ficha.motor) + ' · centralita ' + mostrar(ficha.familia),
    'Modelo del motor: ' + (estado.calibrado ? 'calibrado' : 'sin calibrar'),
    'Rozamiento (par absoluto): ' +
      (estado.calibracionAbsoluta ? 'calibrado en banco' : 'criterio propio, sin calibrar'),
    'Pruebas reales útiles: ' +
      (Number.isFinite(estado.pruebasVigentes) ? estado.pruebasVigentes : 0),
  ]);
  const preds = lista(estado.prediccionesCongeladas);
  if (preds.length)
    seccion(
      doc,
      'Predicciones congeladas (revisiones inmutables, fecha UTC)',
      preds.map((p) => {
        const o = objeto(p);
        const curva = objeto(o.curvaEncendido);
        // Misma honestidad que en interfaz y MCP: si la curva es la parábola de reserva, el resultado
        // va marcado como estimación NO contrastada también aquí, en el informe impreso.
        const proc =
          curva.origen === undefined
            ? ''
            : ' · curva ' +
              mostrar(curva.origen) +
              (curva.version ? ' v' + String(curva.version).slice(0, 8) : '') +
              ' (confianza ' +
              mostrar(curva.confianza) +
              (curva.contrastada === false ? '; estimación NO contrastada' : '') +
              ')';
        return (
          'Rev. ' +
          mostrar(o.revision ?? 1) +
          ' · ' +
          mostrar(o.fecha) +
          ' · ' +
          mostrar(o.tipo) +
          ' · huella ' +
          String(o.huella ?? '').slice(0, 12) +
          (o.anterior ? ' · tras ' + String(o.anterior).slice(0, 12) : '') +
          (objeto(o.aceptacion).cobertura !== undefined
            ? ' · cobertura exigida ' + mostrar(objeto(o.aceptacion).cobertura)
            : '') +
          proc
        );
      }),
    );
  const contr = lista(estado.contrastes);
  if (contr.length)
    seccion(
      doc,
      'Contrastes con pruebas reales',
      contr.map((c) => {
        const o = objeto(c);
        return mostrar(o.resultado) + ' · ' + mostrar(o.porque);
      }),
    );
  const lz = objeto(e.lanzadas);
  if (lz.estado === 'estimado') {
    const lineas = [
      'Estimado por lanzadas, sin dinamómetro. Rendimiento de transmisión supuesto: ' +
        mostrar(lz.rendimiento) +
        '.',
    ];
    for (const m of lista(lz.porMapa))
      for (const f of lista(objeto(m).franjas)) {
        const o = objeto(f),
          rueda = objeto(o.rueda),
          motor = objeto(o.motor),
          perd = objeto(o.perdidaTransmision);
        lineas.push(
          mostrar(o.desde) +
            '-' +
            mostrar(o.hasta) +
            ' rpm: rueda ' +
            mostrar(rueda.nm) +
            '±' +
            mostrar(rueda.duda) +
            ' Nm, motor ' +
            mostrar(motor.nm) +
            '±' +
            mostrar(motor.duda) +
            ' Nm, pérdida transmisión ' +
            mostrar(perd.nm) +
            '±' +
            mostrar(perd.duda) +
            ' Nm, reproducibilidad ±' +
            mostrar(o.reproducibilidad) +
            ' %',
        );
      }
    seccion(doc, 'Validación por lanzadas (estimado)', lineas);
  }
  const med = lista(estado.banco),
    cb = lista(estado.contrastesBanco);
  if (med.length || cb.length) {
    const lineas = med.map((m) => {
      const o = objeto(m);
      return (
        'Medición (' +
        mostrar(o.lugar) +
        ') de ' +
        mostrar(o.banco) +
        ', ' +
        mostrar(o.puntos) +
        ' puntos, incertidumbre ±' +
        mostrar(o.dudaRelativa) +
        '.'
      );
    });
    for (const c of cb) {
      const o = objeto(c);
      lineas.push(
        'Contraste: ' +
          (o.aceptado ? 'dentro de banda' : 'fuera de banda') +
          ', cobertura ' +
          mostrar(o.cobertura) +
          ' %' +
          (o.revisar ? ' (revisar modelo y validar nueva versión con otra medición)' : '') +
          '.',
      );
    }
    seccion(doc, 'Validación en banco de potencia (medido en dinamómetro)', lineas);
  }
  seccion(doc, 'Alcance y qué falta para la validación absoluta', [
    'El par y los CV absolutos son estimación, no medida de banco: su incertidumbre crece con las rpm por el rozamiento sin calibrar.',
    'Las ganancias relativas (%) no necesitan dinamómetro.',
    'Para cerrar la validación absoluta: FMEP frente a rpm en banco de motor, o un coast-down para rodadura y Cd·A, o una tirada en banco de potencia con par y CV de referencia.',
    'Operativo en simulación, preparado para las pruebas físicas.',
  ]);
  doc.secciones.at(-1).tecnica = true;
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
      ({ titulo, lineas, tecnica }) =>
        (tecnica ? '<section class="tecnica"><h2>' : '<section><h2>') +
        escapar(titulo) +
        '</h2><ul>' +
        lineas.map((l) => '<li>' + escapar(l) + '</li>').join('') +
        '</ul></section>',
    )
    .join('');
  return (
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>' +
    escapar(doc.titulo) +
    '</title><style>body{margin:0;background:#fff;color:#14243a;font:16px/1.5 system-ui,sans-serif}main{max-width:920px;margin:auto;padding:28px 20px}header{background:white;border:1px solid #ccd7e4;border-top:5px solid #17618f;border-radius:12px;padding:24px}header b,h2{color:#17618f}header b{letter-spacing:.14em}section.tecnica{font-size:.8rem}h1{margin:.5em 0}section{background:#fff;margin-top:16px;padding:14px 20px;border-radius:10px;border:1px solid #ccd7e4}h2{font-size:1.15rem;margin:0}ul{margin:8px 0;padding-left:22px}li{overflow-wrap:anywhere;white-space:pre-wrap}@media print{body{background:white;color:black}main{padding:0}header{break-inside:avoid}section{border:0;padding:4px 0}h2{break-after:avoid}}</style><main><header><b>TITÁN · INFORME LOCAL</b><h1>' +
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
// Conservative Helvetica widths in em (accents use the base letter width).
function anchoPdf(s, pt) {
  let total = 0;
  for (const c of s.normalize('NFD').replace(/\p{M}/gu, '')) {
    if (/[ilI.,:; !'|·]/.test(c)) total += 0.32;
    else if (/[rftj()]/.test(c)) total += 0.4;
    else if (/[MWmw@%&]/.test(c)) total += 1.02;
    else if (/[A-Z]/.test(c)) total += 0.79;
    else if (/[a-z\d]/.test(c)) total += 0.57;
    else total += 0.9;
  }
  return total * pt;
}
function envolverPdf(s, pt) {
  const trozos = [];
  let resto = s;
  while (anchoPdf(resto, pt) > 498) {
    const chars = [...resto];
    let lugar = 1;
    while (lugar < chars.length && anchoPdf(chars.slice(0, lugar + 1).join(''), pt) <= 498) lugar++;
    const corte = chars.slice(0, lugar + 1).lastIndexOf(' ');
    const n = corte > 0 ? corte : lugar;
    trozos.push(chars.slice(0, n).join(''));
    resto = chars.slice(n).join('').trimStart();
  }
  return [...trozos, resto];
}
function pdf(doc) {
  const paginas = [];
  let cmds = [],
    y;
  const linea = (s, pt, negrita, margen = 44, azul = false) => {
    const tinta = azul ? '0.0902 0.3804 0.5608' : '0.0784 0.1412 0.2275';
    cmds.push(
      tinta +
        ' rg BT /' +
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
    linea('TITÁN · INFORME LOCAL', 11, true, 44, true);
    y -= 13;
    for (const trozo of partir(doc.titulo, 45)) linea(trozo, 20, true);
    linea(doc.fecha, 10, false);
    for (const trozo of partir(doc.nota, 89)) linea(trozo, 10, false);
    y -= 13;
  };
  const cerrar = () => {
    paginas.push(cmds);
  };
  empezar();
  for (const { titulo, lineas, tecnica } of doc.secciones) {
    const tituloPartes = partir(titulo, 56);
    const pt = tecnica ? 8 : 10;
    const cuerpo = lineas.flatMap((l) => envolverPdf(l, pt));
    const alto = tituloPartes.length * (tecnica ? 15 : 18) + cuerpo.length * (pt + 5) + 11;
    if (y < 110 || (alto <= 615 && y - alto < 58)) {
      cerrar();
      empezar();
    }
    for (const trozo of tituloPartes) {
      if (y < 65) {
        cerrar();
        empezar();
      }
      linea(trozo, tecnica ? 10 : 13, true, 44, true);
    }
    for (const trozo of cuerpo) {
      if (y < 62) {
        cerrar();
        empezar();
        linea(titulo + ' (continuación)', tecnica ? 10 : 13, true, 44, true);
      }
      linea(trozo, pt, false, 48);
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
  paginas.forEach((pagina, i) => {
    cmds = pagina;
    y = 32;
    linea('Página ' + (i + 1) + ' de ' + paginas.length, 9, false);
    const s = cmds.join('\n') + '\n';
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
    banco: (e) => guardar(prepararBanco, e),
    leer: (nombre) => leer(nombre),
  });
}
module.exports = { crearInformes };
