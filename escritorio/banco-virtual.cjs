'use strict';
/* Banco virtual: prueba cambios de mapa MS42 y MS43 en un modelo del motor, sin coche.
   Solo cálculo sobre copias en memoria: sin red, sin reloj y sin azar. No graba nada.
   Los límites de TITÁN salen de analisis-tiradas.cjs y siguiente-paso.cjs. Aquí avisan con una
   gravedad y elige el propietario. Nada de lo que aprende el modelo los mueve. */
const { createHash } = require('node:crypto');
const M = require('./mapas-dme.cjs');
const A = require('./analisis-tiradas.cjs');
const S = require('./siguiente-paso.cjs');
const { cv } = require('../paginas/virtual-dyno.js');

const { MapaError } = M;
const { LIMITES, media, redondear } = A;
const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  IGA91 = 'ip_iga_ron_91_pl_ivvt__n__maf',
  OPTIMO = 'ip_iga_optm_tco_2__n__maf',
  CURVA = 'ip_iga_dif_tqr__tqd_fac',
  EJE_CURVA = 'ldp_tqd_fac__iga_dif_tqr',
  PLENA_CARGA = 'ip_ti_fl__n';

/* Constantes del modelo. Las fórmulas vienen de fuentes secundarias;
   no se ha abierto el libro original. */
const MODELO = Object.freeze({
  gravedad: 9.80665, // m/s², valor normal.
  gasAire: 287.05, // J/(kg·K), gas ideal, aire seco.
  // Rozamiento en motores de 4 cilindros, bar. Según el buscador, la da el artículo
  // dergipark.org.tr/en/download/article-file/1989326; no se ha podido leer la ecuación en él.
  // Aquí se aplica a un seis cilindros: es una aproximación.
  rozamiento: [0.97, 0.15, 0.05],
  // Masa de lo que gira: 1,04 + 0,0025·desarrollo². swash17.github.io/SwashSim/ChapterMaxAccel.html,
  // que sigue a Mannering y Washburn (2019).
  inercia: [0.04, 0.0025],
  // Parte de par perdida por grado² de distancia al óptimo. Solo si el BIN no trae su curva. Criterio propio: no
  // se ha encontrado una fuente con el número.
  perdidaGrado2: 0.0004,
  dudaCurva: 0.3, // Error admitido en la curva del BIN. Criterio propio.
  dudaCurvaPropia: 0.5, // Error admitido en la curva de reserva. Criterio propio.
  dudaOptimo: 2, // ° de error admitido en el óptimo de BMW para este motor. Criterio propio.
  dudaAbsoluta: 0.05, // Masa, pendiente y viento sobre el par absoluto. Criterio propio.
  nmPorMg: [0.3, 0.65], // Fuera de aquí el rendimiento no es creíble: datos mal. Criterio propio.
  margenCarga: 0.1, // Cuánto se puede salir de la carga medida. Criterio propio.
  mejoraVersion: 0.05, // Un modelo nuevo tiene que fallar un 5 % menos. Criterio propio.
  aciertosParaEstrechar: 3, // seguidos. Criterio propio.
  ancho: [0.6, 3], // Cuánto puede estrecharse o ensancharse la incertidumbre. Criterio propio.
});
/* Valores que se suponen si la ficha del vehículo no los trae. Criterio propio: se avisa de cada uno. */
const SUPUESTOS = Object.freeze({
  cdA: 0.65, // m²
  crr: 0.012,
  rendimiento: 0.9, // del motor a la rueda
  rodaduraM: 1.95, // m por vuelta de rueda
  presionKpa: 101.3,
});
const RANGOS = {
  masaKg: [700, 3000],
  cdA: [0.3, 1.5],
  crr: [0.005, 0.03],
  rendimiento: [0.7, 1],
  rodaduraM: [1.5, 2.5],
  presionKpa: [70, 105],
  cilindradaCc: [1000, 6000],
};
const CILINDRADA = { 20: 1991, 22: 2171, 25: 2494, 28: 2793, 30: 2979 }; // cc, por el código del motor.
const ZONAS = [
  { id: 'bajos', rpm: [0, 2800] },
  { id: 'medios', rpm: [2800, 4500] },
  { id: 'altos', rpm: [4500, Infinity] },
];
const zonaDe = (rpm) => ZONAS.find((z) => rpm >= z.rpm[0] && rpm < z.rpm[1]).id;
const BANDA = 200; // mg de aire de cada zona de carga. Elección de TITÁN.
const claveZona = (rpm, carga) => zonaDe(rpm) + ' ' + Math.floor(carga / BANDA) * BANDA;

const sha256 = (x) => createHash('sha256').update(x).digest('hex');
const huellaDe = (x) => sha256(JSON.stringify(x));
const lista = (x) => (Array.isArray(x) ? x : x ? [x] : []);
const rms = (l) => Math.sqrt(media(l.map((x) => x * x)));
const desviacion = (l) => {
  const m = media(l);
  return l.length > 1 ? Math.sqrt(l.reduce((s, x) => s + (x - m) ** 2, 0) / (l.length - 1)) : 0;
};
const pct = (x) => redondear(x * 100, 2);
const abierto = (m, que) => {
  if (!m?.bytes || !m.familia) throw new MapaError(que + ': abre antes el archivo del mapa.');
  return m;
};

/* ---------- 1. Qué pide la centralita ---------- */
function sitio(eje, v) {
  if (v <= eje[0]) return [0, 0];
  for (let i = 1; i < eje.length; i++)
    if (v <= eje[i]) return [i - 1, (v - eje[i - 1]) / (eje[i] - eje[i - 1])];
  return [eje.length - 2, 1];
}
const creciente = (e) =>
  Array.isArray(e) &&
  e.length > 1 &&
  e.every((v, i) => typeof v === 'number' && Number.isFinite(v) && (!i || v > e[i - 1]));
const GRADOS = /^°(\s*(CRK|KW))?$/i,
  VUELTAS = /^(1\/min|rpm)$/i,
  MILIGRAMOS = /^mg/i;
