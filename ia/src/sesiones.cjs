'use strict';
// Grabación, reproducción y comparación de sesiones de diagnóstico.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { rutas, asegurar, leerJson, escribirJson, fallar, sha256 } = require('./base.cjs');
const { metricasMuestreo } = require('../../escritorio/analisis-muestreo.cjs');

const idRe = /^[0-9a-f-]{36}$/;

function crearSesiones({ env = process.env, clock = Date.now, motor, operaciones } = {}) {
  const dir = asegurar(path.join(rutas(env).datos, 'sesiones'));
  const activas = new Map();
  const reproducciones = new Map();
  const archivo = (id) => {
    if (!idRe.test(id)) fallar('Identificador de sesión no válido.');
    return path.join(dir, id + '.json');
  };
  const leer = (id) => {
    const s = activas.get(id)?.sesion ?? leerJson(archivo(id), null);
    if (!s) fallar('No existe la sesión ' + id, 'no_encontrado', 404);
    return s;
  };
  const guardar = (s) => escribirJson(archivo(s.id), s);

  async function iniciar({
    modulo = 'motor',
    modo = 'real',
    destino = 'coche',
    intervaloSegundos = 1,
    duracionMaximaSegundos = 600,
    notas = '',
    cliente,
  }) {
    if (!(intervaloSegundos >= 0.2 && intervaloSegundos <= 60)) fallar('Intervalo de 0,2 a 60 s.');
    if (!(duracionMaximaSegundos >= 1 && duracionMaximaSegundos <= 14400))
      fallar('Duración máxima de 1 s a 4 h.');
    if (activas.size) fallar('Ya hay una grabación en curso.', 'estado', 409);
    const base = { modulo, modo, destino, cliente };
    const identificacion = await motor.accion({ ...base, accion: 'identificar' });
    const averias = await motor.accion({ ...base, accion: 'leer-averias' });
    const sesion = {
      formato: 'titan-sesion/1',
      id: randomUUID(),
      origen: identificacion.origen,
      modulo,
      destino,
      inicio: new Date(clock()).toISOString(),
      fin: null,
      notas: String(notas).slice(0, 500),
      versiones: { titan: '8.1.0', node: process.version },
      identificacion: identificacion.identidad ?? null,
      variante: identificacion.variante ?? null,
      averias: averias.averias ?? [],
      originales: [
        ...identificacion.respuestaOriginalEdiabas,
        ...averias.respuestaOriginalEdiabas,
      ],
      muestras: [],
      errores: [],
    };
    guardar(sesion);
    const op = operaciones.crear('grabacion', { sesion: sesion.id, modulo, modo, origen: sesion.origen });
    const ctl = { sesion, op, detener: false };
    activas.set(sesion.id, ctl);
    ctl.fin = (async () => {
      const limite = clock() + duracionMaximaSegundos * 1000;
      let fallos = 0;
      while (!ctl.detener && !op.cancelada() && clock() < limite && sesion.muestras.length < 14400) {
        try {
          const r = await motor.accion({ ...base, accion: 'datos-vivo' });
          sesion.muestras.push({
            fecha: r.fecha,
            lectura: r.lectura,
            ...(r.respuestaOriginalEdiabas.length
              ? { original: r.respuestaOriginalEdiabas }
              : {}),
          });
          fallos = 0;
        } catch (e) {
          sesion.errores.push({ fecha: new Date(clock()).toISOString(), error: e.message });
          if (++fallos >= 3) break;
        }
        op.progreso({ muestras: sesion.muestras.length });
        if (sesion.muestras.length % 10 === 0) guardar(sesion);
        await new Promise((ok) => {
          ctl.despertar = ok;
          setTimeout(ok, intervaloSegundos * 1000);
        });
      }
      sesion.fin = new Date(clock()).toISOString();
      guardar(sesion);
      activas.delete(sesion.id);
      op.terminar({ sesion: sesion.id, muestras: sesion.muestras.length, errores: fallos });
    })().catch((e) => {
      activas.delete(sesion.id);
      op.fallar(e.message);
    });
    return {
      sesion: sesion.id,
      operacion: op.id,
      origen: sesion.origen,
      modulo,
      terminaComoMaximo: new Date(clock() + duracionMaximaSegundos * 1000).toISOString(),
      siguientePaso: 'Graba en segundo plano. Usa stop_recording para terminar antes o get_operation_status con «operacion» para saber si ha acabado; después, analyze_session.',
    };
  }

  async function detener(id) {
    const ctl = id ? activas.get(id) : activas.values().next().value;
    if (!ctl) fallar('No hay ninguna grabación en curso.', 'estado', 409);
    ctl.detener = true;
    ctl.despertar?.();
    await ctl.fin;
    return resumen(leer(ctl.sesion.id));
  }

  const resumen = (s) => ({
    sesion: s.id,
    origen: s.origen,
    modulo: s.modulo,
    variante: s.variante,
    inicio: s.inicio,
    fin: s.fin,
    muestras: s.muestras.length,
    averias: s.averias.length,
    errores: s.errores.length,
    grabando: activas.has(s.id),
  });

  const listar = () =>
    fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => resumen(leer(f.slice(0, -5))))
      .sort((a, b) => b.inicio.localeCompare(a.inicio));

  function obtener(id, { desde = 0, cuantas = 50, originales = false } = {}) {
    const s = leer(id);
    return {
      ...resumen(s),
      identificacion: s.identificacion,
      averiasDetalle: s.averias,
      notas: s.notas,
      muestrasDetalle: s.muestras
        .slice(desde, desde + Math.min(cuantas, 500))
        .map(({ original, ...m }) => (originales ? { ...m, original } : m)),
      ...(originales ? { originalesIdentificacion: s.originales } : {}),
    };
  }

  function estadisticas(s) {
    const canales = new Map();
    for (const m of s.muestras)
      for (const c of m.lectura) {
        const x = canales.get(c.clave) ?? {
          etiqueta: c.etiqueta,
          unidad: c.unidad,
          n: 0,
          min: Infinity,
          max: -Infinity,
          suma: 0,
        };
        x.n++;
        x.min = Math.min(x.min, c.valor);
        x.max = Math.max(x.max, c.valor);
        x.suma += c.valor;
        canales.set(c.clave, x);
      }
    return Object.fromEntries(
      [...canales].map(([k, { suma, ...x }]) => [k, { ...x, media: +(suma / x.n).toFixed(3) }]),
    );
  }
  function analizar(id) {
    const s = leer(id);
    // Calidad de muestreo medida (sin prometer Hz): ritmo real, huecos y muestras perdidas.
    return {
      ...resumen(s),
      canales: estadisticas(s),
      averias: s.averias,
      muestreo: metricasMuestreo(s),
    };
  }

  function comparar(idA, idB) {
    const a = leer(idA),
      b = leer(idB);
    const ea = estadisticas(a),
      eb = estadisticas(b);
    const codigos = (s) => new Set(s.averias.map((x) => x.codigo));
    const ca = codigos(a),
      cb = codigos(b);
    return {
      a: resumen(a),
      b: resumen(b),
      comparables: a.origen === b.origen && a.modulo === b.modulo,
      aviso:
        a.origen !== b.origen ? 'Una sesión es simulada y la otra real: no saques conclusiones.' : null,
      averiasNuevas: b.averias.filter((x) => !ca.has(x.codigo)),
      averiasDesaparecidas: a.averias.filter((x) => !cb.has(x.codigo)),
      canales: Object.keys(ea)
        .filter((k) => eb[k])
        .map((k) => ({
          canal: k,
          unidad: ea[k].unidad,
          mediaA: ea[k].media,
          mediaB: eb[k].media,
          diferencia: +(eb[k].media - ea[k].media).toFixed(3),
        })),
    };
  }

  function exportar(id, formato = 'csv') {
    const s = leer(id);
    if (!['csv', 'json'].includes(formato)) fallar('Formato: csv o json.');
    // Calidad de muestreo, para que el export sea coherente con el informe.
    const muestreo = metricasMuestreo(s);
    let texto;
    if (formato === 'json') texto = JSON.stringify({ ...s, muestreo }, null, 2);
    else {
      const claves = [...new Set(s.muestras.flatMap((m) => m.lectura.map((c) => c.clave)))];
      const celda = (v) => {
        let t = String(v ?? '');
        if (/^[=@+]/.test(t)) t = "'" + t;
        return /[";\r\n]/.test(t) ? '"' + t.replaceAll('"', '""') + '"' : t;
      };
      texto =
        [
          ['fecha', 'origen', ...claves],
          ...s.muestras.map((m) => [
            m.fecha,
            s.origen,
            ...claves.map((k) => m.lectura.find((c) => c.clave === k)?.valor),
          ]),
        ]
          .map((f) => f.map(celda).join(';'))
          .join('\r\n') + '\r\n';
    }
    const destino = path.join(dir, 'exportadas', id + '.' + formato);
    asegurar(path.dirname(destino));
    fs.writeFileSync(destino, texto);
    return { archivo: destino, sha256: sha256(texto), muestreo };
  }

  /* Reproducción: sirve las muestras grabadas, siempre marcadas como GRABACIÓN. */
  function cargar(id) {
    const s = leer(id);
    reproducciones.set(id, 0);
    return { ...resumen(s), modoActual: 'GRABACION' };
  }
  function reproducir(id, cuantas = 1) {
    if (!reproducciones.has(id)) cargar(id);
    const s = leer(id),
      i = reproducciones.get(id),
      trozo = s.muestras.slice(i, i + Math.max(1, Math.min(cuantas, 200)));
    reproducciones.set(id, i + trozo.length);
    return {
      origen: 'GRABACION',
      origenDeLosDatos: s.origen,
      sesion: id,
      posicion: i,
      total: s.muestras.length,
      fin: i + trozo.length >= s.muestras.length,
      muestras: trozo.map(({ original, ...m }) => m),
    };
  }

  return { iniciar, detener, listar, obtener, analizar, comparar, exportar, cargar, reproducir };
}

module.exports = { crearSesiones };
