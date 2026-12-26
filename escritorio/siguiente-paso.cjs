'use strict';
/* El siguiente paso de un coche: reglas fijas, en orden de seguridad, sobre sus pruebas reales.
   No entrena ningún modelo ni graba nada. Un solo tipo de cambio por vuelta. Orden de trabajo:
   salud, caudalímetro e inyectores, referencia, DISA, medio gas, adaptaciones, mezcla a fondo,
   VANOS, otra vez la mezcla, encendido y calor tras cada subida. */
const {
  LIMITES,
  comparar,
  picadoNuevo,
  sinReaprender,
  conPicado,
  avisa,
  media,
  numero,
} = require('./analisis-tiradas.cjs');

const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  IGA91 = 'ip_iga_ron_91_pl_ivvt__n__maf', // Solo se lee: es el suelo al retirar avance.
  OPTIMO = 'ip_iga_optm_tco_2__n__maf',
  INYECCION = ['ip_ti_tco_2_pl_ivvt_1__n__maf', 'ip_ti_tco_2_pl_ivvt_2__n__maf'],
  ENCENDIDO = ['bajos', 'medios', 'altos', 'consumo'];
/* Protección contra el picado, corte de vueltas y modelo de par: ninguna propuesta los toca. */
const INTOCABLES = Object.freeze([
  'ip_iga_ron_91_',
  'id_iga_dec_knk_',
  'ip_fac_knk_',
  'id_knkwb_',
  'id_knkwe_',
  'id_n_max_',
  'c_n_max_',
  'ip_iga_optm_',
  'ip_tqi_',
]);
/* Si un signo + en la corrección pide más gasolina. Mientras no se compruebe en cada centralita con
   una prueba real, TITÁN no cambia la inyección: al revés, el ajuste empeora la mezcla. */
const SIGNO_VALIDADO = Object.freeze({ MS42: false, MS43: false });
// Con estas piezas entra otro aire: la mezcla de serie ya no se puede dar por buena.
const PIEZAS_AIRE = ['admision-m54b30', 'colectores', 'arboles'];
const ZONAS = [
  { id: 'medios', titulo: 'medios', rpm: [2800, 4500] },
  { id: 'altos', titulo: 'altos', rpm: [4500, 9000] },
  { id: 'bajos', titulo: 'bajos', rpm: [1200, 2800] },
];
const PARAR = [
  'Suena a picado, tironea o se enciende la luz de avería.',
  'La temperatura del motor pasa de ' + LIMITES.refrigeranteParar + ' °C.',
  'La lambda de banda ancha pasa de ' + numero(LIMITES.lambdaMaxima, 2) + ' a fondo.',
];
const COMO_GRABAR =
  'Misma marcha, misma carretera y mismo sentido, de unas 2.500 a 6.000 rpm con el pedal a fondo y el motor caliente. En circuito o en banco.';

const REAPRENDER =
  'No vayas a fondo hasta que las adaptaciones se hayan borrado o reaprendido y estén cerca de 0. Lo aprendido con el mapa de antes se suma al cambio.';
/* Los topes de rendimiento ya no son muros: TITÁN crea igual la propuesta, pero la marca con una
   gravedad. El dueño decide crear el archivo bajo su responsabilidad; nunca se graba desde aquí. */
const RIESGO_GRAVEDAD = { bajo: 'verde', medio: 'ambar', alto: 'rojo' };
const peor = (...g) => (g.includes('rojo') ? 'rojo' : g.includes('ambar') ? 'ambar' : 'verde');
const SEGURO_PICADO =
  'Ni siquiera en verde se garantiza que el motor no pique: el verde solo dice que, con lo medido, el cambio está dentro de lo comprobado. Vigila el picado y la temperatura en cada prueba.';
/* H4: tablas de inyección y de curva del caudalímetro que toca un mapa, para avisar cuando se salta
   entre mapas con mezcla distinta (la centralita tiene que reaprender). */
function tablasMezcla(mapas, mapa) {
  if (!mapas || !mapa?.propuesta) return new Set();
  const p = mapas.abrirSesion(mapa.sesion).propuestas.find((x) => x.numero === mapa.propuesta);
  return new Set(
    (p?.tablas ?? []).map((t) => t.tabla).filter((t) => /^(?:ip_ti_|id_maf_tab)/.test(t)),
  );
}
const distintaMezcla = (mapas, a, b) => {
  if (!mapas) return false;
  const A = tablasMezcla(mapas, a),
    B = tablasMezcla(mapas, b);
  return [...A].some((t) => !B.has(t)) || [...B].some((t) => !A.has(t));
};
/* Las pruebas con las adaptaciones de antes no puntúan, pero su picado o su mezcla pobre sí cuentan. */
const buenas = (g) => g.pruebas.filter((p) => !sinReaprender(p));
// Con la mariposa sola se analiza, pero de ahí no sale ningún pedido.
const conPedal = (g) => buenas(g).filter((p) => p.analisis.mando === 'pedal');
const contar = (pruebas) => pruebas.reduce((n, p) => n + p.analisis.validas, 0);
const validas = (g) => contar(buenas(g));
const nombre = (m) => (m.propuesta ? 'la propuesta ' + m.propuesta : 'el mapa original');
const ids = (...g) => g.flatMap((x) => x?.pruebas.map((p) => p.id) ?? []);
const publico = ({ sesion, propuesta, sha256 }) => ({ sesion, propuesta, sha256 });