/* Cada tabla se usa solo si está en el BIN y la definición dice sus unidades. Si no, se apunta. */
function lectorDe(m, def) {
  if (!def?.xdf?.tablas) throw new MapaError('Faltan las definiciones de este mapa.');
  const vista = M.crearTrabajo(m, def).original,
    usadas = new Set(),
    faltan = new Map();
  const no = (n, motivo) => (faltan.set(n, motivo), null);
  function tabla2(n) {
    const r = vista.leer(n);
    if (!r) return no(n, 'No está en la definición o no cabe en el archivo.');
    if (!GRADOS.test(r.t.unidad)) return no(n, 'La definición no dice que vaya en grados.');
    if (!creciente(r.y?.valores) || !creciente(r.x?.valores)) return no(n, 'Sus ejes no sirven.');
    if (!VUELTAS.test(r.y.unidad) || !MILIGRAMOS.test(r.x.unidad))
      return no(n, 'La definición no confirma que sus ejes sean vueltas y mg de aire.');
    usadas.add(n);
    const de = (rpm, carga) => {
      const [i, a] = sitio(r.y.valores, rpm),
        [j, b] = sitio(r.x.valores, carga),
        { z } = r;
      return (
        (z[i][j] * (1 - b) + z[i][j + 1] * b) * (1 - a) +
        (z[i + 1][j] * (1 - b) + z[i + 1][j + 1] * b) * a
      );
    };
    return { de, rpm: r.y.valores, aire: r.x.valores, z: r.z, paso: Math.abs(r.t.a) };
  }
  function linea(n) {
    const r = vista.linea(n);
    if (!r) return no(n, 'No está en la definición o no cabe en el archivo.');
    const eje = r.t.filas > 1 ? r.y : r.x;
    if (!GRADOS.test(r.t.unidad)) return no(n, 'La definición no dice que vaya en grados.');
    if (!creciente(eje?.valores) || !VUELTAS.test(eje.unidad))
      return no(n, 'La definición no confirma su eje de vueltas.');
    usadas.add(n);
    return (rpm) => {
      const [i, a] = sitio(eje.valores, rpm);
      return r.valores[i] * (1 - a) + r.valores[i + 1] * a;
    };
  }
  return { vista, tabla2, linea, no, usadas, faltan };
}
const minimoDe = (vista, re, def) => {
  const v = [...def.xdf.tablas.values()]
    .filter((t) => re.test(t.nombre) && VUELTAS.test(t.unidad))
    .flatMap((t) => vista.leer(t.nombre)?.z.flat() ?? []);
  return v.length ? Math.min(...v) : null;
};
/* La curva con la que la centralita calcula cuánto par queda al retrasar el encendido. */
function curvaEncendido(lector) {
  const { vista, no, usadas } = lector,
    g = vista.leer(CURVA),
    e = vista.leer(EJE_CURVA);
  if (g && e) {
    const partes = e.z.flat(),
      puntos = g.z
        .flat()
        .map((x, i) => [Math.abs(x), partes[i]])
        .sort((a, b) => a[0] - b[0]);
    const vale =
      GRADOS.test(g.t.unidad) &&
      puntos.length === partes.length &&
      puntos.length > 2 &&
      puntos[0][0] <= 1 &&
      Math.abs(puntos[0][1] - 1) <= 0.05 &&
      puntos.every(
        ([x, q], i) =>
          q > 0 && q <= 1.05 && (!i || (x > puntos[i - 1][0] && q <= puntos[i - 1][1] + 1e-9)),
      );
    if (vale) {
      usadas.add(CURVA);
      const grados = puntos.map((p) => p[0]),
        tope = grados.at(-1);
      return {
        origen: 'BIN',
        fuente: CURVA + ', tabla de la propia centralita',
        duda: MODELO.dudaCurva,
        tope,
        perdida(d) {
          const [i, a] = sitio(grados, Math.abs(d));
          return 1 - (puntos[i][1] * (1 - a) + puntos[i + 1][1] * a) / puntos[0][1];
        },
      };
    }
  }
  no(CURVA, g ? 'No tiene la forma esperada o no trae unidades.' : 'No está en la definición.');
  return {
    origen: 'criterio propio',
    fuente: 'Parábola de reserva de TITÁN, sin contrastar con una fuente',
    duda: MODELO.dudaCurvaPropia,
    tope: 30,
    perdida: (d) => MODELO.perdidaGrado2 * d * d,
  };
}
const puntosDe = ({ punto, tirada }) => {
  if (punto) return lista(punto).map((p) => ({ aFondo: true, ...p }));
  if (!Array.isArray(tirada?.franjas)) throw new MapaError('Indica un punto o una tirada.');
  return tirada.franjas
    .filter((f) => f.carga > 0)
    .map((f) => ({ rpm: (f.desde + f.hasta) / 2, carga: f.carga, aFondo: true }));
};
function evaluarMapa({ mapa, def, punto, tirada }) {
  const m = abierto(mapa, 'Mapa'),
    L = lectorDe(m, def),
    puntos = puntosDe({ punto, tirada });
  if (puntos.some((p) => !(p.rpm > 0 && p.rpm < 9000 && p.carga > 0 && p.carga < 2000)))
    throw new MapaError('Cada punto lleva rpm y carga en mg por carrera.');
  const avance = L.tabla2(IGA98),
    optimo = L.tabla2(OPTIMO),
    proteccion = L.tabla2(IGA91);
  const aFondo = puntos.some((p) => p.aFondo),
    aMedio = puntos.some((p) => !p.aFondo);
  const cam = (lado) => ({
    fondo: aFondo ? L.linea('ip_cam_sp_tco_2_' + lado + '_fl__n') : null,
    medio: aMedio ? L.tabla2('ip_cam_sp_tco_2_' + lado + '_pl__n__maf_iv') : null,
  });
  const admision = cam('in'),
    escape = cam('ex');
  const corteSuave = minimoDe(L.vista, /^id_n_max_(mt|at)__/, def),
    corteDuro = minimoDe(L.vista, /^id_n_max_max_(mt|at)__/, def);
  if (corteSuave === null) L.no('id_n_max_mt__*', 'No hay corte de vueltas con unidades claras.');
  L.no(
    PLENA_CARGA,
    L.vista.leer(PLENA_CARGA)
      ? 'Está, pero no consta con seguridad cómo se suma su valor. No se usa para dar cifras.'
      : 'No está en la definición.',
  );
  const r1 = (v) => (v === undefined || v === null ? null : redondear(v, 2));
  return {
    mapa: m.sha256,
    familia: m.familia,
    puntos: puntos.map((p) => {
      const a = avance?.de(p.rpm, p.carga) ?? null,
        o = optimo?.de(p.rpm, p.carga) ?? null,
        arbol = (c) => (p.aFondo ? c.fondo?.(p.rpm) : c.medio?.de(p.rpm, p.carga));
      return {
        rpm: p.rpm,
        carga: p.carga,
        aFondo: p.aFondo,
        avance98: r1(a),
        optimo: r1(o),
        hastaOptimo: a === null || o === null ? null : r1(o - a),
        proteccion91: r1(proteccion?.de(p.rpm, p.carga)),
        vanosAdmision: r1(arbol(admision)),
        vanosEscape: r1(arbol(escape)),
        fueraDeEje:
          !!avance &&
          (p.rpm < avance.rpm[0] ||
            p.rpm > avance.rpm.at(-1) ||
            p.carga < avance.aire[0] ||
            p.carga > avance.aire.at(-1)),
        cortado: corteSuave === null ? null : p.rpm >= corteSuave,
      };
    }),
    cortes: { suave: r1(corteSuave), duro: r1(corteDuro) },
    tablas: {
      usadas: [...L.usadas],
      noUsadas: [...L.faltan].map(([tabla, motivo]) => ({ tabla, motivo })),
    },
    avisos: [
      'Es lo que piden las tablas. El avance real cambia además con el picado, las temperaturas y el par pedido.',
    ],
  };
}

/* ---------- 2. Modelo del motor ---------- */
const CONFIGURACION = [
  'motor',
  'familia',
  'piezas',
  'cambio',
  'gasolina',
  'caudalimetro',
  'inyectores',
];
const configuracion = (f) => huellaDe(CONFIGURACION.map((k) => f?.[k] ?? null));
function fisicaDe(ficha, vehiculo) {
  const v = { ...SUPUESTOS, ...vehiculo },
    avisos = [];
  for (const k of Object.keys(SUPUESTOS))
    if (vehiculo?.[k] === undefined) avisos.push('Se supone ' + k + ' = ' + SUPUESTOS[k] + '.');
  v.cilindradaCc ??= CILINDRADA[/B(\d\d)/.exec(ficha?.motor ?? '')?.[1]];
  for (const [k, [a, z]] of Object.entries(RANGOS))
    if (v[k] !== undefined && !(v[k] >= a && v[k] <= z))
      throw new MapaError('Vehículo: ' + k + ' va entre ' + a + ' y ' + z + '.');
  const { masaKg, cdA, crr, rendimiento, rodaduraM, presionKpa, cilindradaCc } = v;
  return {
    datos:
      masaKg && cilindradaCc
        ? { masaKg, cdA, crr, rendimiento, rodaduraM, presionKpa, cilindradaCc }
        : null,
    motivo: !masaKg
      ? 'Falta la masa del coche con conductor.'
      : 'No sé la cilindrada de este motor.',
    avisos,
  };
}
/* Par que se comen rozamiento y bombeo: pme (bar) × cilindrada / 4π. */
function parRozamiento(f, rpm) {
  const n = rpm / 1000,
    [a, b, c] = MODELO.rozamiento;
  return ((a + b * n + c * n * n) * 1e5 * f.cilindradaCc * 1e-6) / (4 * Math.PI);
}
/* Par del motor con lo que acelera el coche. «relacion» son rpm por km/h, medidas en la tirada. */
function parMedido(f, { rpm, rpmPorSegundo, relacion, exterior }) {
  const v = rpm / relacion / 3.6,
    a = rpmPorSegundo / relacion / 3.6,
    // rpm del motor por cada rpm de la rueda.
    total = relacion * f.rodaduraM * 0.06,
    masa = f.masaKg * (1 + MODELO.inercia[0] + MODELO.inercia[1] * total ** 2),
    aire = (f.presionKpa * 1000) / (MODELO.gasAire * ((exterior ?? 20) + 273.15)),
    fuerza = masa * a + 0.5 * aire * f.cdA * v * v + f.crr * f.masaKg * MODELO.gravedad;
  return (fuerza * v) / f.rendimiento / ((rpm * 2 * Math.PI) / 60);
}
/* Una fila por franja de cada tirada buena, sin repetir grabaciones. */
function filasDe(pruebas, fisica) {
  const vistas = new Set(),
    filas = [];
  for (const p of pruebas)
    for (const t of p.analisis.tiradas) {
      if (!t.valida || !(t.relacion > 0) || vistas.has(t.inicio)) continue;
      vistas.add(t.inicio);
      for (const f of t.franjas) {
        if (!(f.rpmPorSegundo > 0) || !(f.carga > 0)) continue;
        const rpm = (f.desde + f.hasta) / 2,
          par = parMedido(fisica, {
            rpm,
            rpmPorSegundo: f.rpmPorSegundo,
            relacion: t.relacion,
            exterior: p.condiciones?.temperaturaExterior,
          });
        filas.push({
          tirada: t.inicio,
          mapa: p.mapa.sha256,
          desde: f.desde,
          hasta: f.hasta,
          rpm,
          carga: f.carga,
          avance: f.avance > -30 && f.avance < 60 ? f.avance : null,
          par,
          indicado: par + parRozamiento(fisica, rpm),
        });
      }
    }
  return filas;
}
const base3 = (rpm) => {
  const x = (rpm - 4000) / 1000;
  return [1, x, x * x];
};
const nmPorMg = (k, rpm) => base3(rpm).reduce((s, b, i) => s + b * k[i], 0);
/* Mínimos cuadrados de tres parámetros: par indicado = carga × rendimiento × (k0 + k1·x + k2·x²). */
function ajustar(filas) {
  const a = [0, 1, 2].map(() => [0, 0, 0, 0]);
  for (const f of filas) {
    const x = base3(f.rpm).map((b) => b * f.carga * f.eta);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) a[i][j] += x[i] * x[j];
      a[i][3] += x[i] * f.indicado;
    }
  }
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    if (Math.abs(a[i][i]) < 1e-9) return null;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const q = a[r][i] / a[i][i];
      for (let c = i; c < 4; c++) a[r][c] -= q * a[i][c];
    }
  }
  return a.map((f, i) => f[3] / f[i]);
}
const parDe = (k, fisica, rpm, carga, eta) =>
  nmPorMg(k, rpm) * carga * eta - parRozamiento(fisica, rpm);
