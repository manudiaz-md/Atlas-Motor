'use strict';
const { createHash } = require('node:crypto');
const { redacted } = require('./almacen-rev6.cjs');
const { abrir } = require('./mapas-dme.cjs');
const hash = (x) => createHash('sha256').update(x).digest('hex');
function alcance(archivo, bytes, meta = null) {
  const sha256 = hash(bytes);
  const r = {
    archivo,
    bytes: bytes.length,
    sha256,
    clase: 'archivo sin clasificar',
    origen: archivo.includes('/Simulación/') ? 'SIMULADO' : 'ARCHIVO',
    integra: null,
    compatibilidad: 'pendiente de identificación de la unidad',
    restaurable: false,
    restaurada: false,
    verificacionFisica: 'pendiente',
  };
  try {
    if (/\.trc$/i.test(archivo)) r.clase = 'traza NCS';
    if (/\.csv$/i.test(archivo)) r.clase = 'datos registrados';
    if (/\.bin$/i.test(archivo)) {
      const m = abrir(bytes);
      Object.assign(r, {
        clase: m.completo ? 'firmware de 512 KiB' : 'BIN parcial de mapas',
        variante: m.familia,
        version: m.version,
        sumasInternas: 'sin comprobar',
      });
      if (archivo.includes('Originales MS43/'))
        r.integra = m.familia === 'MS43' && archivo.endsWith('/' + sha256 + '.bin');
      if (archivo.startsWith('Sesiones/')) {
        r.integra =
          !!meta &&
          meta.sha256 === sha256 &&
          (archivo.endsWith('/mapa actual.bin')
            ? meta.formato === 'titan-sesion-mapa/1' &&
              meta.familia === m.familia &&
              meta.version === m.version &&
              meta.sesion === archivo.split('/')[1]
            : meta.formato === 'titan-propuesta/1' && meta.archivo === archivo.split('/')[2]);
        r.procedenciaOriginal = ['coche', 'archivo', 'banco', 'demo', 'simulacion'].includes(
          meta?.procedencia,
        )
          ? meta.procedencia
          : 'sin acreditar';
        if (/simula|demo/i.test(meta?.procedencia)) r.origen = 'SIMULADO';
        if (archivo.includes('/propuesta ')) r.origen = 'GENERADO';
      }
    }
    if (/\.json$/i.test(archivo)) {
      const { huella, ...v } = JSON.parse(bytes);
      if (v.formato === 'titan-codificacion/1') {
        r.clase = 'bloques de codificación';
        r.integra = huella === hash(JSON.stringify(v));
        r.tieneBloques = Array.isArray(v.bloques) && v.bloques.length > 0;
        if (!r.tieneBloques)
          r.compatibilidad = 'Solo consulta. Sin bloques para recuperar opciones.';
        r.variante = v.ficha;
        r.modulo = v.modulo;
      } else if (v.formato === 'titan-zcs/1') r.clase = 'orden ZCS';
      else if (['titan-copia/1', 'titan-averias/1', 'titan-banco/1'].includes(v.formato)) {
        r.clase = {
          'titan-copia/1': 'diagnóstico e identificación',
          'titan-averias/1': 'averías',
          'titan-banco/1': 'prueba de banco',
        }[v.formato];
        r.modulo = v.modulo;
        r.variante = v.variante;
        r.modo = ['demo', 'fisico'].includes(v.modo) ? v.modo : null;
        r.destino = ['banco', 'coche'].includes(v.destino) ? v.destino : null;
        r.procedenciaOriginal = r.modo && r.destino ? r.modo + ' · ' + r.destino : 'sin acreditar';
        if (['demo', 'simulacion'].includes(v.modo)) r.origen = 'SIMULADO';
        r.integra = !!v.datos && v.huellaDatos === hash(JSON.stringify(redacted(v.datos)));
      } else if (archivo.startsWith('copias/')) r.integra = false;
    }
  } catch {
    r.integra = false;
    r.error = 'Formato o contenido no válido';
  }
  r.simulada = r.origen === 'SIMULADO';
  r.nota =
    r.integra === false
      ? 'Integridad fallida. No usar para recuperar.'
      : r.integra === null
        ? 'Sin huella independiente para contrastar.'
        : 'Huella coincidente. Falta verificar compatibilidad y retorno físico.';
  return r;
}
module.exports = { alcance };