/* ---------- Qué mapa va ganando ---------- */
function agrupar(pruebas) {
  const grupos = new Map();
  for (const p of pruebas) {
    const g = grupos.get(p.mapa.sha256) ?? { sha256: p.mapa.sha256, mapa: p.mapa, pruebas: [] };
    g.pruebas.push(p);
    grupos.set(p.mapa.sha256, g);
  }
  return [...grupos.values()];
}
/* En el mapa de partida puede haber picado leve de serie: solo cuenta el fuerte o el aviso. */
function problemas(g, base) {
  const esBase = !base || g === base;
  const zonas = picadoNuevo(g.pruebas, esBase ? [] : base.pruebas).filter(
    (z) => !esBase || g !== base || z.grados >= LIMITES.picadoFuerte,
  );
  return {
    zonas,
    aviso: avisa(g.pruebas) && (esBase || !avisa(base.pruebas)),
    pobre: g.pruebas.some((p) => p.analisis.mezcla.pobre),
    inyector: g.pruebas.some((p) => p.analisis.mezcla.inyectorLleno.length),
  };
}
const sano = (x) => !x.zonas.length && !x.aviso && !x.pobre && !x.inyector;
function clasificar(pruebas) {
  const grupos = agrupar(pruebas),
    actual = pruebas.length ? grupos.find((g) => g.pruebas.includes(pruebas.at(-1))) : null,
    base = grupos.find((g) => g.mapa.propuesta === null) ?? null;
  const elegir = (sin) => {
    let mejor = null;
    for (const g of base ? [base, ...grupos.filter((x) => x !== base)] : [])
      if (g !== sin && validas(g) >= LIMITES.tiradasMinimas && sano(problemas(g, base)))
        if (!mejor || comparar(buenas(mejor), buenas(g)).resultado === 'mejor') mejor = g;
    return mejor;
  };
  return { grupos, actual, base, mejor: elegir(null), anterior: elegir(actual) };
}

/* ---------- Construir el pedido ---------- */
class SinPedido extends Error {}
const soporta = (eje, i, a, z = a) =>
  z >= (eje[i - 1] ?? -Infinity) && a <= (eje[i + 1] ?? Infinity);
function interpolar(t, rpm, aire) {
  const sitio = (eje, v) => {
    const i = Math.min(
      Math.max(
        eje.findLastIndex((x) => x <= v),
        0,
      ),
      eje.length - 2,
    );
    return [i, Math.min(Math.max((v - eje[i]) / (eje[i + 1] - eje[i] || 1), 0), 1)];
  };
  const [i, a] = sitio(t.rpm, rpm),
    [j, b] = sitio(t.aire, aire),
    z = t.ahora;
  return (
    (z[i][j] * (1 - b) + z[i][j + 1] * b) * (1 - a) +
    (z[i + 1][j] * (1 - b) + z[i + 1][j + 1] * b) * a
  );
}
async function leerTabla(mapas, mapa, tabla) {
  const t = await mapas.tabla({
    sesion: mapa.sesion,
    tabla,
    ...(mapa.propuesta ? { propuesta: mapa.propuesta } : {}),
  });
  const ejes = [t.filas?.valores, t.columnas?.valores];
  if (ejes.some((e) => !Array.isArray(e) || e.length < 2 || e.some((v) => typeof v !== 'number')))
    throw new SinPedido('La tabla ' + tabla + ' de este mapa no trae sus ejes.');
  return {
    rpm: ejes[0],
    aire: ejes[1],
    antes: t.valores,
    ahora: t.propuesta ?? t.valores,
    paso: t.paso || 0.01,
  };
}
function pedidoDe(mapas, mapa) {
  if (!mapa.propuesta) return {};
  const p = mapas.abrirSesion(mapa.sesion).propuestas.find((x) => x.numero === mapa.propuesta);
  if (!p?.pedido) throw new SinPedido('No encuentro qué se pidió en la propuesta anterior.');
  return p.pedido;
}
/* TITÁN calcula siempre desde el original de la sesión. Por eso el pedido nuevo repite lo que ya
   llevaba el mapa y cambia solo las casillas de esta vuelta. */
async function pedidoCasillas(mapas, mapa, nuevas) {
  const previo = pedidoDe(mapas, mapa),
    tocadas = new Set(nuevas.map((n) => n.tabla)),
    pedido = { ...previo };
  let fijas = (previo.casillas ?? []).filter((c) => !tocadas.has(c.tabla));
  const copiar = [...tocadas];
  if (tocadas.has(IGA98) && previo.rendimiento) {
    // Estos objetivos volverían a subir el avance: se cambian por las casillas que dejaron.
    pedido.rendimiento = previo.rendimiento.filter((o) => !ENCENDIDO.includes(o));
    if (previo.rendimiento.includes('consumo')) {
      const p = mapas.abrirSesion(mapa.sesion).propuestas.find((x) => x.numero === mapa.propuesta);
      copiar.push(...(p.tablas ?? []).map((t) => t.tabla).filter((t) => /^ip_t_puc_deacc/.test(t)));
    }
    if (!pedido.rendimiento.length) delete pedido.rendimiento;
  }
  for (const tabla of copiar) {
    const t = await leerTabla(mapas, mapa, tabla);
    fijas = fijas.filter((c) => c.tabla !== tabla);
    t.ahora.forEach((f, fila) =>
      f.forEach((valor, columna) => {
        const n = nuevas.find((x) => x.tabla === tabla && x.fila === fila && x.columna === columna);
        if (n) fijas.push(n);
        else if (valor !== t.antes[fila][columna]) fijas.push({ tabla, fila, columna, valor });
      }),
    );
  }
  if (fijas.length > 600) throw new SinPedido('El cambio pasa de 600 casillas.');
  pedido.casillas = fijas;
  return pedido;
}
/* H2: un cambio no se repite casilla a casilla. Devuelve las casillas que ningún mapa fallido
   llevaba ya (con ese cambio o uno mayor); las que sí, se descartan una a una, no todas o ninguna. */