const errorDe = (k, fisica, f) => parDe(k, fisica, f.rpm, f.carga, f.eta) / f.par - 1;
const utiles = (ficha, pruebas) => {
  const c = configuracion(ficha);
  return lista(pruebas).filter(
    (p) =>
      p?.origen === 'REAL' &&
      p.cuenta &&
      configuracion(p.configuracion) === c &&
      !A.sinReaprender(p),
  );
};
/* Pone a cada fila su avance y lo que rinde. Sin avance medido vale el pedido, si se sabe el mapa. */
function conRendimiento(filas, { def, mapa, mapas }) {
  const lectores = new Map(
    [mapa, ...lista(mapas)].map((m) => [m.sha256, lectorDe(abierto(m, 'Mapa'), def).tabla2(IGA98)]),
  );
  const L = lectorDe(mapa, def),
    optimo = L.tabla2(OPTIMO),
    curva = curvaEncendido(L);
  if (!optimo) return [];
  return filas.flatMap((f) => {
    const pedido = lectores.get(f.mapa)?.de(f.rpm, f.carga) ?? null,
      avance = f.avance ?? pedido;
    if (avance === null) return [];
    const d = optimo.de(f.rpm, f.carga) - avance;
    if (Math.abs(d) > curva.tope) return [];
    return [
      {
        ...f,
        eta: 1 - curva.perdida(d),
        desvio: f.avance !== null && pedido !== null ? f.avance - pedido : null,
      },
    ];
  });
}
function calibrarModelo({
  ficha,
  vehiculo,
  pruebas,
  mapa,
  def,
  mapas = [],
  historial = [],
  excluir = [],
}) {
  abierto(mapa, 'Mapa');
  const fisica = fisicaDe(ficha, vehiculo ?? ficha?.vehiculo),
    fuera = new Set(excluir),
    motivos = [],
    buenas = utiles(ficha, pruebas);
  if (!fisica.datos) motivos.push(fisica.motivo);
  if (ficha?.caudalimetro === 'm54b30' && !ficha.curvaCaudalimetro)
    motivos.push('El mapa no lleva la curva del caudalímetro montado: la carga medida no vale.');
  // Sin masa se puede saber la carga de cada franja, pero no el par.
  const brutas = filasDe(
    buenas,
    fisica.datos ?? { ...SUPUESTOS, masaKg: 1500, cilindradaCc: 2494 },
  );
  const filas = conRendimiento(
    brutas.filter((f) => !fuera.has(f.tirada)),
    { def, mapa, mapas },
  );
  const tiradas = [...new Set(filas.map((f) => f.tirada))].sort(),
    grupos = [...new Set(filas.map((f) => f.desde))].sort((a, b) => a - b);
  if (tiradas.length < LIMITES.tiradasReferencia)
    motivos.push(
      'Hay ' +
        tiradas.length +
        ' tiradas reales que sirvan. Hacen falta ' +
        LIMITES.tiradasReferencia +
        ', con carga, velocidad y el mapa conocido.',
    );
  if (grupos.length < LIMITES.franjasComunes) motivos.push('Las tiradas cubren pocas vueltas.');
  let k = null,
    validacion = null;
  const fallos = new Map();
  if (!motivos.length) {
    k = ajustar(filas);
    // Cada tirada se predice con un ajuste que no la ha visto.
    for (const t of tiradas) {
      const sin = k && ajustar(filas.filter((f) => f.tirada !== t));
      if (!sin) {
        k = null;
        break;
      }
      for (const f of filas.filter((x) => x.tirada === t))
        fallos.set(f.desde, [...(fallos.get(f.desde) ?? []), errorDe(sin, fisica.datos, f)]);
    }
    if (!k) motivos.push('Con estas tiradas no se puede separar el efecto de las vueltas.');
    else {
      const error = rms([...fallos.values()].flat());
      validacion = {
        metodo: 'cada tirada fuera por turno',
        tiradas: tiradas.length,
        error: pct(error),
      };
      if (error > LIMITES.ruidoMaximo)
        motivos.push('En las tiradas que no ha visto falla un ' + pct(error) + ' %. Es demasiado.');
      const [a, z] = MODELO.nmPorMg;
      if (grupos.some((d) => !(nmPorMg(k, d + 250) >= a && nmPorMg(k, d + 250) <= z)))
        motivos.push('El par por mg de aire no es creíble: revisa masa, carga y velocidad.');
    }
  }
  const calibrado = !motivos.length,
    error = validacion ? validacion.error / 100 : null;
  const franjas = grupos.map((desde) => {
    const l = filas.filter((f) => f.desde === desde),
      cargas = l.map((f) => f.carga),
      desvios = l.map((f) => f.desvio).filter((x) => x !== null),
      e = fallos.get(desde);
    return {
      desde,
      hasta: l[0].hasta,
      rpm: l[0].rpm,
      carga: redondear(media(cargas), 1),
      cargas: [Math.min(...cargas), Math.max(...cargas)],
      desvioAvance: desvios.length ? redondear(media(desvios), 2) : null,
      tiradas: l.length,
      error: e ? pct(rms(e)) : null,
      sesgo: e ? pct(media(e)) : null,
    };
  });
  const modelo = {
    formato: 'titan-banco-virtual-modelo/1',
    estado: calibrado ? 'calibrado' : 'sin calibrar',
    calidad: !calibrado ? null : error <= LIMITES.diferenciaMinima ? 'buena' : 'aceptable',
    motivos,
    familia: mapa.familia,
    configuracion: configuracion(ficha),
    fisica: fisica.datos,
    parametros: calibrado ? { nmPorMg: k } : null,
    validacion,
    franjas,
    usadas: tiradas,
    reservadas: [],
  };
  return {
    ...modelo,
    version: huellaDe(modelo).slice(0, 16),
    correcciones: aprenderDe(historial, modelo.configuracion),
    avisos: [
      ...fisica.avisos,
      'El par absoluto depende de la masa, la pendiente y el viento: súmale un ' +
        MODELO.dudaAbsoluta * 100 +
        ' % de duda.',
      ...(calibrado ? [] : ['Sin calibrar: solo se dan tendencias, nunca CV ni Nm.']),
    ],
  };
}

/* ---------- Lo aprendido de las predicciones contrastadas ---------- */
const sellado = (x) => {
  const { huella, ...resto } = x ?? {};
  return typeof huella === 'string' && huellaDe(resto) === huella;
};
/* Los aciertos y fallos por tipo de cambio y zona de vueltas y carga. */
function resumenHistorial(historial = [], config = null) {
  const vistas = new Set(),
    zonas = new Map();
  const validos = lista(historial)
    .filter((c) => sellado(c) && (config === null || c.configuracion === config))
    .sort((a, b) => a.medida.localeCompare(b.medida) || a.huella.localeCompare(b.huella));
  for (const c of validos) {
    // La misma predicción cuenta una sola vez, aunque se contraste varias.
    if (vistas.has(c.prediccion)) continue;
    vistas.add(c.prediccion);
    for (const z of c.zonas) {
      if (!['acierto', 'compatible', 'fallo'].includes(z.resultado)) continue;
      const k = c.tipo + ' ' + z.zona;
      zonas.set(k, [...(zonas.get(k) ?? []), z]);
    }
  }
  return [...zonas].map(([clave, l]) => {
    const claros = l.filter((z) => z.resultado !== 'compatible'),
      ultimo = claros.findLastIndex((z) => z.resultado === 'fallo');
    return {
      clave,
      tipo: clave.slice(0, clave.indexOf(' ')),
      zona: clave.slice(clave.indexOf(' ') + 1),
      aciertos: claros.filter((z) => z.resultado === 'acierto').length,
      fallos: claros.filter((z) => z.resultado === 'fallo').length,
      compatibles: l.length - claros.length,
      racha: claros.length - 1 - ultimo,
      sesgo: claros.length ? pct(media(claros.map((z) => z.error / 100))) : null,
      error: claros.length ? pct(rms(claros.map((z) => z.error / 100))) : null,
      claros,
    };
  });
}
/* Sesgo por grado e incertidumbre de cada zona. El sesgo se corrige solo si, dejando fuera cada
   contraste, corregir habría fallado menos que no corregir. */
