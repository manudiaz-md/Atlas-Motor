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
  /* ROZAMIENTO (FMEP) — criterio propio, SIN fuente verificable. Léelo entero antes de fiarte del par.
     Fórmula del par de rozamiento: T = pme · Vd / (4·π). El 4·π vale para cualquier número de
     cilindros (es el par medio de un cuatro tiempos por vuelta); la FMEP (pme de rozamiento) es
     específica de la cilindrada. Unidades aquí: FMEP en bar, n = rpm/1000, cilindrada en cc, par en Nm.
       FMEP(bar) = a + b·n + c·n²  con [a,b,c] = [0.97, 0.15, 0.05].
     Da ~1.17 bar a 1000, 2.37 a 4000, 3.67 a 6000 y 4.47 a 7000 rpm.
     Contraste (revisor técnico): el ejemplo Chen-Flynn de un 2.0L de 4 cil de x-engineer.org da
     ~0.60 a 1000, 1.48 a 4000 y 2.22 a 6000: MISMA tendencia cuadrática (tfmep = a + b·N + c·N², como
     en MIT OCW 2.61 y en.wikipedia.org/wiki/Mean_effective_pressure), pero ESTE vector corre ALTO a
     altas vueltas (sobreestima el rozamiento, no lo infraestima). No hay FMEP-vs-rpm publicada del
     M52TU/M54 y el artículo que se citaba no se pudo leer: el vector es una aproximación de cuatro a
     seis cilindros en línea, válida como ORDEN DE MAGNITUD y forma, no como medida.
     LÍMITES DE APLICACIÓN: pensado para ~1000-7000 rpm. SESGO CONOCIDO (sistemático, no ruido): a
     alto régimen puede quedarse alto. Por eso el par absoluto lleva una incertidumbre que CRECE con
     las rpm (dudaFriccion) además de la de masa/pendiente/viento (dudaAbsoluta); no se declara una
     precisión física medida. NO cambies estos números sin una fuente verificable: para fijarlos hace
     falta calibración física (ver calibracionFriccion y FALTA_CALIBRAR_FRICCION). */
  rozamiento: [0.97, 0.15, 0.05],
  /* Incertidumbre RELATIVA del par de rozamiento mientras no esté calibrado: 0.25 + 0.05·n
     (n = rpm/1000). Crece con las rpm porque ahí el rozamiento pesa más y el vector es menos fiable.
     Criterio propio, honesto a falta de FMEP medida: no es una precisión demostrada. */
  dudaFriccion: [0.25, 0.05],
  /* Punto de calibración física del rozamiento. null = SIN calibrar (lo normal hoy). Cuando se mida
     en banco, poner aquí { factor, dudaRelativa }: «factor» multiplica la FMEP (1 = sin corrección) y
     «dudaRelativa» sustituye a dudaFriccion por el error medido. No se toca el vector; se corrige aquí. */
  calibracionFriccion: null,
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
  dudaRendimiento: 0.05, // Incertidumbre del rendimiento de transmisión (rueda↔motor). Criterio propio.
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
/* Qué mediciones faltan para fijar el rozamiento (y, con él, el par absoluto). Aparece en la salida
   siempre que se den cifras absolutas: el usuario tiene que saber que todavía es una estimación. */
const FALTA_CALIBRAR_FRICCION = Object.freeze([
  'FMEP real frente a rpm del motor en banco de arrastre, para fijar el rozamiento del seis.',
  'o un coast-down del coche para separar rodadura (Crr) y Cd·A de la masa.',
  'o una tirada en banco de potencia con par y CV de referencia para sacar un factor de banco.',
]);
/* Calibración de fricción vigente: la del propio modelo (medida en banco para ESTE coche) y, si no,
   la global de MODELO. null = sin calibrar. Así el banco de potencia puede mejorar el par absoluto. */
const calFriccion = (f) => f?.calibracionFriccion ?? MODELO.calibracionFriccion ?? null;
/* Par que se comen rozamiento y bombeo: FMEP (bar) × cilindrada / 4π. «factor» sale de la
   calibración física si la hay (1 = sin corrección). Ver la nota del vector MODELO.rozamiento. */
