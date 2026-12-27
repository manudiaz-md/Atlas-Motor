'use strict';
/* Banco virtual: calibra un modelo del motor con las pruebas reales del coche, estima qué gana un
   cambio de mapa, busca variantes con su gravedad y contrasta las predicciones con pruebas de
   verdad. No graba nada en el coche: el propietario decide, y grabar exige copia, permiso y
   registro (otro flujo). Todo lo del servidor se pinta como texto, nunca como HTML. */
function crearControlBanco({ byId, enviar, node, button, errText }) {
  const panel = byId('banco-virtual-panel'),
    aviso = byId('banco-virtual-aviso');
  const GRAVEDAD = { verde: 'ok', ambar: 'warning', rojo: 'danger' },
    TITULO_GRAVEDAD = { verde: 'Verde', ambar: 'Ámbar', rojo: 'Rojo' };
  let inicio = null,
    coche = null,
    estado = null,
    ultimaSimulacion = null,
    turno = 0;

  const fecha = (t) =>
    new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(t),
    );
  const coma = (x) => (x === null || x === undefined ? '—' : String(x).replace('.', ','));
  const decir = (t) => {
    aviso.textContent = t || '';
  };
  async function hacer(fn) {
    decir('');
    try {
      return await fn();
    } catch (e) {
      decir(errText(e));
      return null;
    }
  }
  const grupo = (clase, ...hijos) => {
    const d = node('div', null, clase);
    d.append(...hijos.filter(Boolean));
    return d;
  };
  const caja = (titulo, ...hijos) => grupo('sub', node('h2', titulo), ...hijos);
  function campo(texto, control) {
    const l = node('label', texto + ' ');
    l.append(control);
    return l;
  }
  function elegir(opciones, valor) {
    const s = node('select');
    for (const [v, t] of opciones) {
      const o = node('option', t);
      o.value = v;
      s.append(o);
    }
    if (valor !== undefined && valor !== null) s.value = String(valor);
    return s;
  }
  function entrada(tipo, valor = '', mas = {}) {
    const i = node('input');
    i.type = tipo;
    i.value = valor ?? '';
    Object.assign(i, mas);
    return i;
  }
  const lista = (textos) => {
    const ul = node('ul');
    for (const t of textos) ul.append(node('li', t));
    return ul;
  };
  const nombreMapa = (m) =>
    m ? (m.propuesta ? 'Propuesta ' + m.propuesta : 'Original') + ' · ' + m.sesion : '—';
  const chipGravedad = (g) =>
    node('span', 'Gravedad: ' + (TITULO_GRAVEDAD[g] ?? g), 'chip ' + (GRAVEDAD[g] ?? ''));

  // Opciones «sesion|propuesta» para elegir un mapa de este coche.
  function sesionesDelCoche() {
    const fam = estado?.ficha?.familia;
    return (inicio?.sesiones ?? [])
      .filter((s) => !fam || s.familia === fam)
      .flatMap((x) => [
        [x.sesion + '|', 'Original · ' + fecha(x.fecha) + ' · ' + x.version],
        ...Array.from({ length: x.propuestas }, (_, i) => [
          x.sesion + '|' + (i + 1),
          'Propuesta ' + (i + 1) + ' · ' + x.sesion,
        ]),
      ]);
  }
  const partir = (v) => {
    const [sesion, n] = String(v).split('|');
    return { sesion, propuesta: n ? Number(n) : null };
  };

  /* ---------- Entrada y lista de coches ---------- */
  async function cargar() {
    const mio = ++turno;
    const r = await hacer(() => enviar('/banco/inicio', {}));
    if (!r || mio !== turno) return;
    inicio = r;
    coche = null;
    estado = null;
    ultimaSimulacion = null;
    const hijos = [
      node(
        'p',
        'Prueba un cambio de mapa en un modelo del motor, sin coche. Calibra con tus pruebas reales, estima la ganancia y contrástala después. No graba nada: el propietario decide.',
      ),
    ];
    if (r.coches.length) {
      const rejilla = node('div', null, 'iconos-rejilla');
      for (const c of r.coches) {
        const b = node('button', null, 'icono-boton ficha-mapa');
        b.type = 'button';
        b.disabled = !!c.danado;
        b.append(
          node('h3', c.nombre ?? c.id),
          node('p', c.danado ? 'La ficha está dañada.' : c.motor + ' · ' + c.familia),
        );
        b.addEventListener('click', () => void abrir(c.id));
        rejilla.append(b);
      }
      hijos.push(rejilla);
    } else {
      hijos.push(
        node(
          'p',
          'Todavía no hay coches. Crea uno en Mapas › Aprendizaje y graba alguna prueba.',
          'muted',
        ),
      );
    }
    panel.replaceChildren(...hijos);
  }
  async function abrir(id) {
    const mio = ++turno;
    const r = await hacer(() => enviar('/banco/estado', { coche: id }));
    if (!r || mio !== turno) return;
    coche = id;
    estado = r;
    ultimaSimulacion = null;
    pintar();
  }

  /* ---------- El coche en el banco ---------- */
  function resumen() {
    const c = caja(
      'Estado del banco',
      node('p', estado.ficha.motor + ' · ' + estado.ficha.familia, 'muted'),
      node('p', 'Mapa puesto: ' + nombreMapa(estado.mapaPuesto)),
      node(
        'p',
        estado.calibrado
          ? 'Modelo calibrado (' +
              (estado.modelo.calidad ?? 'aceptable') +
              '), versión ' +
              estado.modelo.version
          : 'Sin modelo calibrado todavía.',
        estado.calibrado ? 'result' : 'muted',
      ),
      node('p', estado.pruebasVigentes + ' prueba(s) real(es) útiles con estas piezas.'),
    );
    if (estado.modelo?.motivos?.length) {
      c.append(node('h3', 'Qué falta para calibrar'));
      c.append(lista(estado.modelo.motivos));
    }
    if (estado.avisos?.length) c.append(lista(estado.avisos));
    return c;
  }
  function formularioVehiculo() {
    const f = estado.modelo?.fisica ?? {};
    return {
      masaKg: entrada('number', f.masaKg ?? '', {
        min: 700,
        max: 3000,
        step: 1,
        placeholder: 'kg con conductor',
      }),
      cdA: entrada('number', f.cdA ?? '', { min: 0.3, max: 1.5, step: 0.01 }),
      crr: entrada('number', f.crr ?? '', { min: 0.005, max: 0.03, step: 0.001 }),
      rendimiento: entrada('number', f.rendimiento ?? '', { min: 0.7, max: 1, step: 0.01 }),
      rodaduraM: entrada('number', f.rodaduraM ?? '', { min: 1.5, max: 2.5, step: 0.01 }),
      presionKpa: entrada('number', f.presionKpa ?? '', { min: 70, max: 105, step: 0.1 }),
      cilindradaCc: entrada('number', f.cilindradaCc ?? '', { min: 1000, max: 6000, step: 1 }),
    };
  }
  const vehiculoDe = (campos) => {
    const v = {};
    for (const [k, el] of Object.entries(campos)) if (el.value !== '') v[k] = Number(el.value);
    return v;
  };
  function modelo() {
    const campos = formularioVehiculo();
    const sesion = elegir([['', 'El mapa puesto'], ...sesionesDelCoche()], '');
    const calibrar = async (ruta) => {
      const { sesion: s, propuesta } = sesion.value ? partir(sesion.value) : {};
      const v = vehiculoDe(campos);
      if (v.masaKg === undefined) {
        campos.masaKg.focus();
        return decir('Pon al menos la masa del coche con conductor para sacar el par.');
      }
      const r = await hacer(() =>
        enviar(ruta, { coche, ...(s ? { sesion: s, propuesta } : {}), vehiculo: v }),
      );
      if (r) {
        decir(
          (r.modelo.estado === 'calibrado'
            ? 'Modelo ' + r.modelo.estado + ' (' + (r.modelo.calidad ?? '') + ').'
            : 'Sigue sin calibrar: ' + r.modelo.motivos.join(' ')) +
            (r.guardado ? ' Guardado como vigente.' : ''),
        );
        await abrir(coche);
      }
    };
    const c = caja(
      'Modelo del motor',
      node(
        'p',
        'Calibra con las pruebas reales y el mapa elegido. Sin la masa solo da tendencias en %. Actualizar solo sustituye al vigente si predice mejor las tiradas que no usó.',
        'muted',
      ),
      grupo('control-row', campo('Mapa de referencia', sesion)),
      grupo(
        'control-row',
        campo('Masa (kg)', campos.masaKg),
        campo('CdA (m²)', campos.cdA),
        campo('Crr', campos.crr),
        campo('Rendimiento', campos.rendimiento),
        campo('Rodadura (m)', campos.rodaduraM),
        campo('Presión (kPa)', campos.presionKpa),
        campo('Cilindrada (cc)', campos.cilindradaCc),
      ),
      grupo(
        'actions',
        button('Calibrar y guardar', () => void calibrar('/banco/calibrar')),
        button('Actualizar con pruebas nuevas', () => void calibrar('/banco/actualizar'), true),
      ),
    );
    if (estado.modelo?.validacion)
      c.append(
        node(
          'p',
          'En las tiradas que no vio falla un ' + coma(estado.modelo.validacion.error) + ' %.',
          'muted',
        ),
      );
    return c;
  }
  function pintarSimulacion(s) {
    const d = grupo('sub');
    d.append(
      node('h3', 'Resultado de la simulación'),
      node(
        'p',
        s.estimable
          ? 'Ganancia media ' +
              coma(s.resumen.ganancia) +
              ' % · incertidumbre ' +
              coma(s.resumen.incertidumbre) +
              ' % (' +
              s.unidad +
              (s.estado === 'calibrado' ? ', con Nm/CV donde se puede' : ', solo tendencia') +
              ')'
          : 'No se puede estimar este cambio.',
        s.estimable ? 'result' : 'note',
      ),
    );
    const curva = s.curvaEncendido;
    if (curva)
      d.append(
        node(
          'p',
          'Curva de encendido: ' +
            (curva.origen === 'BIN'
              ? 'del BIN' +
                (curva.version ? ', versión ' + curva.version : '') +
                ' · confianza ' +
                (curva.confianza ?? 'alta')
              : 'parábola de reserva de TITÁN · confianza ' +
                (curva.confianza ?? 'baja') +
                ' · estimación NO contrastada') +
            (curva.efecto ? ' · ' + curva.efecto : ''),
          curva.origen === 'BIN' ? 'muted' : 'note',
        ),
      );
    for (const f of s.franjas.filter((x) => x.estimable)) {
      // Ganancia RELATIVA (en % y su equivalente en CV): el margen del cambio, no del nivel.
      d.append(
        node(
          'p',
          f.desde +
            '–' +
            f.hasta +
            ' rpm · ganancia ' +
            coma(f.relativo.ganancia) +
            ' % ± ' +
            coma(f.relativo.incertidumbre) +
            '%' +
            (f.cv ? ' (' + coma(f.cv.diferencia) + ' ± ' + coma(f.cv.duda) + ' CV)' : '') +
            '. ' +
            f.motivo,
        ),
      );
      // Nivel ABSOLUTO (par y CV) con su incertidumbre propia, distinta del margen de la ganancia.
      if (f.parNm)
        d.append(
          node(
            'p',
            '    Nivel estimado: ' +
              coma(f.parNm.a) +
              ' → ' +
              coma(f.parNm.b) +
              ' Nm ± ' +
              coma(f.parNm.duda) +
              ' Nm' +
              (f.cv
                ? ' (' +
                  coma(f.cv.a) +
                  ' → ' +
                  coma(f.cv.b) +
                  ' CV ± ' +
                  coma(f.cv.dudaNivel) +
                  ' CV)'
                : '') +
              '. Estimación, no medida de banco.',
            'muted',
          ),
        );
    }
    if (s.rozamiento)
      d.append(
        node(
          'p',
          'Rozamiento: ' +
            (s.rozamiento.calibrado ? 'calibrado en banco' : 'criterio propio, sin calibrar') +
            ' (' +
            s.rozamiento.aproximacion +
            '). ' +
            s.rozamiento.sesgo,
          'note',
        ),
      );
    for (const n of s.noSePuedeEstimar) d.append(node('p', n.motivo, 'note'));
    if (s.avisos?.length) d.append(lista(s.avisos));
    if (s.rozamiento?.faltaMedir?.length) {
      const det = node('details');
      det.append(
        node('summary', 'Qué falta medir para el par absoluto'),
        lista(s.rozamiento.faltaMedir),
      );
      d.append(det);
    }
    if (s.estimable)
      d.append(
        grupo(
          'actions',
          button('Congelar esta predicción', async () => {
            const r = await hacer(() => enviar('/banco/congelar', { coche, simulacion: s }));
            if (r) {
              decir(
                'Predicción congelada (' +
                  r.prediccion.huella.slice(0, 12) +
                  '…). Contrástala tras una prueba real.',
              );
              await abrir(coche);
            }
          }),
        ),
      );
    return d;
  }
  function simular() {
    const sesiones = sesionesDelCoche();
    const a = elegir(
        sesiones,
        estado.mapaPuesto
          ? estado.mapaPuesto.sesion + '|' + (estado.mapaPuesto.propuesta ?? '')
          : undefined,
      ),
      b = elegir(sesiones, sesiones.at(-1)?.[0]);
    const salida = grupo('');
    const c = caja(
      'Simular un cambio A → B',
      node('p', 'Compara dos mapas de la misma centralita y versión.', 'muted'),
      grupo('control-row', campo('Mapa A', a), campo('Mapa B', b)),
      grupo(
        'actions',
        button('Simular', async () => {
          const A = partir(a.value),
            B = partir(b.value);
          const r = await hacer(() =>
            enviar('/banco/simular', {
              coche,
              sesion: A.sesion,
              propuesta: A.propuesta,
              sesionB: B.sesion,
              propuestaB: B.propuesta,
            }),
          );
          if (r) {
            ultimaSimulacion = r;
            salida.replaceChildren(pintarSimulacion(r));
          }
        }),
      ),
      salida,
    );
    return c;
  }
  function variantes() {
    const salida = grupo('');
    const c = caja(
      'Buscar variantes',
      node(
        'p',
        'TITÁN propone cambios sobre el mapa puesto, cada uno con su gravedad. Verde no garantiza que no pique: eso solo lo dice la medida.',
        'muted',
      ),
      grupo(
        'actions',
        button('Buscar variantes', async () => {
          const r = await hacer(() => enviar('/banco/variantes', { coche, limite: 20 }));
          if (r) salida.replaceChildren(pintarVariantes(r));
        }),
      ),
      salida,
    );
    return c;
  }
  function pintarVariantes(r) {
    const d = grupo('');
    d.append(node('p', 'Unidad: ' + r.unidad + ' · estado del modelo: ' + r.estado, 'muted'));
    for (const v of r.variantes) {
      const campo0 = grupo('field', node('strong', v.titulo), chipGravedad(v.gravedad));
      campo0.append(
        node(
          'p',
          v.ganancia === null
            ? v.motivo
            : 'Ganancia ' +
                coma(v.ganancia) +
                ' % ± ' +
                coma(v.incertidumbre) +
                '%' +
                (v.cv
                  ? ' · ' + coma(v.cv.ganancia) + ' ± ' + coma(v.cv.incertidumbre) + ' CV'
                  : '') +
                '. ' +
                v.motivo,
        ),
      );
      if (v.cv && v.simulacion?.curvaEncendido)
        campo0.append(
          node(
            'p',
            'CV: estimación del banco virtual · curva ' +
              (v.simulacion.curvaEncendido.origen === 'BIN'
                ? 'del BIN'
                : 'de reserva, sin contrastar') +
              ' · rozamiento ' +
              (v.simulacion.rozamiento?.calibrado ? 'calibrado' : 'sin calibrar') +
              '. No es medida de banco.',
            'muted',
          ),
        );
      if (v.razones?.length)
        campo0.append(
          lista(v.razones.map((x) => (TITULO_GRAVEDAD[x.nivel] ?? x.nivel) + ': ' + x.texto)),
        );
      if (v.queMedir?.length) {
        const det = node('details');
        det.append(node('summary', 'Qué medir'), lista(v.queMedir));
        campo0.append(det);
      }
      d.append(campo0);
    }
    if (r.descartadas?.length) {
      d.append(node('h3', 'Descartadas por irreversibles'));
      d.append(lista(r.descartadas.map((x) => x.titulo + ': ' + x.motivo)));
    }
    if (r.avisos?.length) d.append(lista(r.avisos));
    return d;
  }
  async function contrastar() {
    const c = caja('Contrastar una predicción');
    if (!estado.prediccionesCongeladas.length) {
      c.append(node('p', 'Todavía no has congelado ninguna predicción.', 'muted'));
      return c;
    }
    const abierto = await enviar('/aprendizaje/abrir', { coche }).catch(() => null);
    const porMapa = new Map();
    for (const p of abierto?.pruebas ?? []) {
      const k = nombreMapa(p.mapa);
      porMapa.set(k, [...(porMapa.get(k) ?? []), p.id]);
    }
    const pred = elegir(
      estado.prediccionesCongeladas.map((p) => [
        p.huella,
        fecha(p.fecha) + ' · ' + p.tipo + ' · ' + p.huella.slice(0, 10),
      ]),
    );
    const opcionesPrueba = [...porMapa.entries()].flatMap(([k, ids]) =>
      ids.map((id) => [id, id + ' · ' + k]),
    );
    if (!opcionesPrueba.length) {
      c.append(
        node('p', 'No hay pruebas reales guardadas de este coche para contrastar.', 'muted'),
      );
      return c;
    }
    const prueba = elegir(opcionesPrueba, opcionesPrueba.at(-1)[0]),
      referencia = elegir([['', 'Sin referencia'], ...opcionesPrueba], '');
    const salida = node('p', '', 'result');
    salida.setAttribute('role', 'status');
    c.append(
      node(
        'p',
        'Prueba = con el mapa nuevo. Referencia = con el de partida. Deben ser posteriores a la predicción.',
        'muted',
      ),
      grupo(
        'control-row',
        campo('Predicción', pred),
        campo('Prueba', prueba),
        campo('Referencia', referencia),
      ),
      grupo(
        'actions',
        button('Contrastar', async () => {
          const r = await hacer(() =>
            enviar('/banco/contrastar', {
              coche,
              prediccion: pred.value,
              prueba: [prueba.value],
              ...(referencia.value ? { referencia: [referencia.value] } : {}),
            }),
          );
          if (r) {
            salida.textContent =
              r.contraste.resultado[0].toUpperCase() +
              r.contraste.resultado.slice(1) +
              '. ' +
              r.contraste.porque +
              (r.contraste.recalibrar ? ' Conviene recalibrar.' : '');
            await abrir(coche);
          }
        }),
      ),
      salida,
    );
    return c;
  }
  function pintarLanzadas(r) {
    const d = grupo('');
    if (r.estado !== 'estimado') {
      d.append(node('p', r.motivo || 'No hay lanzadas para estimar.', 'note'));
      if (r.avisos?.length) d.append(lista(r.avisos));
      return d;
    }
    d.append(
      node(
        'p',
        'Rendimiento de transmisión supuesto: ' +
          coma(r.rendimiento) +
          (r.condicionesEquivalentes
            ? ' · condiciones equivalentes'
            : ' · condiciones NO equivalentes'),
        'muted',
      ),
    );
    for (const m of r.porMapa) {
      d.append(node('h3', 'Mapa ' + (m.mapa ? m.mapa.slice(0, 10) : '—')));
      for (const f of m.franjas)
        d.append(
          node(
            'p',
            f.desde +
              '–' +
              f.hasta +
              ' rpm · rueda ' +
              coma(f.rueda.nm) +
              ' ± ' +
              coma(f.rueda.duda) +
              ' Nm (' +
              coma(f.rueda.cv) +
              ' ± ' +
              coma(f.rueda.dudaCv) +
              ' CV) · motor ' +
              coma(f.motor.nm) +
              ' ± ' +
              coma(f.motor.duda) +
              ' Nm (' +
              coma(f.motor.cv) +
              ' ± ' +
              coma(f.motor.dudaCv) +
              ' CV) · pérdida transmisión ' +
              coma(f.perdidaTransmision.nm) +
              ' ± ' +
              coma(f.perdidaTransmision.duda) +
              ' Nm · reproducibilidad ±' +
              coma(f.reproducibilidad) +
              ' %',
            'muted',
          ),
        );
    }
    if (r.comparacion) {
      d.append(node('h3', 'Ganancia reproducible antes → después'));
      for (const f of r.comparacion.franjas)
        d.append(
          node(
            'p',
            f.desde +
              '–' +
              f.hasta +
              ' rpm · ' +
              (f.gananciaRueda === null
                ? '—'
                : coma(f.gananciaRueda) +
                  ' % ± ' +
                  coma(f.incertidumbre) +
                  '% · ' +
                  (f.reproducible ? 'reproducible' : 'dentro del ruido')),
          ),
        );
    }
    if (r.avisos?.length) d.append(lista(r.avisos));
    return d;
  }
  function lanzadas() {
    const salida = grupo('');
    return caja(
      'Validación por lanzadas (sin dinamómetro)',
      node(
        'p',
        'Estima el par y los CV a la RUEDA y AL MOTOR desde tus lanzadas, con la pérdida de transmisión y la reproducibilidad. La ganancia relativa es fiable si las condiciones son equivalentes; los absolutos, estimación.',
        'muted',
      ),
      grupo(
        'actions',
        button('Estimar por lanzadas', async () => {
          const r = await hacer(() => enviar('/banco/lanzadas', { coche }));
          if (r) salida.replaceChildren(pintarLanzadas(r));
        }),
      ),
      salida,
    );
  }
  function bancoPotencia() {
    const ta = node('textarea');
    ta.rows = 5;
    ta.placeholder =
      '{"lugar":"rueda","banco":"...","dudaRelativa":0.03,"puntos":[{"rpm":3000,"parNm":250}]}';
    const lado = elegir(
      [
        ['b', 'Mapa nuevo (b)'],
        ['a', 'Mapa de partida (a)'],
      ],
      'b',
    );
    const salida = node('p', '', 'result');
    salida.setAttribute('role', 'status');
    const stored = estado.banco ?? [];
    const parse = () => {
      try {
        return JSON.parse(ta.value);
      } catch {
        decir('La medición no es un JSON válido.');
        return null;
      }
    };
    const c = caja(
      'Validación con banco de potencia (dinamómetro)',
      node(
        'p',
        'Importa una curva aportada para comparar el par y estimar el rozamiento. No se aplica al modelo sin verificación independiente. El banco NO es obligatorio para las ganancias relativas.',
        'muted',
      ),
      node(
        'p',
        stored.length
          ? stored.length +
              ' medición(es) guardada(s): ' +
              stored
                .map(
                  (m) =>
                    (m.banco || 'banco') +
                    ' (' +
                    m.lugar +
                    ', ±' +
                    coma(m.dudaRelativa * 100) +
                    '%)',
                )
                .join('; ')
          : 'Todavía no hay mediciones de banco guardadas.',
        'muted',
      ),
      campo('Medición (JSON)', ta),
      grupo(
        'actions',
        button('Guardar medición', async () => {
          const m = parse();
          if (!m) return;
          const r = await hacer(() => enviar('/banco/banco-medicion', { coche, medicion: m }));
          if (r) {
            decir('Curva aportada sin verificar (' + r.medicion.puntos.length + ' puntos).');
            await abrir(coche);
          }
        }),
      ),
      grupo('control-row', campo('El banco midió', lado)),
      grupo(
        'actions',
        button('Contrastar la última simulación', async () => {
          if (!ultimaSimulacion) {
            decir('Primero simula un cambio arriba.');
            return;
          }
          if (!stored.length) {
            decir('Guarda antes una medición de banco.');
            return;
          }
          const r = await hacer(() =>
            enviar('/banco/banco-contrastar', {
              coche,
              simulacion: ultimaSimulacion,
              medicion: stored.length - 1,
              lado: lado.value,
            }),
          );
          if (r) {
            salida.textContent =
              (r.contraste.aceptado ? 'Dentro de banda. ' : 'Fuera de banda. ') +
              'Cobertura ' +
              coma(r.contraste.cobertura) +
              ' %' +
              (r.contraste.revisar
                ? '. Revisa el modelo y valida una nueva versión con otra medición.'
                : '.');
            await abrir(coche);
          }
        }),
        button(
          'Calibrar rozamiento (banco de motor)',
          async () => {
            if (!ultimaSimulacion) {
              decir('Primero simula un cambio arriba.');
              return;
            }
            if (!stored.length) {
              decir('Guarda antes una medición de banco de motor.');
              return;
            }
            const r = await hacer(() =>
              enviar('/banco/banco-calibrar', {
                coche,
                simulacion: ultimaSimulacion,
                medicion: stored.length - 1,
              }),
            );
            if (r) {
              decir(
                'Estimación no aplicada. Factor ' +
                  coma(r.calibracion.calibracionFriccion.factor) +
                  ', duda ±' +
                  coma(r.calibracion.calibracionFriccion.dudaRelativa * 100) +
                  '%. Valídala con otra medición independiente.',
              );
              await abrir(coche);
            }
          },
          true,
        ),
      ),
      salida,
    );
    if (estado.contrastesBanco?.length)
      c.append(
        lista(
          estado.contrastesBanco.map(
            (x) =>
              (x.banco || 'banco') +
              ' · ' +
              (x.aceptado ? 'dentro de banda' : 'fuera de banda') +
              ' · cobertura ' +
              coma(x.cobertura) +
              ' %',
          ),
        ),
      );
    return c;
  }
  function pintar() {
    const titulo = grupo(
      'franja',
      grupo('', node('h2', estado.ficha.nombre ?? coche)),
      grupo(
        'actions',
        button('Generar informe del banco', async () => {
          const r = await hacer(() => enviar('/banco/informe', { coche }));
          if (r) decir('Informe del banco generado: ' + r.html + ' (ábrelo en Informes).');
        }),
        button('Cambiar de coche', () => void cargar(), true),
      ),
    );
    panel.replaceChildren(
      titulo,
      resumen(),
      modelo(),
      simular(),
      variantes(),
      lanzadas(),
      bancoPotencia(),
    );
    const mio = ++turno;
    void contrastar().then((c) => {
      if (c && coche && mio === turno) panel.append(c);
    });
    if (ultimaSimulacion) panel.append(pintarSimulacion(ultimaSimulacion));
  }

  const mirar = () => {
    if (location.hash === '#banco-virtual' && !coche) void cargar();
  };
  window.addEventListener('hashchange', mirar);
  mirar();
}