function aprenderDe(historial, config) {
  return resumenHistorial(historial, config).map(({ claros, clave, aciertos, fallos, racha }) => {
    const e = claros
      .filter((z) => Math.abs(z.grados) > 0.1)
      .map((z) => ({ porGrado: z.errorBase / z.grados }));
    const sesgo = (l) => (l.length / (l.length + 2)) * media(l.map((x) => x.porGrado));
    let porGrado = 0;
    if (e.length >= 3) {
      const con = rms(e.map((x) => x.porGrado - sesgo(e.filter((y) => y !== x))));
      if (con < rms(e.map((x) => x.porGrado))) porGrado = sesgo(e);
    }
    const [a, z] = MODELO.ancho,
      extra = Math.max(0, racha - MODELO.aciertosParaEstrechar + 1);
    return {
      clave,
      aciertos,
      fallos,
      sesgoPorGrado: redondear(porGrado, 4),
      ancho: redondear(Math.min(z, Math.max(a, 1 + 0.5 * fallos - 0.1 * extra)), 2),
    };
  });
}
/* Rehace el modelo con pruebas nuevas. Solo sustituye al anterior si falla menos en tiradas que
   ninguno de los dos ha usado. Los fallos ensanchan la incertidumbre aunque se quede el anterior. */
function actualizarModelo({ anterior, ...datos }) {
  const { ficha, pruebas, mapa, def, mapas = [], historial = [] } = datos;
  const entero = (porque) => ({
    modelo: calibrarModelo(datos),
    sustituido: true,
    porque,
    comparacion: null,
  });
  if (anterior?.estado !== 'calibrado') return entero('No había un modelo calibrado antes.');
  if (anterior.configuracion !== configuracion(ficha))
    return entero('El coche lleva otras piezas o gasolina: el modelo anterior ya no vale.');
  const queda = (porque, comparacion = null) => {
    const nuevas = aprenderDe(historial, anterior.configuracion),
      de = (l, k) => l.find((c) => c.clave === k);
    const claves = new Set([...anterior.correcciones, ...nuevas].map((c) => c.clave));
    return {
      modelo: {
        ...anterior,
        correcciones: [...claves].map((k) => {
          const a = de(anterior.correcciones, k),
            n = de(nuevas, k);
          return {
            clave: k,
            aciertos: n?.aciertos ?? a.aciertos,
            fallos: n?.fallos ?? a.fallos,
            sesgoPorGrado: a?.sesgoPorGrado ?? 0,
            ancho: Math.max(a?.ancho ?? 1, n?.ancho ?? 1),
          };
        }),
      },
      sustituido: false,
      porque,
      comparacion,
    };
  };
  const vistas = new Set([...anterior.usadas, ...anterior.reservadas]),
    filas = conRendimiento(filasDe(utiles(ficha, pruebas), anterior.fisica), { def, mapa, mapas }),
    libres = [...new Set(filas.map((f) => f.tirada))].filter((t) => !vistas.has(t)).sort();
  if (libres.length < LIMITES.tiradasMinimas)
    return queda(
      'Hay ' +
        libres.length +
        ' tiradas nuevas y hacen falta ' +
        LIMITES.tiradasMinimas +
        ' para comparar. Se queda el modelo anterior.',
    );
  const reserva = libres.slice(-LIMITES.tiradasMinimas),
    nuevo = calibrarModelo({ ...datos, excluir: reserva });
  if (nuevo.estado !== 'calibrado')
    return queda(
      'El modelo nuevo no sale calibrado. ' + nuevo.motivos.join(' ') + ' Se queda el anterior.',
    );
  // Cada modelo se juzga con su propia física: si cambió la masa, cambia también el par medido.
  const fallo = (m) =>
    rms(
      conRendimiento(filasDe(utiles(ficha, pruebas), m.fisica), { def, mapa, mapas })
        .filter((f) => reserva.includes(f.tirada))
        .map((f) => errorDe(m.parametros.nmPorMg, m.fisica, f)),
    );
  const antes = fallo(anterior),
    ahora = fallo(nuevo),
    comparacion = { tiradas: reserva, anterior: pct(antes), nuevo: pct(ahora) };
  const cifras = pct(ahora) + ' % frente a ' + pct(antes) + ' %';
  if (!(ahora < antes * (1 - MODELO.mejoraVersion)))
    return queda(
      'El modelo nuevo no predice mejor las tiradas reservadas: ' +
        cifras +
        '. Se queda el anterior.',
      comparacion,
    );
  return {
    modelo: { ...nuevo, reservadas: reserva },
    sustituido: true,
    porque: 'El modelo nuevo falla menos en las tiradas reservadas: ' + cifras + '.',
    comparacion,
  };
}

/* ---------- 3. Simular ---------- */
/* Lo que solo actúa al soltar, al abrir gas o en el límite de velocidad: no mueve el par a fondo. */
const NO_A_FONDO =
  /^(ip_tps_sp_pvs|c_pvs_cor_|id_tps_req_ltc|lc_dhp_ltc|c_conf_n_hys_puc|c_tco_min_aj$|ip_t_puc_|c_t_puc_|ip_n_min_(accin_)?puc|ip_iga_(pu|puc|accin_puc)__|c_n_min_vs_max$)/;