async function noProbadas(mapas, fallidos, tabla, ahora, nuevas) {
  const tablas = [];
  for (const g of fallidos) {
    const t = await leerTabla(mapas, g.mapa, tabla).catch(() => null);
    if (t) tablas.push(t);
  }
  const llevaba = (t, n) => {
    const quiere = n.valor - ahora[n.fila][n.columna],
      hizo = t.ahora[n.fila]?.[n.columna] - ahora[n.fila][n.columna];
    return hizo * Math.sign(quiere) >= Math.abs(quiere) - 1e-6;
  };
  return nuevas.filter((n) => !tablas.some((t) => llevaba(t, n)));
}
async function terminar(mapas, mapa, pedido) {
  if ((pedido.casillas ?? []).some((c) => INTOCABLES.some((x) => String(c.tabla).startsWith(x))))
    throw new SinPedido('El mapa anterior cambia una protección. TITÁN no sigue sobre él.');
  const r = await mapas.probar({ sesion: mapa.sesion, pedido });
  if (r.iguales) throw new SinPedido('El cambio no mueve ninguna casilla.');
  return { pedido, sesion: mapa.sesion };
}

async function retirar(mapas, mapa, zonas) {
  if (zonas.some((z) => !z.carga)) throw new SinPedido('No se grabó con cuánta carga pica.');
  const t = await leerTabla(mapas, mapa, IGA98),
    proteccion = await leerTabla(mapas, mapa, IGA91),
    n = Math.ceil(LIMITES.retirarAvance / t.paso - 1e-6),
    nuevas = [];
  let cabe = true;
  t.ahora.forEach((f, fila) =>
    f.forEach((v, columna) => {
      if (
        !zonas.some((z) => soporta(t.rpm, fila, ...z.rpm) && soporta(t.aire, columna, ...z.carga))
      )
        return;
      const suelo = Math.max(
          t.antes[fila][columna] - LIMITES.retirarMaximo,
          interpolar(proteccion, t.rpm[fila], t.aire[columna]),
        ),
        valor = v - n * t.paso;
      if (valor < suelo - 1e-6) cabe = false;
      nuevas.push({ tabla: IGA98, fila, columna, valor });
    }),
  );
  if (!cabe || !nuevas.length)
    throw new SinPedido(
      'No cabe quitar más: quedaría ' +
        LIMITES.retirarMaximo +
        '° bajo el original o por debajo del mapa de gasolina 91. Busca la causa del picado fuera del mapa.',
    );
  return terminar(mapas, mapa, await pedidoCasillas(mapas, mapa, nuevas));
}
/* Sube donde el motor pasó a fondo, por debajo del óptimo de BMW y con tope. Donde hay picado medido
   no sube (eso no se relaja). Comprobar el picado y el avance medido no bloquea: si faltan, la subida
   sale en ámbar o rojo (lo decide quien llama) en vez de callarse. */
async function subir(mapas, g, base, fallidos) {
  const fuente = conPedal(g);
  if (contar(fuente) < LIMITES.tiradasMinimas)
    throw new SinPedido('Faltan tiradas buenas con el pedal grabado.');
  const t = await leerTabla(mapas, g.mapa, IGA98),
    optimo = await leerTabla(mapas, g.mapa, OPTIMO),
    tiradas = fuente
      .flatMap((p) => p.analisis.tiradas)
      .filter((x) => x.valida && (x.admision === null || x.admision <= LIMITES.admisionSubir)),
    franjas = tiradas.flatMap((x) => x.franjas),
    // H2: el picado leve cuenta en todos los mapas que llevaban estas piezas, también los fallidos.
    golpes = [g, base, ...fallidos]
      .flatMap((x) => x.pruebas)
      .flatMap((p) => p.analisis.picado.leves);
  if (!tiradas.length)
    throw new SinPedido(
      'No hay tiradas buenas con la admisión a ' + LIMITES.admisionSubir + ' °C como mucho.',
    );
  const opciones = [];
  for (const z of ZONAS) {
    const candidatas = [];
    t.ahora.forEach((f, fila) => {
      if (t.rpm[fila] < z.rpm[0] || t.rpm[fila] >= z.rpm[1]) return;
      f.forEach((v, columna) => {
        // El motor pasó a fondo y bajo carga por esta casilla, con o sin picado grabado.
        const paso = franjas.filter(
          (x) =>
            x.carga && soporta(t.rpm, fila, x.desde, x.hasta) && soporta(t.aire, columna, x.carga),
        );
        if (!paso.length) return;
        const picaba = golpes.some(
          (x) =>
            soporta(t.rpm, fila, ...x.rpm) && (!x.carga || soporta(t.aire, columna, ...x.carga)),
        );
        if (picaba) return;
        const cabe = Math.min(
          LIMITES.subirAvance,
          interpolar(optimo, t.rpm[fila], t.aire[columna]) - LIMITES.margenOptimo - v,
          t.antes[fila][columna] + LIMITES.subirMaximo - v,
        );
        const n = Math.floor(cabe / t.paso + 1e-6);
        if (n < 1) return;
        // H3: solo es verde si hay avance medido cerca del de la tabla (±1°, criterio propio).
        const cerca = paso.some(
          (x) => x.avance !== null && Math.abs(x.avance - v) <= LIMITES.avanceTolerancia,
        );
        candidatas.push({
          tabla: IGA98,
          fila,
          columna,
          valor: v + n * t.paso,
          paso: n * t.paso,
          cerca,
        });
      });
    });
    const quedan = await noProbadas(mapas, fallidos, IGA98, t.ahora, candidatas);
    if (quedan.length)
      opciones.push({ z, nuevas: quedan, suma: quedan.reduce((s, c) => s + c.paso, 0) });
  }
  const o = opciones.sort((a, b) => b.suma - a.suma)[0];
  if (!o) return null;
  const avanceMedido = o.nuevas.every((c) => c.cerca);
  const limpias = o.nuevas.map(({ paso, cerca, ...c }) => c);
  return {
    zona: o.z.titulo,
    avanceMedido,
    ...(await terminar(mapas, g.mapa, await pedidoCasillas(mapas, g.mapa, limpias))),
  };
}
/* Nuevo tiempo = actual × (1 + corrección), con tope por vuelta y en total, suavizado y solo en
   celdas estables. Quitar gasolina exige haber medido la mezcla a fondo con banda ancha. */