function parRozamiento(f, rpm) {
  const n = rpm / 1000,
    [a, b, c] = MODELO.rozamiento,
    factor = calFriccion(f)?.factor ?? 1;
  return (factor * (a + b * n + c * n * n) * 1e5 * f.cilindradaCc * 1e-6) / (4 * Math.PI);
}
/* Incertidumbre RELATIVA del par de rozamiento en ese régimen. Si hay calibración física, la suya;
   si no, la banda que crece con las rpm. No es una precisión medida: es honestidad sobre el modelo. */
function friccionDuda(f, rpm) {
  const cal = calFriccion(f);
  if (cal && Number.isFinite(cal.dudaRelativa)) return cal.dudaRelativa;
  const n = rpm / 1000,
    [a, b] = MODELO.dudaFriccion;
  return a + b * n;
}
/* Par a las ruedas y al motor con lo que acelera el coche. «relacion» son rpm por km/h, medidas en
   la tirada. «pendiente» va en % (positiva = subida): en subida se suma m·g·senθ a la fuerza
   resistente, para que el par inferido no se infle ni se infravalore. La fuerza de inercia usa la
   masa con inercia de lo que gira; el peso y la rodadura, la masa real. El par a las ruedas se
   refiere al régimen del cigüeñal y NO lleva rendimiento; el del motor lo divide por el rendimiento
   de la transmisión, de modo que la pérdida de transmisión = motor − ruedas (estimación). */