const TIPOS = [
  [
    /^ip_cam_|^c_cam_/,
    'vanos',
    'Mover los árboles cambia el aire que entra, y eso no se ha medido.',
  ],
  [/^id_vim_/, 'disa', 'La DISA cambia el aire que entra, y eso no se ha medido.'],
  [/^ip_ti_|^id_maf_tab/, 'mezcla', 'El modelo no sabe qué mezcla sale con este cambio.'],
  [/n_max/, 'limites', 'Un corte de vueltas no se puede valorar aquí.'],
];
/* Sumas de control: cambian siempre que cambia el mapa. */
const sumasDe = (m) => [
  [m.inicio + M.CAL[m.familia].crc, 2],
  ...(m.familia === 'MS43' ? [[m.inicio + 0x2ffc, 4]] : []),
  ...(m.familia === 'MS43' && m.completo
    ? [
        [0x6fdae, 4],
        [0x6fde0, 2],
      ]
    : []),
];
function cambiosEntre(a, b, def) {
  const distinto = new Set();
  for (let i = 0; i < a.bytes.length; i++) if (a.bytes[i] !== b.bytes[i]) distinto.add(i);
  for (const [at, n] of sumasDe(a)) for (let i = at; i < at + n; i++) distinto.delete(i);
  const conocida = (n) => n === IGA98 || NO_A_FONDO.test(n),
    tablas = [];
  // Primero lo que se entiende: dos nombres pueden apuntar a los mismos bytes.
  const orden = [...def.xdf.tablas.values()].sort(
    (x, y) => conocida(y.nombre) - conocida(x.nombre),
  );
  for (const t of orden) {
    if (!distinto.size) break;
    const at = a.inicio + t.dir + def.xdf.base - M.CAL[a.familia].inicio;
    let toca = false;
    for (let i = at; i < at + t.filas * t.columnas * t.bytes; i++)
      if (distinto.delete(i)) toca = true;
    if (toca) tablas.push(t.nombre);
  }
  const ajenas = tablas.filter((n) => !conocida(n)),
    impide = ajenas.map((tabla) => ({
      tabla,
      motivo:
        TIPOS.find(([re]) => re.test(tabla))?.[2] ?? 'El modelo no conoce el efecto de esta tabla.',
    }));
  if (distinto.size)
    impide.push({ tabla: null, motivo: 'Hay cambios fuera de las tablas conocidas.' });
  const tipos = new Set([
    ...(tablas.includes(IGA98) ? ['avance'] : []),
    ...ajenas.map((n) => TIPOS.find(([re]) => re.test(n))?.[1] ?? 'otros'),
    ...(distinto.size ? ['otros'] : []),
  ]);
  if (!tipos.size && tablas.length) tipos.add('respuesta');
  return { tablas, impide, tipo: tipos.size > 1 ? 'varios' : ([...tipos][0] ?? 'ninguno') };
}
function simular({ modelo, mapaA, mapaB, def, puntos }) {
  const a = abierto(mapaA, 'Mapa A'),
    b = abierto(mapaB, 'Mapa B');
  if (
    a.familia !== b.familia ||
    a.version !== b.version ||
    a.bytes.length !== b.bytes.length ||
    a.inicio !== b.inicio
  )
    throw new MapaError('Los dos mapas tienen que ser de la misma centralita, versión y tamaño.');
  if (modelo?.familia && modelo.familia !== a.familia)
    throw new MapaError('El modelo es de otra centralita.');
  const { tablas, impide, tipo } = cambiosEntre(a, b, def),
    L = lectorDe(a, def),
    antes = L.tabla2(IGA98),
    despues = lectorDe(b, def).tabla2(IGA98),
    // El óptimo es del motor, no del mapa: siempre el de partida.
    optimo = L.tabla2(OPTIMO),
    curva = curvaEncendido(L),
    calibrado = modelo?.estado === 'calibrado',
    pedidos = puntos ? lista(puntos) : (modelo?.franjas ?? []);
  const franjas = pedidos.map((p) => {
    const fila = { desde: p.desde ?? p.rpm, hasta: p.hasta ?? p.rpm, rpm: p.rpm, carga: p.carga };
    const no = (motivo) => ({ ...fila, estimable: false, motivo, relativo: null });
    if (impide.length) return no('No se puede estimar. ' + impide[0].motivo);
    if (!antes || !despues || !optimo)
      return no('No se puede estimar: faltan las tablas de encendido o sus unidades.');
    const conocida = modelo?.franjas?.find((f) => p.rpm >= f.desde && p.rpm < f.hasta),
      desvio = conocida?.desvioAvance ?? 0,
      opt = optimo.de(p.rpm, p.carga),
      avA = antes.de(p.rpm, p.carga) + desvio,
      avB = despues.de(p.rpm, p.carga) + desvio,
      grados = avB - avA;
    if (Math.max(Math.abs(opt - avA), Math.abs(opt - avB)) + MODELO.dudaOptimo > curva.tope)
      return no('No se puede estimar: el avance queda fuera de la curva de encendido.');
    const eta = (av, corre, escala) => 1 - escala * curva.perdida(opt + corre - av),
      gana = (corre, escala) => eta(avB, corre, escala) / eta(avA, corre, escala) - 1,
      base = gana(0, 1);
    let duda = 0;
    for (const c of [-MODELO.dudaOptimo, 0, MODELO.dudaOptimo])
      for (const e of [1 - curva.duda, 1, 1 + curva.duda])
        duda = Math.max(duda, Math.abs(gana(c, e) - base));
    const cor = modelo?.correcciones?.find(
        (x) => x.clave === 'avance ' + claveZona(p.rpm, p.carga),
      ),
      sesgo = (cor?.sesgoPorGrado ?? 0) * grados,
      ganancia = base + sesgo,
      incertidumbre = duda * (cor?.ancho ?? 1);
    const dentro =
      conocida &&
      p.carga >= conocida.cargas[0] * (1 - MODELO.margenCarga) &&
      p.carga <= conocida.cargas[1] * (1 + MODELO.margenCarga);
    let absoluto = {};
    if (calibrado && dentro) {
      const f = modelo.fisica,
        par = parDe(modelo.parametros.nmPorMg, f, p.rpm, p.carga, eta(avA, 0, 1)),
        // Lo que cambia es el par indicado; el rozamiento es el mismo.
        indicado = par + parRozamiento(f, p.rpm),
        e = Math.hypot(conocida.error / 100, MODELO.dudaAbsoluta);
      absoluto = {
        parNm: { a: par, b: par + indicado * ganancia, duda: par * e },
        diferenciaNm: indicado * ganancia,
        dudaNm: Math.abs(indicado) * incertidumbre,
      };
      absoluto.cv = {
        a: cv(par, p.rpm),
        b: cv(absoluto.parNm.b, p.rpm),
        diferencia: cv(absoluto.diferenciaNm, p.rpm),
        duda: cv(absoluto.dudaNm, p.rpm),
      };
      const corto = (o) =>
        Object.fromEntries(
          Object.entries(o).map(([k, v]) => [
            k,
            typeof v === 'number' ? redondear(v, 2) : corto(v),
          ]),
        );
      absoluto = corto(absoluto);
    }
    return {
      ...fila,
      estimable: true,
      avance: {
        a: redondear(avA),
        b: redondear(avB),
        optimo: redondear(opt),
        cambio: redondear(grados),
      },
      relativo: {
        ganancia: pct(ganancia),
        incertidumbre: pct(incertidumbre),
        sinCorregir: pct(base),
        minimo: pct(ganancia - incertidumbre),
        maximo: pct(ganancia + incertidumbre),
      },
      ...absoluto,
      motivo:
        Math.abs(grados) < 1e-6
          ? 'El avance no cambia aquí.'
          : avB > opt + 1e-6
            ? 'Pasa del óptimo de BMW: no da más par y acerca el picado.'
            : (grados > 0 ? 'Se acerca al' : 'Se aleja del') +
              ' óptimo de par: de ' +
              A.numero(opt - avA) +
              '° a ' +
              A.numero(opt - avB) +
              '°.',
    };
  });
  const buenas = franjas.filter((f) => f.estimable);
  return {
    formato: 'titan-banco-virtual-simulacion/1',
    estado: calibrado ? 'calibrado' : 'sin calibrar',
    mapaA: a.sha256,
    mapaB: b.sha256,
    modelo: modelo?.version ?? null,
    tipo,
    tablas,
    estimable: buenas.length > 0,
    noSePuedeEstimar: impide,
    franjas,
    resumen: buenas.length
      ? {
          ganancia: redondear(media(buenas.map((f) => f.relativo.ganancia)), 2),
          incertidumbre: redondear(media(buenas.map((f) => f.relativo.incertidumbre)), 2),
        }
      : null,
    curvaEncendido: { origen: curva.origen, fuente: curva.fuente },
    avisos: [
      ...(franjas.length ? [] : ['No hay ninguna carga medida: graba tiradas o indica puntos.']),
      ...(calibrado
        ? []
        : ['Sin calibrar: es una tendencia en tanto por ciento, no caballos ni par.']),
      ...(buenas.some((f) => Math.abs(f.avance.cambio) > 1e-6)
        ? ['El modelo no sabe si el motor pica. Eso solo lo dice la medida.']
        : []),
    ],
  };
}

/* ---------- 4. Congelar y contrastar ---------- */
/* Deja la predicción cerrada antes de la prueba. La huella descubre un retoque; quien la guarde
   tiene que hacerlo en un archivo que solo se añade, como los de Aprendizaje. */