async function ajustarInyeccion(mapas, g, fallidos, { familia, validado, mezclaMedida }) {
  if (validado[familia] !== true)
    throw new SinPedido(
      'Sin pedido: en la ' +
        familia +
        ' falta comprobar si una corrección positiva añade o quita gasolina. Mientras, mira fugas de aire, caudalímetro y presión de gasolina.',
    );
  if (
    g.mapa.cambiaMezcla &&
    conPedal(g).at(-1)?.analisis.mezcla.adaptacion.includes(null) !== false
  )
    throw new SinPedido(
      'El mapa ya cambia la mezcla y no se han medido las adaptaciones de las dos bancadas.',
    );
  const celdas = conPedal(g).flatMap((p) => p.analisis.mezcla.parcial.celdas),
    nuevas = [];
  let probada = false,
    baja = false,
    tope = false;
  for (const [banco, tabla] of INYECCION.entries()) {
    const t = await leerTabla(mapas, g.mapa, tabla);
    const pide = t.ahora.map((f, i) =>
      f.map((_, j) =>
        media(
          celdas
            .filter(
              (c) =>
                c.correccion[banco] !== null &&
                soporta(t.rpm, i, c.rpm) &&
                soporta(t.aire, j, c.carga),
            )
            .map((c) => c.correccion[banco]),
        ),
      ),
    );
    const suyas = [];
    pide.forEach((f, fila) =>
      f.forEach((c, columna) => {
        if (!Number.isFinite(c)) return;
        const vecinas = [
          pide[fila - 1]?.[columna],
          pide[fila + 1]?.[columna],
          f[columna - 1],
          f[columna + 1],
        ].filter(Number.isFinite);
        const suave = (vecinas.length ? (c + media(vecinas)) / 2 : c) / 100,
          v = t.ahora[fila][columna],
          k = Math.min(Math.max(suave, -LIMITES.inyeccionPaso), LIMITES.inyeccionPaso),
          limite = t.antes[fila][columna] * (1 + Math.sign(k) * LIMITES.inyeccionMaxima),
          cabe = k > 0 ? Math.min(v * k, limite - v) : Math.max(v * k, limite - v),
          pasos = Math.trunc(cabe / t.paso + Math.sign(k) * 1e-6);
        if (k < 0 && !mezclaMedida) baja = true;
        else if (pasos * k > 0) suyas.push({ tabla, fila, columna, valor: v + pasos * t.paso });
        else if (Math.abs(v * k) >= t.paso) tope = true;
      }),
    );
    const pend = await noProbadas(mapas, fallidos, tabla, t.ahora, suyas);
    if (suyas.length && !pend.length) probada = true;
    else nuevas.push(...pend);
  }
  if (!nuevas.length && probada) return null;
  if (!nuevas.length)
    throw new SinPedido(
      baja
        ? 'Quitar gasolina pide antes una prueba a fondo con banda ancha.'
        : tope
          ? 'Ya se ha cambiado un ' +
            LIMITES.inyeccionMaxima * 100 +
            ' % sobre el original, que es el tope: el problema no es el mapa.'
          : 'No sale ningún cambio.',
    );
  return terminar(mapas, g.mapa, await pedidoCasillas(mapas, g.mapa, nuevas));
}

