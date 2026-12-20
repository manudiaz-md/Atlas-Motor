'use strict';
const Taller = (() => {
  const perfiles = {
    sin_identificar: 'E46 gasolina de seis cilindros · por identificar',
    propio: 'Mi 330Ci · M54B30 · expediente personal',
    m54: 'Otro E46 · M54',
    m52tu: 'Otro E46 · M52TU',
    s54: 'M3 E46 · S54',
  };
  const pasos = {
    identificar: {
      titulo: '1 · Identificación',
      requisito:
        'Anota motor, centralita y software verificados. No basta con el nombre del modelo.',
    },
    diagnostico: {
      titulo: '2 · Escaneo y salud',
      requisito:
        'Guarda el escaneo inicial antes de borrar nada. Distingue fallos activos, históricos y módulos no leídos.',
    },
    referencia: {
      titulo: '3 · Prueba de referencia',
      requisito:
        'Guarda una captura y las condiciones de la prueba; conserva los registros originales.',
    },
    estudio: {
      titulo: '4 · Estudio de mejoras',
      requisito:
        'Separa correcciones mecánicas de cambios de calibración. Documenta qué se observó y qué falta comprobar.',
    },
    validacion: {
      titulo: '5 · Validación posterior',
      requisito:
        'Registra el cambio y el resultado de repetir la misma prueba. Sin prueba comparable, queda pendiente.',
    },
    itv: {
      titulo: 'Preparación ITV',
      requisito:
        'Documenta lo que está realmente montado y qué incidencias necesitan comprobación posterior.',
    },
  };
  const estados = {
    pendiente: 'Pendiente',
    en_curso: 'En curso',
    revisar: 'Requiere revisión',
    documentado: 'Documentado por ti',
  };
  const tipos = {
    identidad: 'Identificación de DME',
    diagnostico: 'Sesión de diagnóstico',
    motor: 'Evaluación M54B30',
    testo: 'Informe TestO',
    mapas: 'Evaluación de mapas',
    itv: 'Ficha Pre-ITV',
  };
  const tiposPorPaso = {
    identificar: ['identidad'],
    diagnostico: ['diagnostico', 'motor'],
    referencia: ['testo', 'diagnostico'],
    estudio: ['mapas', 'testo'],
    validacion: ['testo', 'mapas', 'diagnostico'],
    itv: ['itv'],
  };
  const medidas = {
    cv_motor: 'CV en motor',
    cv_rueda: 'CV en rueda',
    nm_motor: 'Nm en motor',
    nm_rueda: 'Nm en rueda',
  };
  const potenciaInicial = () => ({
    cambio: '',
    medida: 'cv_rueda',
    antes: '',
    despues: '',
    protocolo: '',
    equivalente: false,
  });
  const clases = {
    simulado: 'Simulado',
    declarado: 'Origen declarado',
    sin_clasificar: 'Origen sin clasificar',
  };
  const own = (o, k) => Object.hasOwn(o, k),
    obj = (x) => x && typeof x === 'object' && !Array.isArray(x),
    s = (v, n) => typeof v === 'string' && v.length <= n;
  function inicial() {
    return {
      formato: 'titan-taller/1',
      alias: '',
      perfil: 'sin_identificar',
      motor: '',
      dme: '',
      software: '',
      potencia: null,
      pasos: Object.fromEntries(
        Object.keys(pasos).map((k) => [k, { estado: 'pendiente', nota: '', evidencias: [] }]),
      ),
    };
  }
  function validar(x) {
    if (
      !obj(x) ||
      x.formato !== 'titan-taller/1' ||
      !own(perfiles, x.perfil) ||
      !['alias', 'motor', 'dme', 'software'].every((k) => s(x[k], 100)) ||
      !obj(x.pasos)
    )
      throw Error('Expediente no compatible.');
    if (x.perfil === 'propio') {
      const p = x.potencia;
      if (
        !obj(p) ||
        !own(medidas, p.medida) ||
        typeof p.equivalente !== 'boolean' ||
        !s(p.cambio, 500) ||
        !s(p.protocolo, 240) ||
        !s(p.antes, 12) ||
        !s(p.despues, 12)
      )
        throw Error('La ficha de potenciación del 330Ci no es válida.');
    } else if (x.potencia !== null)
      throw Error('La ficha de potenciación del 330Ci no se mezcla con otros perfiles.');
    for (const k of Object.keys(pasos)) {
      const p = x.pasos[k];
      if (
        !own(x.pasos, k) ||
        !obj(p) ||
        !own(estados, p.estado) ||
        !s(p.nota, 700) ||
        !Array.isArray(p.evidencias) ||
        p.evidencias.length > 15
      )
        throw Error('Fase del expediente no válida: ' + pasos[k].titulo + '.');
      for (const d of p.evidencias)
        if (
          !obj(d) ||
          !tiposPorPaso[k].includes(d.tipo) ||
          (d.tipo === 'motor' && x.perfil !== 'propio') ||
          !own(clases, d.clase) ||
          !s(d.detalle, 400) ||
          !s(d.archivo, 160)
        )
          throw Error('Una evidencia del expediente no es válida.');
    }
    return x;
  }
  function leer(raw) {
    if (typeof raw !== 'string' || raw.length > 1048576) throw Error('El expediente supera 1 MiB.');
    const x = validar(JSON.parse(raw));
    // Copy only whitelisted fields. Never reuse arbitrary fields or imported links.
    const c = inicial();
    for (const k of ['alias', 'perfil', 'motor', 'dme', 'software']) c[k] = x[k];
    if (x.potencia)
      c.potencia = Object.fromEntries(
        Object.keys(potenciaInicial()).map((k) => [k, x.potencia[k]]),
      );
    for (const k of Object.keys(pasos)) {
      const p = x.pasos[k];
      c.pasos[k] = {
        estado: p.estado,
        nota: p.nota,
        evidencias: p.evidencias.map(({ tipo, clase, detalle, archivo }) => ({
          tipo,
          clase,
          detalle,
          archivo,
        })),
      };
    }
    return c;
  }
  function nota(x, n) {
    return typeof x === 'string' ? x.trim().slice(0, n) : '';
  }
  function evi(raw, archivo) {
    if (typeof raw !== 'string' || raw.length > 5 * 1048576)
      throw Error('El informe supera 5 MiB.');
    const x = JSON.parse(raw);
    if (!obj(x)) throw Error('Informe no compatible.');
    let tipo,
      clase = 'sin_clasificar',
      detalle;
    if (
      ['titan-ms43-identidad/1', 'titan-dme-identidad/1'].includes(x.formato) &&
      (x.referencia || x.candidata)
    ) {
      tipo = 'identidad';
      detalle = [x.referencia, x.candidata]
        .filter(Boolean)
        .map((a) => {
          const v = nota(a.version, 10);
          return /^(?:MS4300\d\d|0110C6)$/.test(v) ? v : 'No identificado';
        })
        .join(' / ');
    } else if (x.formato === 'atlas-motor/1' && Array.isArray(x.modulos) && x.modulos.length) {
      tipo = 'diagnostico';
      clase = x.fuente === 'Simulación' ? 'simulado' : 'declarado';
      detalle = x.modulos.filter((a) => a?.leido === true).length + ' módulos declarados leídos.';
    } else if (x.format === 'atlas-motor-evaluacion/1' && s(x.result?.label, 160)) {
      tipo = 'motor';
      detalle = nota(x.result.label, 160);
    } else if (
      x.formato === 'titan-testo/1' &&
      obj(x.resumen) &&
      Array.isArray(x.muestras) &&
      x.muestras.length > 0
    ) {
      tipo = 'testo';
      clase =
        x.clase === 'simulado' ? 'simulado' : x.clase === 'real' ? 'declarado' : 'sin_clasificar';
      detalle = x.muestras.length + ' muestras en el informe importado.';
    } else if (
      x.formato === 'titan-evaluacion-mapas/1' &&
      Array.isArray(x.mapas) &&
      x.mapas.length
    ) {
      tipo = 'mapas';
      clase =
        x.datos === 'ficticio' ? 'simulado' : x.datos === 'real' ? 'declarado' : 'sin_clasificar';
      detalle = x.mapas.length + ' tablas en el informe importado.';
    } else if (x.ficha?.formato === 'titan-preitv/1' && s(x.plan?.resultado, 160)) {
      tipo = 'itv';
      detalle = nota(x.plan.resultado, 160);
    } else
      throw Error('No reconozco este informe. Importa una salida JSON de los módulos de TITÁN.');
    return { tipo, clase, detalle, archivo: nota(archivo, 160) };
  }
  function guardarEvidencia(x, paso, info) {
    validar(x);
    if (!own(pasos, paso) || !tiposPorPaso[paso].includes(info.tipo))
      throw Error('Este informe no corresponde a la fase seleccionada.');
    const p = x.pasos[paso];
    if (p.evidencias.length >= 15) throw Error('Límite de 15 referencias por fase.');
    if (
      p.evidencias.some(
        (a) => a.tipo === info.tipo && a.archivo === info.archivo && a.detalle === info.detalle,
      )
    )
      throw Error('Ya hay una referencia igual en esta fase.');
    p.evidencias.push(info);
    if (p.estado === 'pendiente') p.estado = 'en_curso';
    return x;
  }
  function siguiente(x) {
    validar(x);
    const a = Object.keys(pasos);
    const riesgo = a.find((k) => x.pasos[k].estado === 'revisar');
    if (riesgo)
      return { paso: riesgo, mensaje: 'Revisar antes de avanzar: ' + pasos[riesgo].requisito };
    if (!x.dme.trim() || !x.software.trim() || x.perfil === 'sin_identificar')
      return { paso: 'identificar', mensaje: pasos.identificar.requisito };
    const p = a.find((k) => x.pasos[k].estado !== 'documentado');
    return p
      ? { paso: p, mensaje: pasos[p].requisito }
      : {
          paso: null,
          mensaje:
            'Fases documentadas por ti. No equivale a certificar el coche ni autorizar cambios.',
        };
  }
  function resultadoPotencia(p) {
    if (!p || !p.cambio.trim() || !p.protocolo.trim() || !p.equivalente) return null;
    const n = (v) =>
      /^\d+(?:[.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(',', '.')) : NaN;
    const a = n(p.antes),
      b = n(p.despues);
    return a > 0 && a < 100000 && b > 0 && b < 100000
      ? { delta: b - a, unidad: medidas[p.medida] }
      : null;
  }
  return {
    perfiles,
    pasos,
    estados,
    tipos,
    clases,
    medidas,
    potenciaInicial,
    resultadoPotencia,
    inicial,
    validar,
    leer,
    evi,
    guardarEvidencia,
    siguiente,
  };
})();
if (typeof module !== 'undefined') module.exports = Taller;