function congelarPrediccion({ simulacion, modelo, fecha, evidencia = null }) {
  if (simulacion?.formato !== 'titan-banco-virtual-simulacion/1' || !simulacion.estimable)
    throw new MapaError('Esa simulación no predice nada que se pueda contrastar.');
  if (simulacion.modelo !== modelo?.version)
    throw new MapaError('La simulación no es de este modelo.');
  if (!Number.isFinite(Date.parse(fecha))) throw new MapaError('Falta la fecha de la predicción.');
  const p = {
    formato: 'titan-banco-virtual-prediccion/1',
    fecha: new Date(fecha).toISOString(),
    mapaA: simulacion.mapaA,
    mapaB: simulacion.mapaB,
    modelo: modelo.version,
    correcciones: huellaDe(modelo.correcciones),
    configuracion: modelo.configuracion,
    fisica: modelo.fisica,
    tipo: simulacion.tipo,
    // Informe del emulador externo, si lo hay: acompaña, pero no cambia ninguna cifra.
    evidencia,
    franjas: simulacion.franjas
      .filter((f) => f.estimable)
      .map((f) => ({
        desde: f.desde,
        hasta: f.hasta,
        rpm: f.rpm,
        carga: f.carga,
        grados: f.avance.cambio,
        ...f.relativo,
      })),
  };
  // Pasar por JSON deja la misma huella antes y después de guardarla.
  const limpio = JSON.parse(JSON.stringify(p));
  return { ...limpio, huella: huellaDe(limpio) };
}
/* «prueba» lleva el mapa B y «referencia» el A: una o varias pruebas de cada uno. */
function contrastar({ prediccion, prueba, referencia }) {
  if (!sellado(prediccion) || prediccion.formato !== 'titan-banco-virtual-prediccion/1')
    throw new MapaError('La predicción no es válida o se ha cambiado después de cerrarla.');
  const b = lista(prueba),
    a = lista(referencia);
  if (!b.length) throw new MapaError('Falta la prueba.');
  if (b.some((p) => p.mapa.sha256 !== prediccion.mapaB))
    throw new MapaError('La prueba no lleva el mapa de la predicción.');
  if (a.some((p) => p.mapa.sha256 !== prediccion.mapaA))
    throw new MapaError('La referencia no lleva el mapa de partida de la predicción.');
  const inicios = b.flatMap((p) => p.analisis.tiradas.map((t) => t.inicio)).sort();
  if (inicios.some((t) => Date.parse(t) <= Date.parse(prediccion.fecha)))
    throw new MapaError('Hay tiradas anteriores a la predicción: así no se demuestra nada.');
  const golpes = A.picadoNuevo(b, a),
    juicio = a.length
      ? A.comparar(a, b)
      : { resultado: 'no comparable', porque: 'Falta la referencia con el mapa de partida.' };
  const cerrar = (resultado, porque, zonas = []) => {
    const c = JSON.parse(
      JSON.stringify({
        formato: 'titan-banco-virtual-contraste/1',
        prediccion: prediccion.huella,
        modelo: prediccion.modelo,
        configuracion: prediccion.configuracion,
        mapaA: prediccion.mapaA,
        mapaB: prediccion.mapaB,
        tipo: prediccion.tipo,
        medida: inicios.at(-1) ?? prediccion.fecha,
        pruebas: b.map((p) => p.id ?? null),
        resultado,
        porque,
        zonas,
        picado: golpes.map((z) => ({ rpm: z.rpm, carga: z.carga, grados: z.grados })),
        recalibrar: resultado === 'fallo',
      }),
    );
    return { ...c, huella: huellaDe(c) };
  };
  const conPica = (texto) => (golpes.length ? 'El motor pica más que antes. ' + texto : texto);
  const sinDecidir = (texto) => cerrar(golpes.length ? 'fallo' : 'sin decidir', conPica(texto));
  if (juicio.resultado === 'no comparable') return sinDecidir(juicio.porque);
  if (!prediccion.fisica) return sinDecidir('Falta la masa del coche: no se puede sacar el par.');
  if ([...a, ...b].some((p) => configuracion(p.configuracion) !== prediccion.configuracion))
    return sinDecidir('El coche no lleva las mismas piezas que cuando se hizo la predicción.');
  // Par indicado por mg de aire: así el tiempo que haga no se confunde con el cambio de avance.
  const agrupar = (pruebas) => {
    const t = new Map();
    for (const f of filasDe(S.buenas({ pruebas }), prediccion.fisica))
      t.set(f.tirada, (t.get(f.tirada) ?? new Map()).set(f.desde, f.indicado / f.carga));
    return [...t.values()];
  };
  const ta = agrupar(a),
    tb = agrupar(b),
    porZona = new Map();
  for (const f of prediccion.franjas) {
    const k = claveZona(f.rpm, f.carga);
    porZona.set(k, [...(porZona.get(k) ?? []), f]);
  }
  const zonas = [];
  for (const [zona, todas] of porZona) {
    const franjas = todas.filter((f) =>
      [ta, tb].every((l) => l.length && l.every((t) => t.has(f.desde))),
    );
    if (!franjas.length || Math.min(ta.length, tb.length) < LIMITES.tiradasMinimas) continue;
    const ref = new Map(franjas.map((f) => [f.desde, media(ta.map((t) => t.get(f.desde)))]));
    const valor = (t) => media(franjas.map((f) => t.get(f.desde) / ref.get(f.desde))) - 1,
      va = ta.map(valor),
      vb = tb.map(valor),
      medido = media(vb) - media(va),
      ruido =
        LIMITES.factorRuido *
        Math.sqrt(desviacion(va) ** 2 / va.length + desviacion(vb) ** 2 / vb.length);
    const de = (c) => media(franjas.map((f) => f[c])),
      previsto = de('ganancia') / 100,
      duda = de('incertidumbre') / 100,
      error = medido - previsto;
    const resultado =
      ruido > LIMITES.ruidoMaximo
        ? 'sin decidir'
        : Math.abs(error) > Math.hypot(ruido, duda)
          ? 'fallo'
          : // Si el ruido tapa lo previsto, no contradice, pero tampoco confirma.
            ruido < Math.abs(previsto)
            ? 'acierto'
            : 'compatible';
    zonas.push({
      zona,
      rpm: [franjas[0].desde, franjas.at(-1).hasta],
      grados: redondear(de('grados'), 3),
      previsto: pct(previsto),
      incertidumbre: pct(duda),
      medido: pct(medido),
      ruido: pct(ruido),
      error: pct(error),
      errorBase: medido - de('sinCorregir') / 100,
      resultado,
    });
  }
  const hay = (r) => zonas.some((z) => z.resultado === r);
  if (golpes.length || hay('fallo'))
    return cerrar(
      'fallo',
      conPica(hay('fallo') ? 'Lo medido no cuadra con lo previsto.' : 'La predicción no lo sabía.'),
      zonas,
    );
  if (hay('acierto')) return cerrar('acierto', 'Lo medido cuadra con lo previsto.', zonas);
  if (hay('compatible'))
    return cerrar(
      'compatible',
      'Lo medido no contradice lo previsto, pero el ruido de las tiradas es mayor que el cambio.',
      zonas,
    );
  return cerrar('sin decidir', 'Las tiradas no dan para comparar ninguna zona.', zonas);
}

/* ---------- 5. Buscar variantes ---------- */
/* Los topes de rendimiento son avisos: ponen gravedad, no quitan la variante. El propietario elige.
   Solo se descarta lo que no tiene vuelta atrás: kilómetros, bastidor, contadores, sellos y la zona
   de arranque, donde están los datos del inmovilizador. */
const IRREVERSIBLE =
  /(^|[^a-z])(vin|fgst\w*|fahrgestell\w*|bastidor|mileage|odometer|kilomet\w*|km_?stand|flash_?(count\w*|zaehler)|(programming|programmier)\w* ?_?(count\w*|zaehler)|sellos?|stempel|isn|ews)([^a-z]|$)/i;
const ARRANQUE = 0x10000; // Por debajo está el arranque: el mismo tope que usa mapas-dme.cjs.
const GRAVEDADES = ['verde', 'ambar', 'rojo'];
const PASOS_AVANCE = [LIMITES.subirAvance, LIMITES.subirMaximo, 2 * LIMITES.subirMaximo, Infinity];
const CARGA_ALTA = 300; // mg: desde aquí se busca si no hay cargas medidas. Lo usa ya mapas-dme.cjs.
const PASO_VANOS = 2; // °: la guía de TITÁN dice de 2 en 2 o de 3 en 3.
const PASO_REGIMEN = 200; // rpm. Elección de TITÁN.
const FL_VANOS = [
  ['ip_cam_sp_tco_2_in_fl__n', 'admisión'],
  ['ip_cam_sp_tco_2_ex_fl__n', 'escape'],
];
const INYECCION = ['ip_ti_tco_2_pl_ivvt_1__n__maf', 'ip_ti_tco_2_pl_ivvt_2__n__maf'];
const soporta = (eje, i, a, z = a) =>
  z >= (eje[i - 1] ?? -Infinity) && a <= (eje[i + 1] ?? Infinity);
const TIRADAS =
  'Al menos ' +
  LIMITES.tiradasMinimas +
  ' tiradas antes y ' +
  LIMITES.tiradasMinimas +
  ' después, en la misma marcha y carretera.';
const PICADO = 'Retraso por picado de los seis cilindros.',
  LAMBDA = 'Lambda de banda ancha a fondo.',
  CALOR = 'Repetir con el aire de admisión a ' + LIMITES.admisionCalor + ' °C o más.';
const QUE_MEDIR = {
  avance: [TIRADAS, PICADO, LAMBDA, CALOR],
  mezcla: [LAMBDA, PICADO, 'Adaptaciones cerca de 0 antes de ir a fondo.', TIRADAS],
  vanos: [TIRADAS, 'Caudal de aire a fondo.', LAMBDA, PICADO],
  disa: [TIRADAS, 'Caudal de aire hasta el corte.'],
  limites: [TIRADAS, 'Si el par cae arriba, subir el corte no da nada.', 'Temperatura de aceite.'],
};
const aviso = (nivel, texto) => ({ nivel, texto });

