'use strict';
const Mapas = (() => {
  const tipos = Object.freeze({ encendido: 'Encendido', mezcla: 'Mezcla', vanos: 'VANOS' });
  const max = 2 ** 20;
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const palabra = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 160;
  const real = (x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e7;
  const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const med = (a) => {
    const s = [...a].sort((x, y) => x - y),
      i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
  };
  const n = (x) => Number(x.toFixed(8));
  const condiciones = [
    'protocolo',
    'combustible',
    'marcha',
    'temperatura',
    'hardware',
    'adquisicion',
  ];
  function leer(raw) {
    if (typeof raw !== 'string' || raw.length > max)
      throw Error('El archivo excede 1 MiB o no es texto.');
    let x;
    try {
      x = JSON.parse(raw);
    } catch {
      throw Error('El archivo no contiene JSON válido.');
    }
    if (!obj(x) || x.formato !== 'titan-mapas/1')
      throw Error('Formato no compatible. Usa la plantilla titan-mapas/1.');
    for (const k of [
      'vehiculo',
      'centralita',
      'firmware',
      'calibracion',
      'origenTabla',
      'origenRegistro',
      'unidadCarga',
    ])
      if (!palabra(x[k])) throw Error('Falta identificar ' + k + '.');
    if (!['ficticio', 'real'].includes(x.datos))
      throw Error('Indica si los datos son reales o ficticios.');
    if (!obj(x.condiciones) || condiciones.some((k) => !palabra(x.condiciones[k])))
      throw Error('Completa las condiciones de captura.');
    if (!['sin_alertas_registradas', 'alerta', 'no_comprobado'].includes(x.estado))
      throw Error('Falta el estado de alertas.');
    if (!Array.isArray(x.mapas) || x.mapas.length < 1 || x.mapas.length > 12)
      throw Error('Incluye entre 1 y 12 mapas.');
    const seen = new Set();
    function eje(a, lo, hi) {
      return (
        Array.isArray(a) &&
        a.length >= 2 &&
        a.length <= 40 &&
        a.every((v, i) => real(v) && v >= lo && v <= hi && (!i || v > a[i - 1]))
      );
    }
    for (const m of x.mapas) {
      if (
        !obj(m) ||
        ![m.id, m.definicion, m.unidad, m.senal, m.unidadSenal].every(palabra) ||
        !Object.hasOwn(tipos, m.tipo) ||
        seen.has(m.id)
      )
        throw Error('Mapa sin identificación válida o repetido.');
      seen.add(m.id);
      if (
        !eje(m.rpm, 0, 20000) ||
        !eje(m.carga, 0, 1e6) ||
        !Array.isArray(m.valores) ||
        m.valores.length !== m.rpm.length ||
        m.valores.some((f) => !Array.isArray(f) || f.length !== m.carga.length || !f.every(real))
      )
        throw Error('Ejes o tabla inválidos en ' + m.id + '.');
    }
    if (!Array.isArray(x.muestras) || x.muestras.length > 10000)
      throw Error('Se admiten hasta 10.000 muestras por registro.');
    let anterior = -1;
    for (const s of x.muestras) {
      if (
        !obj(s) ||
        !real(s.t) ||
        s.t < 0 ||
        s.t <= anterior ||
        !real(s.rpm) ||
        s.rpm < 0 ||
        !real(s.carga) ||
        s.carga < 0 ||
        !obj(s.senales) ||
        Object.keys(s.senales).length > 24
      )
        throw Error('Muestras inválidas: usa segundos únicos crecientes, RPM y carga numéricas.');
      anterior = s.t;
      for (const v of Object.values(s.senales))
        if (!obj(v) || !real(v.valor) || !palabra(v.unidad))
          throw Error('Señal inválida: falta valor o unidad.');
    }
    return x;
  }
  function zona(e, x) {
    if (x < e[0] || x > e.at(-1)) return -1;
    for (let i = 1; i < e.length; i++) if (x < e[i] || i === e.length - 1) return i - 1;
    return -1;
  }
  function agrupar(s, m) {
    const g = new Map();
    for (const a of s) {
      const i = zona(m.rpm, a.rpm),
        j = zona(m.carga, a.carga),
        v = Object.hasOwn(a.senales, m.senal) ? a.senales[m.senal] : null;
      if (i < 0 || j < 0 || !v || v.unidad !== m.unidadSenal) continue;
      const k = i + ':' + j;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(v.valor);
    }
    return g;
  }
  function evaluar(a, b) {
    const id = ['vehiculo', 'centralita', 'firmware', 'unidadCarga'];
    const faltan = id.filter((k) => a[k] !== b[k]);
    if (faltan.length) throw Error('No comparable: no coinciden ' + faltan.join(', ') + '.');
    if (a.datos !== b.datos) throw Error('No se pueden mezclar datos reales y ficticios.');
    if (a.calibracion === b.calibracion)
      throw Error('Distingue las calibraciones de referencia y candidata.');
    const dif = condiciones.filter((k) => a.condiciones[k] !== b.condiciones[k]);
    const noAlertas = [a.estado, b.estado].every((x) => x === 'sin_alertas_registradas');
    const alerta = [a.estado, b.estado].includes('alerta');
    const soloTabla = dif.length || !noAlertas;
    const desc = (x) => ({
      calibracion: x.calibracion,
      origenTabla: x.origenTabla,
      origenRegistro: x.origenRegistro,
      estado: x.estado,
      condiciones: x.condiciones,
    });
    const salida = {
      formato: 'titan-evaluacion-mapas/1',
      datos: a.datos,
      vehiculo: a.vehiculo,
      centralita: a.centralita,
      firmware: a.firmware,
      unidadCarga: a.unidadCarga,
      referencia: desc(a),
      candidata: desc(b),
      condicionesDistintas: dif,
      estado: alerta
        ? 'Alerta registrada: no interpretar el efecto'
        : !noAlertas
          ? 'Alertas sin comprobar: solo cambios de tabla'
          : dif.length
            ? 'Condiciones distintas: solo cambios de tabla'
            : 'Comparación observacional',
      limite:
        'La coincidencia no demuestra causalidad, selección del mapa ni mejora de potencia, consumo o seguridad.',
      mapas: [],
    };
    for (const idMapa of new Set([...a.mapas, ...b.mapas].map((m) => m.id))) {
      const m = a.mapas.find((z) => z.id === idMapa),
        k = b.mapas.find((z) => z.id === idMapa);
      const base = { id: idMapa, tipo: tipos[(m || k).tipo] };
      if (
        !m ||
        !k ||
        ['tipo', 'definicion', 'unidad', 'senal', 'unidadSenal'].some((c) => m[c] !== k[c]) ||
        !eq(m.rpm, k.rpm) ||
        !eq(m.carga, k.carga)
      ) {
        salida.mapas.push({
          ...base,
          veredicto: 'No comparable: falta el mapa o difieren definición, señal, unidades o ejes.',
          siguientePaso: 'Revisar definiciones y unidades en las fuentes originales.',
        });
        continue;
      }
      const celdas = [];
      const afectadas = new Set();
      for (let i = 0; i < m.rpm.length; i++)
        for (let j = 0; j < m.carga.length; j++) {
          const d = k.valores[i][j] - m.valores[i][j];
          if (d === 0) continue;
          celdas.push({
            rpm: m.rpm[i],
            carga: m.carga[j],
            antes: m.valores[i][j],
            despues: k.valores[i][j],
            delta: n(d),
          });
          for (const u of [i - 1, i])
            for (const v of [j - 1, j])
              if (u >= 0 && v >= 0 && u < m.rpm.length - 1 && v < m.carga.length - 1)
                afectadas.add(u + ':' + v);
        }
      const zonas = [];
      if (!soloTabla && afectadas.size) {
        const aa = agrupar(a.muestras, m),
          bb = agrupar(b.muestras, k);
        for (const key of afectadas) {
          const [i, j] = key.split(':').map(Number),
            va = aa.get(key) || [],
            vb = bb.get(key) || [];
          const comparables = va.length >= 3 && vb.length >= 3;
          zonas.push({
            rpm: [m.rpm[i], m.rpm[i + 1]],
            carga: [m.carga[j], m.carga[j + 1]],
            nAntes: va.length,
            nDespues: vb.length,
            ...(comparables
              ? {
                  medianaAntes: n(med(va)),
                  medianaDespues: n(med(vb)),
                  delta: n(med(vb) - med(va)),
                }
              : {}),
          });
        }
      }
      const cobertura = zonas.filter((z) => Object.hasOwn(z, 'delta')).length;
      const algunaDiferencia = zonas.some((z) => Object.hasOwn(z, 'delta') && z.delta !== 0);
      salida.mapas.push({
        ...base,
        definicion: m.definicion,
        unidad: m.unidad,
        senal: m.senal,
        unidadSenal: m.unidadSenal,
        veredicto: !celdas.length
          ? 'Sin cambios en la tabla'
          : !cobertura
            ? 'Cambio de tabla sin evidencia comparable'
            : cobertura < afectadas.size
              ? algunaDiferencia
                ? 'Diferencia observada; cobertura parcial'
                : 'Sin diferencia de mediana en las zonas cubiertas; cobertura parcial'
              : algunaDiferencia
                ? 'Diferencia de señal cuantificada; no atribuida al mapa'
                : 'Sin diferencia de mediana en las zonas cubiertas; no prueba equivalencia',
        siguientePaso: alerta
          ? 'Resolver la alerta antes de valorar cambios.'
          : !celdas.length
            ? 'No hay cambios en esta tabla que validar.'
            : soloTabla
              ? 'Comprobar alertas y repetir en condiciones comparables.'
              : cobertura < afectadas.size
                ? 'Completar las señales y zonas sin cobertura.'
                : 'Repetir la captura en condiciones equivalentes y revisar cambios simultáneos antes de decidir.',
        cobertura,
        totalZonas: afectadas.size,
        celdas,
        zonas,
      });
    }
    return salida;
  }
  function guardarSesion(antes, despues) {
    evaluar(leer(antes), leer(despues));
    return JSON.stringify({ formato: 'titan-sesion-mapas/1', antes, despues });
  }
  function leerSesion(raw) {
    if (typeof raw !== 'string' || raw.length > 13 * max)
      throw Error('Tamaño de sesión no admitido.');
    let x;
    try {
      x = JSON.parse(raw);
    } catch {
      throw Error('La sesión guardada no contiene JSON válido.');
    }
    if (!obj(x) || x.formato !== 'titan-sesion-mapas/1')
      throw Error('No es una sesión guardada de TITÁN.');
    return [x.antes, x.despues];
  }
  return { leer, evaluar, guardarSesion, leerSesion };
})();
if (typeof module !== 'undefined') module.exports = Mapas;