function parMedido(f, { rpm, rpmPorSegundo, relacion, exterior, pendiente = 0 }) {
  const v = rpm / relacion / 3.6,
    a = rpmPorSegundo / relacion / 3.6,
    // rpm del motor por cada rpm de la rueda.
    total = relacion * f.rodaduraM * 0.06,
    masa = f.masaKg * (1 + MODELO.inercia[0] + MODELO.inercia[1] * total ** 2),
    aire = (f.presionKpa * 1000) / (MODELO.gasAire * ((exterior ?? 20) + 273.15)),
    fuerza =
      masa * a +
      0.5 * aire * f.cdA * v * v +
      f.crr * f.masaKg * MODELO.gravedad +
      f.masaKg * MODELO.gravedad * Math.sin(Math.atan((pendiente ?? 0) / 100)),
    rueda = (fuerza * v) / ((rpm * 2 * Math.PI) / 60);
  return { rueda, motor: rueda / f.rendimiento };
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
          pendiente = p.condiciones?.pendiente ?? 0,
          { rueda, motor } = parMedido(fisica, {
            rpm,
            rpmPorSegundo: f.rpmPorSegundo,
            relacion: t.relacion,
            exterior: p.condiciones?.temperaturaExterior,
            pendiente,
          });
        filas.push({
          tirada: t.inicio,
          mapa: p.mapa.sha256,
          desde: f.desde,
          hasta: f.hasta,
          rpm,
          carga: f.carga,
          avance: f.avance > -30 && f.avance < 60 ? f.avance : null,
          // «par» = par al motor (para el ajuste del modelo); rueda y pérdida, para las lanzadas.
          par: motor,
          ruedaNm: rueda,
          perdidaNm: motor - rueda,
          pendiente,
          indicado: motor + parRozamiento(fisica, rpm),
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
      'El ' +
        MODELO.dudaAbsoluta * 100 +
        ' % de duda por masa, pendiente y viento es SOLO UN COMPONENTE del error del par absoluto, no el total: la incertidumbre real es mayor porque añade el rozamiento sin calibrar y CRECE con las rpm. Míralo en la banda que calcula cada simulación (parNm.duda y cv.dudaNivel por franja), no como un 5 % fijo.',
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
        // Incertidumbre ABSOLUTA del NIVEL de par (no del cambio): masa/pendiente/viento/validación,
        // más el rozamiento sin calibrar, que crece con las rpm. Es distinta del margen de la ganancia.
        eRel = Math.hypot(conocida.error / 100, MODELO.dudaAbsoluta),
        dudaFric = parRozamiento(f, p.rpm) * friccionDuda(f, p.rpm),
        dudaNivel = Math.hypot(par * eRel, dudaFric);
      absoluto = {
        parNm: { a: par, b: par + indicado * ganancia, duda: dudaNivel },
        // Cambio de par por el mapa y su margen: sale de la ganancia RELATIVA, no del nivel absoluto.
        diferenciaNm: indicado * ganancia,
        dudaNm: Math.abs(indicado) * incertidumbre,
      };
      absoluto.cv = {
        a: cv(par, p.rpm),
        b: cv(absoluto.parNm.b, p.rpm),
        diferencia: cv(absoluto.diferenciaNm, p.rpm),
        duda: cv(absoluto.dudaNm, p.rpm), // margen del CAMBIO (ganancia), en CV
        dudaNivel: cv(absoluto.parNm.duda, p.rpm), // incertidumbre del NIVEL absoluto, en CV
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
  const hayAbsoluto = buenas.some((f) => f.parNm);
  // Procedencia de la curva de encendido: de dónde sale, su versión, confianza y cuánto ensancha.
  const deBin = curva.origen === 'BIN';
  const procedenciaCurva = {
    origen: curva.origen,
    fuente: curva.fuente,
    version: deBin ? (a.version ?? null) : null,
    confianza: deBin ? 'alta' : 'baja',
    contrastada: deBin,
    duda: curva.duda,
    efecto:
      'Ensancha la incertidumbre de la ganancia hasta un ±' +
      pct(curva.duda) +
      ' % por cada grado de retraso' +
      (deBin
        ? ', con la propia tabla del BIN.'
        : '. Es la parábola de reserva de TITÁN, sin contrastar: estimación NO contrastada.'),
  };
  // Procedencia del par/CV absolutos: el rozamiento del seis es criterio propio sin calibrar.
  const procedenciaRozamiento = hayAbsoluto
    ? {
        origen: 'criterio propio',
        aproximacion: 'cuatro a seis cilindros en línea (FMEP del vector, sin fuente verificable)',
        calibrado: !!calFriccion(modelo?.fisica),
        dudaAltas: redondear(friccionDuda(modelo?.fisica, 6000), 2),
        sesgo: 'Puede sobreestimar el rozamiento a alto régimen (sesgo sistemático, no ruido).',
        faltaMedir: [...FALTA_CALIBRAR_FRICCION],
      }
    : null;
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
    curvaEncendido: procedenciaCurva,
    rozamiento: procedenciaRozamiento,
    avisos: [
      ...(franjas.length ? [] : ['No hay ninguna carga medida: graba tiradas o indica puntos.']),
      ...(calibrado
        ? []
        : ['Sin calibrar: es una tendencia en tanto por ciento, no caballos ni par.']),
      ...(buenas.some((f) => Math.abs(f.avance.cambio) > 1e-6)
        ? ['El modelo no sabe si el motor pica. Eso solo lo dice la medida.']
        : []),
      ...(deBin
        ? []
        : [
            'La curva de encendido es de reserva: trata la ganancia como estimación no contrastada.',
          ]),
      ...(hayAbsoluto
        ? [
            'El par y los CV absolutos son estimación con el rozamiento sin calibrar; su incertidumbre crece con las rpm. Para cerrarla falta: ' +
              FALTA_CALIBRAR_FRICCION.join(' '),
          ]
        : []),
    ],
  };
}

/* ---------- 4. Congelar y contrastar ---------- */
/* Deja la predicción cerrada antes de la prueba. La huella descubre un retoque; quien la guarde
   tiene que hacerlo en un archivo que solo se añade, como los de Aprendizaje. */
function congelarPrediccion({
  simulacion,
  modelo,
  fecha,
  evidencia = null,
  revision = 1,
  anterior = null,
  condiciones = null,
  aceptacion = null,
}) {
  if (simulacion?.formato !== 'titan-banco-virtual-simulacion/1' || !simulacion.estimable)
    throw new MapaError('Esa simulación no predice nada que se pueda contrastar.');
  if (simulacion.modelo !== modelo?.version)
    throw new MapaError('La simulación no es de este modelo.');
  if (!Number.isFinite(Date.parse(fecha))) throw new MapaError('Falta la fecha de la predicción.');
  if (!Number.isInteger(revision) || revision < 1) throw new MapaError('Revisión no válida.');
  if (anterior !== null && !/^[0-9a-f]{64}$/.test(anterior))
    throw new MapaError('Enlace a la revisión anterior no válido.');
  const p = {
    formato: 'titan-banco-virtual-prediccion/1',
    // Fecha del reloj del SERVIDOR en UTC (toISOString siempre da el sufijo Z); nunca de la interfaz.
    fecha: new Date(fecha).toISOString(),
    // Revisión inmutable: cada congelación es nueva y enlaza con la huella de la anterior (o null la
    // primera). No se reescribe ni se antedata; ajustar a posteriori crea otra revisión, no borra esta.
    revision,
    anterior,
    mapaA: simulacion.mapaA,
    mapaB: simulacion.mapaB,
    modelo: modelo.version,
    // Parámetros del modelo DENTRO de la huella (no solo su versión): nmPorMg, física y correcciones.
    parametros: modelo.parametros,
    correcciones: huellaDe(modelo.correcciones),
    configuracion: modelo.configuracion,
    fisica: modelo.fisica,
    tipo: simulacion.tipo,
    // Procedencia sellada con la predicción: de dónde salió la curva de encendido y el rozamiento.
    curvaEncendido: simulacion.curvaEncendido ?? null,
    rozamiento: simulacion.rozamiento ?? null,
    // Condiciones del ensayo (marcha, pendiente, superficie, temperatura…) y criterio de aceptación
    // y cobertura, fijados ANTES de medir. Quedan dentro de la huella: no se pueden cambiar luego.
    condiciones: condiciones ?? null,
    aceptacion: aceptacion ?? null,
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
        // Nivel absoluto previsto y su banda, para contrastarlo con el banco de potencia.
        ...(f.parNm ? { parNm: f.parNm, diferenciaNm: f.diferenciaNm, dudaNm: f.dudaNm } : {}),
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

/* ---------- 6. Validación en banco y campo ---------- */
/* 6A. Lanzadas instrumentadas (circuito cerrado, SIN dinamómetro). Estima par y CV a las RUEDAS y
   AL MOTOR por separado, con la pérdida de transmisión y la incertidumbre de cada uno, y la
   reproducibilidad entre lanzadas. Las ganancias relativas (%) no necesitan banco; el par/CV
   absolutos son estimación. Reutiliza filasDe/parMedido (que ya meten pendiente y rueda/motor). */
function estimarLanzadas({ ficha, vehiculo, pruebas, antes = null, despues = null }) {
  const fisica = fisicaDe(ficha, vehiculo ?? ficha?.vehiculo),
    base = {
      formato: 'titan-banco-virtual-lanzadas/1',
      metodo: 'lanzadas',
      origen: 'estimado por lanzadas',
      autorizaEscritura: false,
    };
  if (!fisica.datos)
    return {
      ...base,
      estado: 'sin datos',
      motivo: fisica.motivo,
      porMapa: [],
      comparacion: null,
      avisos: fisica.avisos,
    };
  const rend = fisica.datos.rendimiento,
    buenas = utiles(ficha, pruebas),
    filas = filasDe(buenas, fisica.datos),
    sellos = [...new Set(filas.map((f) => f.mapa))];
  const resumirMapa = (sha) => {
    const fs = filas.filter((f) => !sha || f.mapa === sha),
      grupos = [...new Set(fs.map((f) => f.desde))].sort((a, b) => a - b);
    return {
      mapa: sha ?? null,
      franjas: grupos.map((desde) => {
        const l = fs.filter((f) => f.desde === desde),
          tiradas = [...new Set(l.map((f) => f.tirada))],
          porTirada = tiradas.map((t) =>
            media(l.filter((f) => f.tirada === t).map((f) => f.ruedaNm)),
          ),
          ruedaNm = media(l.map((f) => f.ruedaNm)),
          motorNm = media(l.map((f) => f.par)),
          rpm = l[0].rpm,
          repro = ruedaNm ? desviacion(porTirada) / Math.abs(ruedaNm) : 0,
          eRueda = Math.hypot(MODELO.dudaAbsoluta, repro),
          eMotor = Math.hypot(eRueda, MODELO.dudaRendimiento);
        const nmCv = (nm, duda) => ({
          nm: redondear(nm, 1),
          cv: redondear(cv(nm, rpm), 1),
          duda: redondear(Math.abs(duda), 1),
          dudaCv: redondear(cv(Math.abs(duda), rpm), 1),
        });
        return {
          desde,
          hasta: l[0].hasta,
          rpm,
          tiradas: tiradas.length,
          rueda: nmCv(ruedaNm, Math.abs(ruedaNm) * eRueda),
          motor: nmCv(motorNm, Math.abs(motorNm) * eMotor),
          perdidaTransmision: {
            nm: redondear(motorNm - ruedaNm, 1),
            duda: redondear(Math.abs(motorNm) * MODELO.dudaRendimiento, 1),
            rendimiento: rend,
          },
          reproducibilidad: pct(repro),
        };
      }),
    };
  };
  let comparacion = null;
  if (antes && despues) {
    const A = resumirMapa(antes).franjas,
      B = new Map(resumirMapa(despues).franjas.map((f) => [f.desde, f]));
    comparacion = {
      antes,
      despues,
      // La ganancia relativa en par a las ruedas cancela el rendimiento: es válida sin dinamómetro.
      franjas: A.filter((f) => B.has(f.desde)).map((a) => {
        const b = B.get(a.desde),
          g = a.rueda.nm ? b.rueda.nm / a.rueda.nm - 1 : null,
          duda = Math.hypot(a.reproducibilidad / 100, b.reproducibilidad / 100);
        return {
          desde: a.desde,
          hasta: a.hasta,
          rpm: a.rpm,
          gananciaRueda: g === null ? null : pct(g),
          incertidumbre: pct(duda),
          reproducible: g !== null && Math.abs(g) > duda,
        };
      }),
    };
  }
  const cond = buenas.map((p) => p.condiciones ?? {}),
    temps = cond.map((c) => c.temperaturaExterior).filter((x) => Number.isFinite(x)),
    pends = cond.map((c) => c.pendiente ?? 0),
    difTemp = temps.length ? Math.max(...temps) - Math.min(...temps) : 0,
    difPend = pends.length ? Math.max(...pends) - Math.min(...pends) : 0,
    equivalentes = difTemp <= 5 && difPend <= 2;
  return {
    ...base,
    estado: filas.length ? 'estimado' : 'sin tiradas',
    unidad: 'Nm y CV a las ruedas y al motor (estimados por lanzadas)',
    rendimiento: rend,
    mapas: sellos,
    porMapa: sellos.map(resumirMapa),
    comparacion,
    condicionesEquivalentes: equivalentes,
    criterioEquivalencia:
      'Misma marcha y carretera; temperatura exterior dentro de 5 °C y pendiente dentro de 2 %.',
    avisos: [
      'Estimación por lanzadas instrumentadas, SIN dinamómetro: la ganancia relativa (%) es fiable si las condiciones son equivalentes; el par y los CV absolutos son estimación.',
      'La pérdida de transmisión sale del rendimiento supuesto (' +
        rend +
        '): es una estimación, no una medida.',
      ...(equivalentes
        ? []
        : [
            'Las lanzadas no están en condiciones equivalentes: ' +
              (difTemp > 5 ? 'más de 5 °C de diferencia de temperatura. ' : '') +
              (difPend > 2 ? 'más de 2 % de diferencia de pendiente.' : ''),
          ]),
      ...fisica.avisos,
    ],
    faltaMedir: [...FALTA_CALIBRAR_FRICCION],
  };
}
/* 6B. Banco de potencia (dinamómetro). Mide par/CV frente a rpm con su propia calibración. Es un
   dato MEDIDO, no firmware ni lectura de cable. Aquí se valida la forma; el guardado es append-only. */
const interpolarCurva = (puntos, rpm) => {
  if (rpm < puntos[0].rpm || rpm > puntos.at(-1).rpm) return null;
  for (let i = 1; i < puntos.length; i++)
    if (rpm <= puntos[i].rpm) {
      const a = puntos[i - 1],
        b = puntos[i],
        t = b.rpm === a.rpm ? 0 : (rpm - a.rpm) / (b.rpm - a.rpm);
      return a.parNm + (b.parNm - a.parNm) * t;
    }
  return null;
};
function validarMedicionBanco(medicion) {
  const m = medicion ?? {};
  const lugar = m.lugar === 'motor' ? 'motor' : m.lugar === 'rueda' ? 'rueda' : null;
  if (!lugar) throw new MapaError('Indica si el banco mide en la rueda o en el motor.');
  if (!Array.isArray(m.puntos) || m.puntos.length < 4 || m.puntos.length > 400)
    throw new MapaError('La medición del banco necesita entre 4 y 400 puntos.');
  const puntos = m.puntos.map((p, i) => {
    const rpm = Number(p?.rpm),
      parNm = Number(p?.parNm);
    if (!(rpm >= 500 && rpm <= 10000) || !(parNm > 0 && parNm < 3000))
      throw new MapaError('Punto ' + (i + 1) + ': rpm 500–10000 y par en Nm > 0.');
    if (i && !(rpm > m.puntos[i - 1].rpm))
      throw new MapaError('Las rpm del banco deben crecer sin repetir.');
    return { rpm, parNm, cv: redondear(cv(parNm, rpm), 1) };
  });
  const dudaRelativa = Number(m.dudaRelativa ?? m.calibracion?.dudaRelativa);
  if (!(dudaRelativa >= 0 && dudaRelativa <= 1))
    throw new MapaError('La incertidumbre del banco (dudaRelativa) va entre 0 y 1.');
  const texto = (x, n) => (typeof x === 'string' ? x.slice(0, n) : null);
  return {
    formato: 'titan-banco-virtual-dyno/1',
    origen: 'APORTADO',
    lugar,
    banco: texto(m.banco, 80),
    dudaRelativa,
    rendimiento: Number.isFinite(Number(m.rendimiento)) ? Number(m.rendimiento) : null,
    calibracion: {
      norma: texto(m.calibracion?.norma, 40),
      fecha: Number.isFinite(Date.parse(m.calibracion?.fecha))
        ? new Date(m.calibracion.fecha).toISOString()
        : null,
    },
    condiciones: m.condiciones && typeof m.condiciones === 'object' ? m.condiciones : null,
    mapa: /^[0-9a-f]{64}$/.test(m.mapa ?? '') ? m.mapa : null,
    puntos,
  };
}
/* Identifica una medición por sus puntos (el dato medido), no por metadatos: dos importaciones de la
   misma curva dan la misma huella, y eso basta para saber que NO son independientes. */
const huellaMedicion = (med) => huellaDe(med?.puntos ?? null);

/* Contrasta la estimación ABSOLUTA (parNm por franja) contra la curva medida en banco. No calibra
   con lo mismo que valida. Inmutable, con huella. «lado» dice qué mapa midió el banco (a o b). */
function contrastarBanco({ simulacion, medicion, lado = 'b', fisica = null, aceptacion = null }) {
  if (simulacion?.formato !== 'titan-banco-virtual-simulacion/1')
    throw new MapaError('Hace falta una simulación del banco virtual.');
  const med =
    medicion?.formato === 'titan-banco-virtual-dyno/1' ? medicion : validarMedicionBanco(medicion);
  if (lado !== 'a' && lado !== 'b') throw new MapaError('«lado» es a o b.');
  const rend = fisica?.rendimiento ?? med.rendimiento ?? null,
    aMotor = med.lugar === 'motor';
  if (!aMotor && !(rend > 0))
    throw new MapaError('Para contrastar en la rueda hace falta el rendimiento de transmisión.');
  const conPar = simulacion.franjas.filter((f) => f.estimable && f.parNm);
  if (!conPar.length) throw new MapaError('La simulación no trae par absoluto que contrastar.');
  const zonas = [];
  for (const f of conPar) {
    const medido = interpolarCurva(med.puntos, f.rpm);
    if (medido === null) continue; // el banco no cubre esta franja
    // La predicción da par al MOTOR; si el banco mide en la rueda, se lleva a la rueda con el rendimiento.
    const k = aMotor ? 1 : rend,
      estimado = (lado === 'a' ? f.parNm.a : f.parNm.b) * k,
      banda = f.parNm.duda * k,
      dudaMedida = Math.abs(medido) * med.dudaRelativa,
      error = medido - estimado,
      dentro = Math.abs(error) <= Math.hypot(banda, dudaMedida);
    zonas.push({
      rpm: f.rpm,
      estimadoNm: redondear(estimado, 1),
      medidoNm: redondear(medido, 1),
      bandaNm: redondear(banda, 1),
      dudaMedidaNm: redondear(dudaMedida, 1),
      errorNm: redondear(error, 1),
      dentro,
    });
  }
  /* Train/test por código: si se contrasta con la MISMA medición que calibró el rozamiento vigente,
     no es validación independiente y no puede contar como acierto, aunque caiga dentro de banda. */
  const huellaCal = fisica?.calibracionFriccion?.medicion ?? null,
    independiente = !(huellaCal && huellaCal === huellaMedicion(med));
  const fueraDeBanda = zonas.filter((z) => !z.dentro),
    cobertura = conPar.length ? zonas.length / conPar.length : 0,
    cubreBien = !aceptacion?.cobertura || cobertura >= aceptacion.cobertura,
    aceptado = independiente && zonas.length > 0 && !fueraDeBanda.length && cubreBien;
  const c = JSON.parse(
    JSON.stringify({
      formato: 'titan-banco-virtual-contraste-banco/1',
      origen: 'APORTADO',
      lado,
      lugar: med.lugar,
      banco: med.banco,
      mapa: lado === 'a' ? simulacion.mapaA : simulacion.mapaB,
      zonas,
      cobertura: pct(cobertura),
      aceptacion: aceptacion ?? null,
      independiente,
      aceptado,
      revisar: fueraDeBanda.length > 0,
      fueraDeBanda,
      autorizaEscritura: false,
      avisos: [
        'Contraste del par ABSOLUTO estimado contra una medición de banco; es un dato MEDIDO, no una lectura del coche.',
        ...(independiente
          ? []
          : [
              'No vale para validar: es la misma medición con la que se calibró el rozamiento; usa una medición INDEPENDIENTE.',
            ]),
        ...(zonas.length ? [] : ['El banco no cubre ninguna de las franjas estimadas.']),
        ...(fueraDeBanda.length
          ? [
              'Hay zonas fuera de banda: revisa y valida una NUEVA versión del modelo con una medición INDEPENDIENTE; no se cambia esta predicción.',
            ]
          : []),
        ...(cubreBien ? [] : ['No se alcanza la cobertura exigida.']),
      ],
    }),
  );
  return { ...c, huella: huellaDe(c) };
}
/* Propone una calibración de fricción (factor y dudaRelativa) a partir de una medición de banco de
   MOTOR. No la aplica sola ni usa la misma medición para validar: hay que contrastar con otra. */
function calibrarFriccionDesdeBanco({ simulacion, medicion, fisica }) {
  const med =
    medicion?.formato === 'titan-banco-virtual-dyno/1' ? medicion : validarMedicionBanco(medicion);
  if (med.lugar !== 'motor')
    throw new MapaError('Para calibrar el rozamiento hace falta una medición de banco de MOTOR.');
  if (!fisica?.cilindradaCc) throw new MapaError('Falta la física del coche (cilindrada).');
  const conPar = (simulacion?.franjas ?? []).filter((f) => f.estimable && f.parNm);
  if (conPar.length < 3) throw new MapaError('Hacen falta al menos 3 franjas con par estimado.');
  const factores = [];
  for (const f of conPar) {
    const medido = interpolarCurva(med.puntos, f.rpm);
    if (medido === null) continue;
    // Atribuir TODA la diferencia al rozamiento es un supuesto fuerte: factor = 1 − (medido−estimado)/Tf0.
    const tf0 = parRozamiento({ ...fisica, calibracionFriccion: null }, f.rpm);
    if (!(Math.abs(tf0) > 1e-6)) continue;
    factores.push({ rpm: f.rpm, factor: 1 - (medido - f.parNm.a) / tf0 });
  }
  if (factores.length < 3)
    throw new MapaError('El banco no cubre suficientes franjas para calibrar.');
  const fs = factores.map((x) => x.factor),
    factor = media(fs),
    residuo = desviacion(fs),
    dudaRelativa = Math.max(0.1, redondear(residuo, 3));
  return {
    formato: 'titan-banco-virtual-calibracion-friccion/1',
    origen: 'APORTADO',
    banco: med.banco,
    /* Se guarda la huella de la medición que calibró: así un contraste con ESA MISMA medición se
       detecta y no cuenta como validación (hay que validar con una medición independiente). */
    calibracionFriccion: {
      factor: redondear(factor, 3),
      dudaRelativa,
      medicion: huellaMedicion(med),
    },
    puntos: factores.length,
    cobertura: pct(conPar.length ? factores.length / conPar.length : 0),
    autorizaEscritura: false,
    avisos: [
      'Calibración SUGERIDA del rozamiento desde banco de motor: atribuye toda la diferencia al rozamiento (supuesto fuerte).',
      'Valídala con una medición INDEPENDIENTE antes de darla por buena; no uses la misma para calibrar y validar.',
    ],
  };
}

module.exports = {
  evaluarMapa,
  calibrarModelo,
  actualizarModelo,
  simular,
  congelarPrediccion,
  contrastar,
  estimarLanzadas,
  validarMedicionBanco,
  contrastarBanco,
  calibrarFriccionDesdeBanco,
  resumenHistorial: (historial, config) =>
    resumenHistorial(historial, config).map(({ claros, ...z }) => z),
  buscarVariantes,
  MODELO,
  SUPUESTOS,
};