/* ---------- Decidir ---------- */
/* «validado» solo lo cambian las pruebas automáticas. */
async function siguientePaso({ ficha, pruebas, mapas = null, validado = SIGNO_VALIDADO }) {
  const c = clasificar(pruebas),
    { actual, base, mejor, anterior } = c,
    ultima = pruebas.at(-1),
    tiene = (p) => ficha.piezas.some((x) => x.tipo === p);
  const generales =
    ultima?.mapa.cambiaMezcla && ultima.analisis.mezcla.adaptacion.includes(null)
      ? [
          'Este mapa cambia la mezcla y no se han medido las adaptaciones. ' + REAPRENDER,
          'Hasta medirlas, TITÁN no pide más cambios de mezcla.',
        ]
      : [];
  const paso = (
    id,
    que,
    porque,
    { avisos = [], gravedad, ganancia, queMedir = [], motivos = [], ...mas } = {},
  ) => ({
    paso: id,
    que,
    porque,
    riesgo: 'bajo',
    gravedad: gravedad ?? RIESGO_GRAVEDAD[mas.riesgo ?? 'bajo'],
    ganancia: ganancia ?? 'no se puede estimar',
    queMedir,
    motivos,
    evidencias: ids(actual),
    pedidoSugerido: null,
    sesion: null,
    mapaRecomendado: null,
    pararCuando: PARAR,
    avisos: [...generales, ...avisos],
    ...mas,
  });
  const averias = ultima?.condiciones.averias ?? null;
  // Manda la última prueba a medio gas: así, una vez arreglado, se puede seguir.
  const parcial = actual?.pruebas.findLast((p) =>
    p.analisis.mezcla.parcial.media.some((v) => v !== null),
  );
  /* El pedido se calcula siempre que se pueda. Las averías, el picado o el calor ya no lo callan:
     salen como gravedad. Solo callan lo que impide calcularlo: faltar los mapas o el pedal. */
  const conPedido = async (calcular) => {
    if (!mapas) return { sinPedido: 'Falta abrir los mapas para calcular el cambio.' };
    if (ultima.analisis.mando !== 'pedal')
      return { sinPedido: 'Falta el pedal en la grabación. Con la mariposa sola no se pide nada.' };
    try {
      const r = await calcular();
      return (
        r && {
          pedidoSugerido: r.pedido,
          sesion: r.sesion,
          zona: r.zona,
          avanceMedido: r.avanceMedido,
        }
      );
    } catch (e) {
      return { sinPedido: e.message };
    }
  };
  /* Condiciones de motor que, cuando hay una propuesta, suben su gravedad. El dueño puede crearla
     igual bajo su responsabilidad; en rojo la pantalla le pide una confirmación extra. */
  function riesgosMotor() {
    const motivos = [],
      queMedir = [];
    let gravedad = 'verde';
    const rojo = (m, q) => {
      gravedad = 'rojo';
      motivos.push(m);
      if (q) queMedir.push(q);
    };
    if (averias === null)
      rojo(
        'No se han leído las averías: no se puede descartar que el motor esté tocado.',
        'Lee las averías del motor y apúntalas con la prueba.',
      );
    else if (averias > 0)
      rojo('Hay ' + averias + ' averías guardadas.', 'Arréglalas antes de tocar el mapa.');
    if (parcial?.analisis.mezcla.averia)
      rojo(
        'Hay señales de avería a medio gas.',
        'Busca la avería: fugas de aire, caudalímetro, presión de gasolina y sondas.',
      );
    return { gravedad, motivos, queMedir };
  }
  const volver = (id, porque, mas = {}) => {
    const destino =
      anterior?.mapa ??
      (actual.mapa.propuesta && { ...actual.mapa, propuesta: null, sha256: base?.sha256 ?? null });
    if (!destino)
      return paso(
        id,
        'No sigas dando gas a fondo con este mapa.',
        porque +
          ' Es el mapa original: mira gasolina, bujías, bobinas, fugas de aire y temperatura antes de tocar nada.',
        { riesgo: 'alto', ...mas },
      );
    // H4: avisar cuando se salta entre mapas con distinta inyección o curva de caudalímetro.
    const avisoMezcla = distintaMezcla(mapas, actual?.mapa, destino)
      ? ['El mapa de antes y este cambian la mezcla de forma distinta. ' + REAPRENDER]
      : [];
    return paso(id, 'Vuelve a ' + nombre(destino) + ', el último bueno.', porque, {
      riesgo: 'medio',
      evidencias: ids(anterior, actual),
      mapaRecomendado: publico(destino),
      ...mas,
      avisos: [...avisoMezcla, ...(mas.avisos ?? [])],
    });
  };

  if (actual) {
    const x = problemas(actual, base),
      zonas = x.zonas
        .map((z) => z.desde + '-' + z.hasta + ' rpm (' + numero(z.grados) + '°)')
        .join(', ');
    const fuerte = x.zonas.some((z) => z.grados >= LIMITES.picadoFuerte);
    if (x.aviso || fuerte)
      return volver(
        'volver',
        fuerte ? 'Picado fuerte en ' + zonas + '.' : 'Se encendió el aviso de picado.',
        { riesgo: 'alto' },
      );
    // La mezcla y los inyectores van antes: una mezcla pobre también hace picar.
    if (x.pobre)
      return volver(
        'mezcla-pobre',
        'La lambda pasa de ' + numero(LIMITES.lambdaMaxima, 2) + ' a fondo: falta gasolina.',
        { riesgo: 'alto' },
      );
    if (x.inyector)
      return volver(
        'inyectores',
        'Los inyectores pasan del ' + LIMITES.inyectorMaximo + ' % de ciclo: no dan para más.',
        { riesgo: 'alto' },
      );
    if (ultima.analisis.demasiadoCaliente)
      return paso(
        'salud',
        'Para y busca por qué se calienta el motor.',
        'En la última prueba pasó de ' +
          LIMITES.refrigeranteParar +
          ' °C. Mira nivel, termostato, bomba y ventilador.',
        { riesgo: 'alto' },
      );
    if (x.zonas.length) {
      const motor = riesgosMotor();
      return paso(
        'retirar-avance',
        'Quita ' + numero(LIMITES.retirarAvance) + '° de avance donde pica.',
        'Hay picado repetido en ' + zonas + ', más que en la referencia.',
        {
          riesgo: 'medio',
          // Quitar avance es prudente, pero sigue siendo un cambio: ámbar, o rojo si hay dudas de motor.
          gravedad: peor('ambar', motor.gravedad),
          motivos: ['Picado repetido en ' + zonas + '.', ...motor.motivos],
          queMedir: motor.queMedir,
          mapaRecomendado: anterior && publico(anterior.mapa),
          ...(await conPedido(() => retirar(mapas, actual.mapa, x.zonas))),
          avisos: ['Hasta grabar el mapa nuevo, no vayas a fondo. O vuelve al último bueno.'],
        },
      );
    }
  }
  if (parcial?.analisis.mezcla.averia)
    return paso(
      'salud',
      'Busca la avería antes de tocar el mapa.',
      parcial.analisis.mezcla.motivosAveria.join(' ') +
        ' Mira fugas de aire, caudalímetro, presión de gasolina y sondas.',
      { avisos: ['Cuando esté arreglado, graba otra vez a medio gas.'] },
    );
  if (ficha.caudalimetro === 'm54b30' && !ficha.curvaCaudalimetro)
    return paso(
      'curva-caudalimetro',
      'Pasa primero al mapa la curva completa del caudalímetro del M54B30.',
      'Con otro caudalímetro la centralita mide mal el aire, y con él fallan la mezcla y el encendido. Van las tablas id_maf_tab e id_maf_tab__v_maf_1__v_maf_2.',
      { riesgo: 'alto', avisos: ['Cuando esté puesta, márcalo en la ficha.', REAPRENDER] },
    );
  if (ficha.inyectores === 'otros' && !ficha.inyectoresAjustados)
    return paso(
      'ajuste-inyectores',
      'Ajusta primero el mapa a los inyectores que llevas.',
      'Con otro caudal de inyector toda la mezcla sale cambiada.',
      { riesgo: 'alto', avisos: ['Cuando esté hecho, márcalo en la ficha.', REAPRENDER] },
    );
  if (ultima && sinReaprender(ultima))
    return paso(
      'adaptaciones',
      'Borra las adaptaciones o deja que la centralita reaprenda, y mide otra vez.',
      'El mapa cambia la mezcla y siguen altas (' +
        ultima.analisis.mezcla.adaptacion
          .filter((v) => v !== null)
          .map((v) => numero(v) + ' %')
          .join(' y ') +
        '). Lo medido así no vale para juzgar el mapa.',
      {
        riesgo: 'alto',
        avisos: [
          REAPRENDER,
          'Si después de reaprender vuelven a subir, el cambio no basta o hay una avería: vuelve al mapa anterior.',
        ],
      },
    );
  const faltan = LIMITES.tiradasReferencia - (base ? validas(base) : 0);
  const referencia = () =>
    paso(
      'referencia',
      'Graba ' + faltan + ' tiradas buenas con el mapa original de la sesión.',
      base
        ? 'Aún no hay ' + LIMITES.tiradasReferencia + ' para saber cuánto varían entre sí.'
        : 'Sin una referencia de este coche, con estas piezas, no se sabe si algo mejora.',
      { evidencias: ids(base), avisos: [COMO_GRABAR] },
    );
  if (!actual) return referencia();
  const suelta = ultima.analisis.picado.zonas.find((z) => !z.real);
  if (suelta && actual !== base)
    return paso(
      'repetir',
      'Repite la tirada con este mismo mapa.',
      'Una sola muestra marca picado hacia ' + suelta.desde + ' rpm. Hay que ver si se repite.',
      { riesgo: 'medio', avisos: [COMO_GRABAR] },
    );
  // Una grabación solo a medio gas también sirve: no se le pide una tirada.
  const soloParcial = !ultima.analisis.tiradas.length && ultima === parcial;
  if (!ultima.analisis.validas && !soloParcial) {
    const motivos = [
      ...new Map(
        ultima.analisis.tiradas.flatMap((t) => t.motivos).map((m) => [m.codigo, m]),
      ).values(),
    ];
    return paso(
      'repetir',
      motivos.some((m) => m.codigo === 'lento')
        ? 'Repite la tirada con un registro más rápido.'
        : 'Repite la tirada.',
      'La última prueba no sirve. ' +
        (motivos.map((m) => m.texto).join(' ') || ultima.analisis.avisos[0]),
      { evidencias: [ultima.id], avisos: [COMO_GRABAR] },
    );
  }
  if (faltan > 0) return referencia();
  if (validas(actual) < LIMITES.tiradasMinimas)
    return paso(
      'repetir',
      'Graba ' +
        (LIMITES.tiradasMinimas - validas(actual)) +
        ' tiradas más con ' +
        nombre(actual.mapa) +
        '.',
      'Con menos de ' + LIMITES.tiradasMinimas + ' tiradas no se distingue una mejora del ruido.',
      { avisos: [COMO_GRABAR] },
    );
  if (!mejor) return volver('volver', 'Ningún mapa probado está libre de problemas.');
  if (mejor !== actual) {
    const r = comparar(buenas(mejor), buenas(actual));
    if (r.resultado === 'no comparable')
      return paso(
        'repetir',
        'Repite las tiradas de los dos mapas en las mismas condiciones.',
        r.porque,
        { evidencias: ids(mejor, actual), avisos: [COMO_GRABAR] },
      );
    // H4: avisar cuando el mapa de ahora y al que se vuelve cambian la mezcla de forma distinta.
    const avisoMezcla = distintaMezcla(mapas, actual.mapa, mejor.mapa)
      ? ['El mapa de ahora y este cambian la mezcla de forma distinta. ' + REAPRENDER]
      : [];
    return paso(
      'volver',
      'Vuelve a ' + nombre(mejor.mapa) + ', el último bueno.',
      (r.resultado === 'igual' ? 'El cambio no se nota y se deshace. ' : '') + r.porque,
      {
        evidencias: ids(mejor, actual),
        mapaRecomendado: publico(mejor.mapa),
        avisos: [...avisoMezcla, 'Graba una prueba con él para seguir desde ahí.'],
      },
    );
  }

  /* Desde aquí el mapa puesto es el mejor y está sano: toca un único cambio pequeño. */
  const fallidos = c.grupos.filter((g) => g !== mejor && g !== base),
    cambia = (id, que, porque, mas) =>
      paso(id, que, porque, { riesgo: 'medio', evidencias: ids(mejor), ...mas });
  const pedidos = [],
    ofrece = {};
  if (mapas)
    try {
      for (const g of c.grupos) pedidos.push(pedidoDe(mapas, g.mapa));
      for (const m of (await mapas.mejoras({ sesion: mejor.mapa.sesion })).mejoras)
        ofrece[m.id] = m.estado;
    } catch {}
  const probado = (lista, id) => pedidos.some((p) => p[lista]?.includes(id));
  const anadir = (lista, id) => () => {
    const p = pedidoDe(mapas, mejor.mapa);
    return terminar(mapas, mejor.mapa, { ...p, [lista]: [...(p[lista] ?? []), id] });
  };
  const motor = riesgosMotor();
  const mezclaMedida = buenas(mejor).every((p) => !p.analisis.validas || p.analisis.mezcla.medida);
  const otroAire = ficha.piezas.some((x) => PIEZAS_AIRE.includes(x.tipo));

  if (ofrece.disa === 'recomendada' && !probado('mejoras', 'disa'))
    return cambia(
      'disa',
      'Prueba la mejora de la DISA.',
      'Es el siguiente paso del orden de trabajo y no toca ni avance ni mezcla.',
      {
        gravedad: motor.gravedad,
        motivos: motor.motivos,
        queMedir: motor.queMedir,
        ...(await conPedido(anadir('mejoras', 'disa'))),
        avisos: tiene('admision-m54b30')
          ? [
              'El cruce de la DISA entre 3.000 y 4.500 rpm está sin confirmar. Se decide con tiradas de válvula fija larga y fija corta.',
            ]
          : [],
      },
    );

  const celdas = buenas(mejor).flatMap((p) => p.analisis.mezcla.parcial.celdas);
  if (celdas.some((x) => x.correccion.some((v) => Math.abs(v ?? 0) > LIMITES.correccionObjetivo))) {
    const p = await conPedido(() =>
      ajustarInyeccion(mapas, mejor, fallidos, {
        familia: ficha.familia,
        validado,
        mezclaMedida,
      }),
    );
    if (p)
      return cambia(
        'inyeccion-parcial',
        p.pedidoSugerido
          ? 'Ajusta la inyección a medio gas, un ' + LIMITES.inyeccionPaso * 100 + ' % como mucho.'
          : 'Resuelve la mezcla a medio gas antes de seguir.',
        'La centralita corrige más de un ' +
          LIMITES.correccionObjetivo +
          ' % en zonas estables. Lo normal es menos.',
        {
          gravedad: peor('ambar', motor.gravedad),
          motivos: [...(p.sinPedido ? [p.sinPedido] : []), ...motor.motivos],
          queMedir: motor.queMedir,
          ...p,
          avisos: p.pedidoSugerido ? [REAPRENDER] : [],
        },
      );
  }

  /* Enriquecer la mezcla a fondo si va muy rica. TITÁN da el factor por franja; pasarlo a casillas
     depende de la escala de ip_ti_fl__n, que no está confirmada, así que no calcula las casillas. */
  const factores = buenas(mejor)
    .flatMap((p) => p.analisis.tiradas.filter((t) => t.valida).flatMap((t) => t.franjas))
    .filter((f) => f.lambda && f.lambda < LIMITES.lambdaMinima)
    .map((f) => ({
      desde: f.desde,
      hasta: f.hasta,
      lambda: f.lambda,
      // Lo que queda hasta el objetivo se hace en varias vueltas, con el tope de un 3 %.
      factor: Math.max(
        Number((f.lambda / LIMITES.lambdaObjetivo).toFixed(3)),
        LIMITES.mezclaFactor,
      ),
    }));
  if (factores.length)
    return cambia(
      'mezcla-a-fondo',
      'Acerca la mezcla a fondo a lambda ' + numero(LIMITES.lambdaObjetivo, 2) + '.',
      'Va más rica de ' + numero(LIMITES.lambdaMinima, 2) + ' en alguna franja.',
      {
        factores,
        // H6: con «factor» ya capado al 3 %, la fórmula a fondo es f nueva = (1 + f) × factor − 1.
        formula: '(1 + f) * factor - 1',
        gravedad: peor('ambar', motor.gravedad),
        motivos: motor.motivos,
        queMedir: [
          'Confirma en tu versión cómo suma ip_ti_fl__n para pasar el factor por franja a casillas.',
          ...motor.queMedir,
        ],
        sinPedido:
          'TITÁN da el factor por franja, pero no el cambio de casillas. ' +
          (ficha.familia === 'MS42'
            ? 'En la MS42 las fuentes se contradicen sobre la escala de ip_ti_fl__n.'
            : 'Falta confirmar cómo suma ip_ti_fl__n en la MS43.'),
        avisos: ['No quites más de un 3 % por vuelta y mide después de cada cambio.'],
      },
    );

  if (
    ofrece.vanos === 'recomendada' &&
    !otroAire &&
    mezclaMedida &&
    !probado('rendimiento', 'vanos')
  )
    return cambia(
      'vanos',
      'Prueba el ajuste de VANOS de MS4X.',
      'Es el siguiente paso del orden de trabajo para el 3.0 M54.',
      {
        gravedad: motor.gravedad,
        motivos: motor.motivos,
        queMedir: motor.queMedir,
        ...(await conPedido(anadir('rendimiento', 'vanos'))),
        avisos: ['En carretera no se distingue un cambio pequeño de VANOS: mídelo en banco.'],
      },
    );

  /* Subir avance: ya no hay muro. Se ofrece siempre el pedido (cuando se puede calcular) y la
     gravedad dice en qué condiciones; en rojo, el dueño lo crea bajo su responsabilidad. */
  const s = await conPedido(() => subir(mapas, mejor, base, fallidos));
  if (!s)
    return paso(
      'terminado',
      'Quédate con ' + nombre(mejor.mapa) + '.',
      'No queda ningún cambio prudente que probar con estas piezas y estos datos.',
      {
        mapaRecomendado: publico(mejor.mapa),
        gravedad: peor('verde', motor.gravedad),
        motivos: motor.motivos,
        queMedir: motor.queMedir,
      },
    );
  const picadoFalta = buenas(mejor).some((p) => p.analisis.validas && !p.analisis.picado.medido);
  const calor = buenas(mejor).some((p) =>
    p.analisis.tiradas.some((t) => t.valida && t.admision >= LIMITES.admisionCalor),
  );
  const subido = await Promise.resolve(mapas && leerTabla(mapas, mejor.mapa, IGA98))
    .then((t) => !!t && t.ahora.some((f, i) => f.some((v, j) => v > t.antes[i][j] + 1e-6)))
    .catch(() => false);
  const sobrecalienta = buenas(mejor).some((p) => p.analisis.demasiadoCaliente);
  const motivos = [...motor.motivos],
    queMedir = [...motor.queMedir];
  let gravedad = motor.gravedad;
  const rojo = (m, q) => {
    gravedad = 'rojo';
    motivos.push(m);
    if (q) queMedir.push(q);
  };
  const ambar = (m, q) => {
    gravedad = peor(gravedad, 'ambar');
    motivos.push(m);
    if (q) queMedir.push(q);
  };
  // H8: con el aviso de picado encendido en cualquier mapa, subir avance es rojo.
  if (avisa(pruebas))
    rojo('Se encendió el aviso de picado en alguna prueba: con el aviso activo no se sube avance.');
  if (sobrecalienta)
    rojo(
      'El motor pasó de ' + LIMITES.refrigeranteParar + ' °C en alguna prueba.',
      'Arregla la refrigeración antes de pedir más avance.',
    );
  if (picadoFalta)
    rojo(
      'No se ha grabado el retraso por picado: no se puede comprobar que no pique. El fichero de BMW solo da la tensión de los sensores, y de ahí no salen los grados.',
      'Graba el retraso por picado de los seis cilindros.',
    );
  if (!mezclaMedida)
    rojo(
      'No se ha medido la mezcla a fondo con banda ancha: una mezcla pobre también hace picar.',
      ficha.bandaAncha
        ? 'Graba la lambda de la banda ancha junto a la tirada.'
        : 'Monta una sonda de banda ancha y mide la mezcla a fondo.',
    );
  if (ficha.gasolina < LIMITES.gasolinaMinima)
    rojo(
      'El mapa de avance que se ajusta es el de 98 octanos y llevas ' + ficha.gasolina + '.',
      'Usa gasolina de 98 octanos o más.',
    );
  if (s.pedidoSugerido && !s.avanceMedido)
    ambar(
      'No está medido el avance real en alguna casilla que se sube, o no coincide con el de la tabla (±' +
        numero(LIMITES.avanceTolerancia) +
        '°).',
      'Graba el avance real y comprueba que coincide con el de la tabla.',
    );
  if (!calor)
    ambar(
      'Falta una tirada con el aire caliente (de ' +
        LIMITES.admisionCalor +
        ' a ' +
        LIMITES.admisionMaxima +
        ' °C): el picado sale con calor' +
        (subido ? ' y este mapa ya lleva más avance.' : '.'),
      'Repite la prueba un día de calor.',
    );
  return cambia(
    'subir-avance',
    s.pedidoSugerido
      ? 'Sube como mucho ' +
          numero(LIMITES.subirAvance, 2) +
          '° de avance' +
          (s.zona ? ' en ' + s.zona : '') +
          '. Nada más en esta vuelta.'
      : 'Prepara la subida de avance: aún falta el dato para calcularla.',
    'El mapa va bien y no pica más que la referencia. Queda margen hasta el óptimo de BMW.',
    {
      ...s,
      riesgo: gravedad === 'rojo' ? 'alto' : 'medio',
      gravedad,
      motivos,
      queMedir,
      avisos: [
        SEGURO_PICADO,
        'Antes de grabar: +' +
          numero(LIMITES.subirAvance, 2) +
          '° casi nunca se distingue en carretera. Si no puedes medirlo en banco, no merece la pena.',
        'Después toca repetir la prueba con calor, antes de subir más.',
      ],
    },
  );
}

module.exports = {
  siguientePaso,
  clasificar,
  INTOCABLES,
  PIEZAS_AIRE,
  SIGNO_VALIDADO,
  buenas,
  validas,
  problemas,
};