/* Lo que falta o va mal en el coche. Las condiciones son las que pide siguiente-paso.cjs. */
function avisosDelCoche({ ficha, pruebas, mapa, tipo }) {
  const a = [],
    ultima = pruebas.at(-1),
    suyas = pruebas.filter((p) => p.mapa.sha256 === mapa.sha256),
    con = S.buenas({ pruebas: suyas }).filter((p) => p.analisis.validas),
    delMotor = ['avance', 'mezcla', 'vanos', 'limites', 'varios', 'otros'].includes(tipo);
  if (ficha?.caudalimetro === 'm54b30' && !ficha.curvaCaudalimetro)
    a.push(aviso('rojo', 'Falta en el mapa la curva del caudalímetro que llevas.'));
  if (ficha?.inyectores === 'otros' && !ficha.inyectoresAjustados)
    a.push(aviso('rojo', 'El mapa no está ajustado a tus inyectores.'));
  if (ultima?.condiciones.averias > 0) a.push(aviso('rojo', 'Hay averías guardadas.'));
  else if (ultima?.condiciones.averias !== 0)
    a.push(aviso('ambar', 'No se han leído las averías.'));
  if (ultima?.analisis.demasiadoCaliente) a.push(aviso('rojo', 'El motor se calentó demasiado.'));
  if (suyas.some((p) => p.analisis.mezcla.averia))
    a.push(aviso('rojo', 'Hay señales de avería a medio gas.'));
  const x = S.problemas({ pruebas: suyas }, null);
  if (x.pobre) a.push(aviso('rojo', 'La mezcla va pobre a fondo.'));
  if (x.inyector) a.push(aviso('rojo', 'Los inyectores van al límite.'));
  if (x.aviso) a.push(aviso('rojo', 'Se encendió el aviso de picado.'));
  if (!delMotor) return a;
  if (tipo === 'avance' && !(ficha?.gasolina >= LIMITES.gasolinaMinima))
    a.push(aviso('rojo', 'Este encendido es para gasolina 98.'));
  if (con.reduce((n, p) => n + p.analisis.validas, 0) < LIMITES.tiradasMinimas)
    a.push(aviso('ambar', 'Faltan tiradas buenas con el mapa puesto.'));
  if (!con.length || con.some((p) => !p.analisis.picado.medido))
    a.push(aviso('ambar', 'No se ha medido el retraso por picado.'));
  if (!con.length || con.some((p) => !p.analisis.mezcla.medida))
    a.push(aviso(tipo === 'mezcla' ? 'rojo' : 'ambar', 'No se ha medido la mezcla a fondo.'));
  return a;
}
/* Lo que dice el propio archivo ya construido, venga de donde venga el pedido. */
function avisosDelMapa({ mapa, b, original, def, tablas, tipo, sumas, golpes, pruebas }) {
  const a = [];
  if (!M.sePuedeGuardar(sumas)) a.push(aviso('rojo', 'Las sumas no cierran: no se puede guardar.'));
  if (tipo === 'varios')
    a.push(aviso('ambar', 'Junta varios tipos de cambio: no se sabrá cuál hace qué.'));
  for (const n of tablas.filter((t) => S.INTOCABLES.some((x) => t.startsWith(x))))
    a.push(aviso('rojo', 'Toca una protección del motor: ' + n + '.'));
  if (tipo === 'vanos') a.push(aviso('ambar', 'Entra otro aire: cambia también la mezcla.'));
  if (tipo === 'mezcla') a.push(aviso('ambar', 'Cambia la mezcla: hay que reaprender y medirla.'));
  if (tipo === 'otros') a.push(aviso('rojo', 'TITÁN no conoce el efecto de este cambio.'));
  if (!tablas.includes(IGA98)) return a;
  const [t0, t1, tb] = [original, mapa, b].map((m) => lectorDe(m, def).tabla2(IGA98)),
    optimo = lectorDe(original, def).tabla2(OPTIMO);
  if (!t0 || !t1 || !tb || !optimo)
    return [...a, aviso('rojo', 'No se puede comprobar el avance: faltan tablas o unidades.')];
  let vuelta = 0,
    total = 0,
    margen = Infinity,
    pica = false;
  tb.z.forEach((f, i) =>
    f.forEach((v, j) => {
      if (v <= t1.z[i][j] + 1e-6) return;
      vuelta = Math.max(vuelta, v - t1.z[i][j]);
      total = Math.max(total, v - t0.z[i][j]);
      margen = Math.min(margen, optimo.de(tb.rpm[i], tb.aire[j]) - v);
      pica ||= golpes.some(
        (x) => soporta(tb.rpm, i, ...x.rpm) && (!x.carga || soporta(tb.aire, j, ...lista(x.carga))),
      );
    }),
  );
  if (!vuelta) return a;
  if (pica) a.push(aviso('rojo', 'Sube avance donde ya se midió picado.'));
  if (margen < -1e-6) a.push(aviso('rojo', 'Pasa del óptimo de BMW: más riesgo y nada de par.'));
  else if (margen < LIMITES.margenOptimo - 1e-6)
    a.push(
      aviso('ambar', 'Queda a menos de ' + A.numero(LIMITES.margenOptimo, 2) + '° del óptimo.'),
    );
  if (total > LIMITES.subirMaximo + 1e-6)
    a.push(aviso('rojo', 'Son ' + A.numero(total, 2) + '° sobre el mapa original.'));
  if (vuelta > LIMITES.subirAvance + 1e-6)
    a.push(aviso('ambar', 'Sube ' + A.numero(vuelta, 2) + '° de una vez.'));
  const caliente = pruebas.some(
    (p) =>
      p.mapa.sha256 === mapa.sha256 &&
      p.analisis.tiradas.some((t) => t.valida && t.admision >= LIMITES.admisionCalor),
  );
  if (!caliente) a.push(aviso('ambar', 'No se ha probado con calor.'));
  return a;
}
/* Los pedidos que TITÁN propone solo. Cada uno lleva un único tipo de cambio. */
function candidatos({ mapa, def, ficha, extras, franjas, pobre }) {
  const L = lectorDe(mapa, def),
    lista0 = [],
    alta = (id, tipo, titulo, pedido) => lista0.push({ id, tipo, titulo, pedido });
  const cubre = (rpms, aires, i, j) =>
    franjas.length
      ? franjas.some((f) => soporta(rpms, i, f.desde, f.hasta) && soporta(aires, j, f.carga))
      : aires[j] >= CARGA_ALTA;
  const tabla = L.tabla2(IGA98),
    optimo = L.tabla2(OPTIMO);
  for (const z of tabla && optimo ? ZONAS : [])
    for (const tope of PASOS_AVANCE) {
      const casillas = [];
      let sube = 0;
      tabla.z.forEach((f, fila) => {
        const rpm = tabla.rpm[fila];
        if (rpm < z.rpm[0] || rpm >= z.rpm[1]) return;
        f.forEach((v, columna) => {
          if (!cubre(tabla.rpm, tabla.aire, fila, columna)) return;
          // Más allá del óptimo no hay par que ganar: ahí no se propone nada.
          const cabe = Math.min(tope, optimo.de(rpm, tabla.aire[columna]) - v),
            n = Math.floor(cabe / tabla.paso + 1e-6);
          if (n < 1) return;
          sube = Math.max(sube, n * tabla.paso);
          casillas.push({ tabla: IGA98, fila, columna, valor: v + n * tabla.paso });
        });
      });
      const id = 'avance-' + z.id + '-' + redondear(sube, 3);
      if (!casillas.length || lista0.some((x) => x.id === id)) continue;
      alta(id, 'avance', 'Hasta ' + A.numero(sube, 2) + '° más de avance en ' + z.id, { casillas });
    }
  // Gasolina a plena carga, con el tiempo de inyección: ip_ti_fl__n no se toca por su convenio dudoso.
  const mezcla = INYECCION.flatMap((n) => {
    const r = L.vista.leer(n);
    if (!r || !/^ms/i.test(r.t.unidad) || !creciente(r.y?.valores) || !creciente(r.x?.valores))
      return [];
    const factor = pobre ? 2 - LIMITES.mezclaFactor : LIMITES.mezclaFactor;
    return r.z.flatMap((f, fila) =>
      f.flatMap((v, columna) =>
        cubre(r.y.valores, r.x.valores, fila, columna)
          ? [{ tabla: n, fila, columna, valor: v * factor }]
          : [],
      ),
    );
  });
  if (new Set(mezcla.map((c) => c.tabla)).size === INYECCION.length)
    alta(
      'mezcla',
      'mezcla',
      'Un 3 % ' + (pobre ? 'más' : 'menos') + ' de gasolina con mucha carga',
      {
        casillas: mezcla,
      },
    );
  for (const [n, lado] of FL_VANOS) {
    if (!L.linea(n)) continue;
    const { z } = L.vista.leer(n);
    for (const g of [PASO_VANOS, -PASO_VANOS])
      alta(
        'vanos-' + (lado === 'escape' ? 'escape' : 'admision') + (g > 0 ? '-mas' : '-menos'),
        'vanos',
        'VANOS de ' + lado + ' a fondo, ' + (g > 0 ? '+' : '−') + PASO_VANOS + '°',
        {
          casillas: z.flatMap((f, fila) =>
            f.map((v, columna) => ({ tabla: n, fila, columna, valor: v + g })),
          ),
        },
      );
  }
  const cortes = [...def.xdf.tablas.values()].filter(
    (t) => /^id_n_max_(max_)?(mt|at)__/.test(t.nombre) && VUELTAS.test(t.unidad),
  );
  // El corte duro sube con el suave: si no, el suave dejaría de actuar antes.
  if (
    cortes.some((t) => !/_max_max_/.test(t.nombre)) &&
    cortes.some((t) => /_max_max_/.test(t.nombre))
  )
    alta('regimen', 'limites', 'Corte de vueltas ' + PASO_REGIMEN + ' rpm más arriba', {
      casillas: cortes.flatMap((t) =>
        (L.vista.leer(t.nombre)?.z ?? []).flatMap((f, fila) =>
          f.map((v, columna) => ({ tabla: t.nombre, fila, columna, valor: v + PASO_REGIMEN })),
        ),
      ),
    });
  alta('disa', 'disa', M.MEJORAS.disa.titulo, { mejoras: ['disa'] });
  if (extras.vanos && !lista(ficha?.piezas).some((p) => S.PIEZAS_AIRE.includes(p.tipo ?? p)))
    alta('vanos', 'vanos', M.OBJETIVOS.vanos.titulo, { rendimiento: ['vanos'] });
  return lista0;
}
/* «mapa» es el que lleva el coche: cada pedido se aplica sobre él. «original», el de serie, sirve
   para contar cuánto avance se lleva subido. «pedidos» añade los del propietario o los de una IA:
   [{titulo, pedido}]. «limite» es cuántas variantes devuelve. No escribe ni autoriza nada. */
function buscarVariantes({
  mapa,
  original = mapa,
  def,
  modelo = null,
  ficha,
  pruebas = [],
  historial = [],
  pedidos = [],
  limite = 20,
  opciones = null,
  extras = {},
}) {
  abierto(mapa, 'Mapa');
  if (!Number.isInteger(limite) || limite < 1 || limite > 50)
    throw new MapaError('Pide de 1 a 50 variantes.');
  if (!Array.isArray(pedidos) || pedidos.length > 50) throw new MapaError('Pedidos no válidos.');
  const config = configuracion(ficha);
  if (modelo?.configuracion && modelo.configuracion !== config)
    throw new MapaError('El modelo es de otra configuración del coche. Calíbralo otra vez.');
  const vigentes = utiles(ficha, pruebas),
    suyas = vigentes.filter((p) => p.mapa.sha256 === mapa.sha256),
    pasado = lista(historial).filter((c) => sellado(c) && c.configuracion === config),
    aprendido = pasado.length ? { ...modelo, correcciones: aprenderDe(historial, config) } : modelo,
    golpes = [
      ...vigentes.flatMap((p) => p.analisis.picado.leves),
      ...pasado.flatMap((c) => c.picado),
    ],
    franjas = (modelo?.franjas ?? []).filter((f) => f.carga > 0);
  const variantes = [],
    descartadas = [],
    noAplicables = [];
  const todos = [
    ...candidatos({
      mapa,
      def,
      ficha,
      extras,
      franjas,
      pobre: suyas.some((p) => p.analisis.mezcla.pobre),
    }),
    ...pedidos.map((p, i) => ({
      id: 'pedido-' + (i + 1),
      tipo: null,
      titulo: String(p?.titulo ?? 'Pedido ' + (i + 1)).slice(0, 120),
      pedido: p?.pedido,
    })),
  ];
  for (const v of todos) {
    let r;
    try {
      r = M.construir(mapa, def, opciones, v.pedido, extras);
    } catch (e) {
      if (!(e instanceof MapaError)) throw e;
      noAplicables.push({ id: v.id, titulo: v.titulo, motivo: e.message });
      continue;
    }
    if (r.iguales) {
      noAplicables.push({ id: v.id, titulo: v.titulo, motivo: 'Tu mapa ya lo lleva.' });
      continue;
    }
    const b = M.abrir(r.bytes),
      { tablas, tipo } = cambiosEntre(mapa, b, def),
      sagrada = tablas.find((n) =>
        IRREVERSIBLE.test(n + ' ' + (def.xdf.tablas.get(n)?.descripcion ?? '')),
      );
    if (
      sagrada ||
      (mapa.completo && !b.bytes.subarray(0, ARRANQUE).equals(mapa.bytes.subarray(0, ARRANQUE)))
    ) {
      descartadas.push({
        id: v.id,
        titulo: v.titulo,
        motivo:
          'No tiene vuelta atrás: toca ' +
          (sagrada ?? 'el arranque de la centralita') +
          '. TITÁN no prepara cambios de kilómetros, bastidor, contadores ni sellos.',
      });
      continue;
    }
    // Sin cargas medidas se mira en las propias casillas del mapa: da una tendencia.
    const puntos = franjas.length ? undefined : casillasCambiadas(mapa, b, def),
      s = simular({ modelo: aprendido, mapaA: mapa, mapaB: b, def, puntos }),
      tocadas = s.franjas.filter((f) => f.estimable && Math.abs(f.avance.cambio) > 1e-6),
      de = (c) => (tocadas.length ? redondear(media(tocadas.map((f) => f.relativo[c])), 2) : null),
      mejor = tocadas.filter((f) => f.cv).sort((x, y) => y.cv.diferencia - x.cv.diferencia)[0];
    const previo = pasado.findLast((c) => c.mapaB === b.sha256 && c.mapaA === mapa.sha256),
      razones = [
        ...avisosDelCoche({ ficha, pruebas: vigentes, mapa, tipo }),
        ...avisosDelMapa({
          mapa,
          b,
          original,
          def,
          tablas,
          tipo,
          sumas: r.sumas,
          golpes,
          pruebas: vigentes,
        }),
        ...(previo?.resultado === 'fallo'
          ? [
              aviso(
                previo.picado.length ? 'rojo' : 'ambar',
                'Ya se probó y falló. ' + previo.porque,
              ),
            ]
          : []),
      ].sort((x, y) => GRAVEDADES.indexOf(y.nivel) - GRAVEDADES.indexOf(x.nivel));
    const ganancia = de('ganancia'),
      incertidumbre = de('incertidumbre');
    const efecto =
      ganancia !== null
        ? tocadas[0].motivo
        : (s.franjas.find((f) => !f.estimable)?.motivo ??
          (s.noSePuedeEstimar[0]
            ? 'No se puede estimar. ' + s.noSePuedeEstimar[0].motivo
            : 'No cambia el par a fondo en las vueltas medidas.'));
    variantes.push({
      ...v,
      tipo,
      gravedad: razones[0]?.nivel ?? 'verde',
      razones,
      ganancia,
      incertidumbre,
      puntuacion: ganancia === null ? null : redondear(ganancia - incertidumbre, 2),
      cv: mejor
        ? { rpm: mejor.rpm, ganancia: mejor.cv.diferencia, incertidumbre: mejor.cv.duda }
        : null,
      motivo: [efecto, ...razones.map((x) => x.texto)].join(' '),
      queMedir: QUE_MEDIR[tipo] ?? [TIRADAS, PICADO, LAMBDA],
      seNotaEnCarretera: ganancia === null ? null : ganancia > LIMITES.diferenciaMinima * 100,
      yaProbada: previo?.resultado ?? null,
      sobre: mapa.sha256,
      mapaB: b.sha256,
      avisos: r.avisos,
      simulacion: s,
      autorizaEscritura: false,
    });
  }
  const fallida = (v) => (v.yaProbada === 'fallo' ? 1 : 0);
  // Lo que se puede estimar va delante; dentro, lo que ya falló va al final.
  variantes.sort(
    (a, b) =>
      (a.puntuacion === null) - (b.puntuacion === null) ||
      fallida(a) - fallida(b) ||
      (b.puntuacion ?? 0) - (a.puntuacion ?? 0) ||
      a.id.localeCompare(b.id),
  );
  return {
    estado: modelo?.estado ?? 'sin calibrar',
    unidad: '% de par indicado',
    variantes: variantes.slice(0, limite),
    ocultas: Math.max(0, variantes.length - limite),
    descartadas,
    noAplicables,
    avisos: [
      'Verde no quiere decir seguro contra el picado: eso solo lo dice la medida.',
      'La gravedad avisa, no decide. Para grabar hacen falta copia, tu permiso y registro.',
      'Prueba un solo cambio cada vez.',
    ],
  };
}
function casillasCambiadas(a, b, def) {
  const x = lectorDe(a, def).tabla2(IGA98),
    y = lectorDe(b, def).tabla2(IGA98);
  if (!x || !y) return [];
  return y.z.flatMap((f, i) =>
    f.flatMap((v, j) =>
      Math.abs(v - x.z[i][j]) > 1e-6 && x.rpm[i] === y.rpm[i] && x.aire[j] === y.aire[j]
        ? [{ rpm: y.rpm[i], carga: y.aire[j] }]
        : [],
    ),
  );
}

module.exports = {
  evaluarMapa,
  calibrarModelo,
  actualizarModelo,
  simular,
  congelarPrediccion,
  contrastar,
  resumenHistorial: (historial, config) =>
    resumenHistorial(historial, config).map(({ claros, ...z }) => z),
  buscarVariantes,
  MODELO,
  SUPUESTOS,
};
