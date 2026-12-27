'use strict';
/* Aprendizaje: la ficha del coche, grabar en marcha, guardar pruebas, lecciones y siguiente paso.
   Todo lo que llega del servidor se pinta como texto, nunca como HTML. */
function crearControlAprendizaje({
  byId,
  post,
  enviar,
  node,
  button,
  errText,
  tarea,
  modo,
  ocupar,
  clave,
}) {
  const panel = byId('aprendizaje-panel'),
    aviso = byId('aprendizaje-aviso');
  const NOMBRES = {
    rpm: 'Vueltas',
    pedal: 'Pedal',
    velocidad: 'Velocidad',
    refrigerante: 'Motor',
  };
  const RAPIDOS = [
    ['rpm', /MOTORDREHZAHL/],
    ['pedal', /PWG_WINKEL/],
    ['velocidad', /GESCHWINDIGKEIT/],
    ['refrigerante', /MOTORTEMP/],
  ];
  const ESTADO = {
    confirmada: ['Confirmada', 'ok'],
    'sin confirmar': ['Sin confirmar', 'unread'],
    descartada: ['Descartada', 'warning'],
  };
  const RIESGO = { bajo: 'ok', medio: 'warning', alto: 'danger' };
  let inicio = null,
    coche = null,
    grabacion = null,
    siguiendo = false,
    turno = 0;

  const fecha = (t) =>
    new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(t),
    );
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
    if (tipo === 'checkbox') i.checked = valor === true;
    else i.value = valor ?? '';
    Object.assign(i, mas);
    return i;
  }
  const lista = (textos) => {
    const ul = node('ul');
    for (const t of textos) ul.append(node('li', t));
    return ul;
  };
  const nombreMapa = (m) =>
    (m.propuesta ? 'Propuesta ' + m.propuesta : 'Original') + ' · ' + m.sesion;

  /* ---------- Ficha del coche ---------- */
  function formulario(f, alGuardar) {
    const c = {
      nombre: entrada('text', f.nombre, { maxLength: 60, placeholder: '323Ci azul' }),
      motor: elegir(
        [
          ['M52TUB20', 'M52TU 2.0 (320)'],
          ['M52TUB25', 'M52TU 2.5 (323)'],
          ['M52TUB28', 'M52TU 2.8 (328)'],
          ['M54B22', 'M54 2.2 (320)'],
          ['M54B25', 'M54 2.5 (325)'],
          ['M54B30', 'M54 3.0 (330)'],
        ],
        f.motor ?? 'M52TUB25',
      ),
      cambio: elegir(
        [
          ['manual', 'Manual'],
          ['automatico', 'Automático'],
          ['smg', 'SMG'],
        ],
        f.cambio,
      ),
      gasolina: elegir(
        [
          ['98', '98'],
          ['95', '95'],
          ['100', '100'],
        ],
        f.gasolina,
      ),
      caudalimetro: elegir(
        [
          ['serie', 'El de serie'],
          ['m54b30', 'El del M54B30'],
        ],
        f.caudalimetro,
      ),
      curvaCaudalimetro: entrada('checkbox', f.curvaCaudalimetro),
      inyectores: elegir(
        [
          ['serie', 'Los de serie'],
          ['otros', 'Otros'],
        ],
        f.inyectores,
      ),
      inyectoresAjustados: entrada('checkbox', f.inyectoresAjustados),
      bandaAncha: entrada('checkbox', f.bandaAncha),
    };
    const piezas = Object.entries(inicio.piezas).filter(([id]) => id !== 'otros'),
      marcas = piezas.map(([id, t]) => [
        id,
        t,
        entrada('checkbox', f.piezas?.some((p) => p.tipo === id) ?? false),
      ]),
      otros = entrada('text', f.piezas?.find((p) => p.tipo === 'otros')?.texto, {
        maxLength: 80,
        placeholder: 'Otra pieza cambiada',
      });
    const guardar = button('Guardar la ficha', () => {
      const tipos = new Set(piezas.map(([id]) => id));
      void alGuardar({
        nombre: c.nombre.value,
        motor: c.motor.value,
        familia: c.motor.value.startsWith('M52') ? 'MS42' : 'MS43',
        cambio: c.cambio.value,
        gasolina: Number(c.gasolina.value),
        caudalimetro: c.caudalimetro.value,
        curvaCaudalimetro: c.curvaCaudalimetro.checked,
        inyectores: c.inyectores.value,
        inyectoresAjustados: c.inyectoresAjustados.checked,
        bandaAncha: c.bandaAncha.checked,
        piezas: [
          // Lo que apuntó una IA con más detalle se conserva.
          ...marcas
            .filter(([, , m]) => m.checked)
            .map(([id]) => f.piezas?.find((p) => p.tipo === id && tipos.has(id)) ?? { tipo: id }),
          ...(otros.value.trim() ? [{ tipo: 'otros', texto: otros.value.trim() }] : []),
        ],
      });
    });
    return grupo(
      '',
      grupo(
        'control-row',
        campo('Nombre', c.nombre),
        campo('Motor', c.motor),
        campo('Cambio', c.cambio),
        campo('Gasolina', c.gasolina),
      ),
      node('h3', 'Piezas cambiadas'),
      grupo('control-row', ...marcas.map(([, t, m]) => campo(t, m)), campo('Otra', otros)),
      grupo(
        'control-row',
        campo('Caudalímetro', c.caudalimetro),
        campo('El mapa ya lleva su curva', c.curvaCaudalimetro),
        campo('Inyectores', c.inyectores),
        campo('El mapa ya está ajustado a ellos', c.inyectoresAjustados),
        campo('Tiene sonda de banda ancha', c.bandaAncha),
      ),
      grupo('actions', guardar),
    );
  }

  /* ---------- Entrada ---------- */
  async function cargar() {
    const mio = ++turno;
    const r = await hacer(() => enviar('/aprendizaje/inicio', {}));
    if (!r || mio !== turno) return;
    inicio = r;
    coche = null;
    grabacion = null;
    const hijos = [
      node(
        'p',
        'TITÁN guarda lo que mides en tu coche con cada mapa, compara y te dice el siguiente paso. Aprende de pruebas reales, no de promesas.',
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
          node(
            'p',
            c.danado
              ? 'La ficha está dañada.'
              : c.motor +
                  ' · ' +
                  c.familia +
                  ' · ' +
                  c.pruebas +
                  (c.pruebas === 1 ? ' prueba' : ' pruebas'),
          ),
        );
        b.addEventListener('click', () => void abrir(c.id));
        rejilla.append(b);
      }
      hijos.push(rejilla);
    }
    const nuevo = node('details', null, 'sub');
    nuevo.open = !r.coches.length;
    nuevo.append(
      node('summary', 'Añadir un coche'),
      formulario({}, async (f) => {
        const c = await hacer(() => post('/aprendizaje/crear', f));
        if (c) await abrir(c.id);
      }),
    );
    hijos.push(nuevo);
    panel.replaceChildren(...hijos);
    if (r.grabacion.activa) void seguir();
  }
  async function abrir(id) {
    const mio = ++turno;
    const c = await hacer(() => enviar('/aprendizaje/abrir', { coche: id }));
    if (!c || mio !== turno) return;
    if (coche?.ficha.id !== id) grabacion = null;
    coche = c;
    pintar();
    if (inicio.grabacion.activa) void seguir();
  }

  /* ---------- El coche ---------- */
  function siguiente(p) {
    const c = caja('Siguiente paso', node('p', p.que, 'result'), node('p', p.porque));
    // Gravedad del aviso: verde (dentro de lo medido), ámbar (falta un dato o roza un límite),
    // rojo (riesgo serio para el motor). Los topes ya no son muros; esto es el aviso graduado.
    const GRAVEDAD = { verde: 'ok', ambar: 'warning', rojo: 'danger' },
      TITULO_GRAVEDAD = { verde: 'Verde', ambar: 'Ámbar', rojo: 'Rojo' };
    const barra = grupo('franja');
    if (p.gravedad)
      barra.append(
        node(
          'span',
          'Gravedad: ' + (TITULO_GRAVEDAD[p.gravedad] ?? p.gravedad),
          'chip ' + (GRAVEDAD[p.gravedad] ?? ''),
        ),
      );
    barra.append(node('span', 'Riesgo ' + p.riesgo, 'chip ' + (RIESGO[p.riesgo] ?? '')));
    c.append(barra);
    // El verde nunca promete que no pique: se dice con todas las letras.
    if (p.gravedad === 'verde')
      c.append(
        node(
          'p',
          'El verde no garantiza que el motor no pique: solo dice que, con lo medido, el cambio está dentro de lo comprobado.',
          'muted',
        ),
      );
    if (p.ganancia) c.append(node('p', 'Ganancia estimada: ' + p.ganancia));
    if (p.mapaRecomendado) c.append(node('p', 'Mapa: ' + nombreMapa(p.mapaRecomendado)));
    if (p.motivos?.length) {
      c.append(node('h3', 'Por qué esta gravedad'));
      c.append(lista(p.motivos));
    }
    if (p.queMedir?.length) {
      c.append(node('h3', 'Qué medir para bajar la gravedad'));
      c.append(lista(p.queMedir));
    }
    if (p.sinPedido) c.append(node('p', p.sinPedido, 'muted'));
    if (p.factores?.length)
      c.append(
        lista(
          p.factores.map(
            (f) =>
              'De ' +
              f.desde +
              ' a ' +
              f.hasta +
              ' rpm: lambda medida ' +
              String(f.lambda).replace('.', ',') +
              ', multiplicar la gasolina por ' +
              String(f.factor).replace('.', ',') +
              '.',
          ),
        ),
      );
    if (p.avisos.length) c.append(lista(p.avisos));
    if (p.riesgo !== 'bajo') {
      const d = node('details');
      d.append(node('summary', 'Cuándo parar'), lista(p.pararCuando));
      c.append(d);
    }
    if (p.pedidoSugerido) {
      const acciones = grupo('actions');
      // En rojo, el dueño confirma que lo crea bajo su responsabilidad antes de crear el archivo.
      const confirmo = p.gravedad === 'rojo' ? entrada('checkbox', false) : null;
      if (confirmo)
        acciones.append(
          campo('Entiendo el riesgo y creo la propuesta bajo mi responsabilidad', confirmo),
        );
      acciones.append(
        button('Crear el mapa de este paso', async () => {
          if (confirmo && !confirmo.checked) {
            confirmo.focus();
            return decir('Aviso rojo: marca «Entiendo el riesgo» antes de crear la propuesta.');
          }
          const r = await hacer(() => post('/aprendizaje/guardar-paso', { coche: coche.ficha.id }));
          if (r)
            decir(
              'Creada la propuesta ' +
                r.propuesta.numero +
                ' en ' +
                r.propuesta.carpeta +
                '. No se ha grabado nada: revísala en Mapas y grábala con MS4X Flasher.',
            );
        }),
      );
      c.append(acciones);
    }
    return c;
  }
  function mapaPuesto() {
    const { puesto, ficha } = coche;
    const c = caja(
      'Mapa que lleva el coche',
      node(
        'p',
        puesto
          ? nombreMapa(puesto) + ' · desde el ' + fecha(puesto.desde)
          : 'Sin marcar. TITÁN lo necesita para saber a qué mapa pertenece cada prueba.',
      ),
    );
    const sesiones = inicio.sesiones.filter((s) => s.familia === ficha.familia);
    if (!sesiones.length) {
      c.append(node('p', 'Primero lee el mapa del coche o abre su archivo en Mapas.', 'muted'));
      return c;
    }
    const s = elegir(
      sesiones.flatMap((x) => [
        [x.sesion + '|', 'Original · ' + fecha(x.fecha) + ' · ' + x.version],
        ...Array.from({ length: x.propuestas }, (_, i) => [
          x.sesion + '|' + (i + 1),
          'Propuesta ' + (i + 1) + ' · ' + fecha(x.fecha),
        ]),
      ]),
      puesto ? puesto.sesion + '|' + (puesto.propuesta ?? '') : undefined,
    );
    c.append(
      grupo('control-row', campo('Mapa', s)),
      grupo(
        'actions',
        button(
          'Este es el que está grabado',
          async () => {
            const [sesion, n] = s.value.split('|');
            const r = await hacer(() =>
              post('/aprendizaje/puesto', {
                coche: ficha.id,
                sesion,
                propuesta: n ? Number(n) : null,
              }),
            );
            if (r) await abrir(ficha.id);
          },
          true,
        ),
      ),
    );
    return c;
  }
  function grabar() {
    const segundos = elegir(
      [
        ['60', '1 minuto'],
        ['120', '2 minutos'],
        ['300', '5 minutos'],
      ],
      120,
    );
    const archivo = entrada('file', '', { accept: '.csv,.txt,.log', hidden: true });
    archivo.setAttribute('aria-label', 'Registro CSV');
    archivo.addEventListener('change', () => {
      if (archivo.files[0]) void importar(archivo.files[0]);
      archivo.value = '';
    });
    const vivo = node('p', '', 'muted');
    vivo.id = 'aprendizaje-vivo';
    vivo.setAttribute('role', 'status');
    const empezar = button('Grabar en marcha', async () => {
      if (modo() !== 'fisico') return decir('Para grabar hace falta el coche. Sal de la práctica.');
      const p = await hacer(() =>
        post('/aprendizaje/grabar', { coche: coche.ficha.id, segundos: Number(segundos.value) }),
      );
      if (p) await seguir();
    });
    empezar.id = 'aprendizaje-grabar';
    const parar = button(
      'Terminar',
      () => void hacer(() => enviar('/aprendizaje/parar', {})),
      true,
    );
    parar.id = 'aprendizaje-parar';
    parar.hidden = true;
    return caja(
      'Grabar una prueba',
      node(
        'p',
        'Motor caliente, misma marcha y mismo tramo. A fondo, solo en circuito o banco. Que maneje el PC un acompañante.',
      ),
      grupo('control-row', campo('Duración máxima', segundos)),
      grupo(
        'actions',
        empezar,
        parar,
        button('Abrir un registro CSV', () => archivo.click(), true),
      ),
      archivo,
      vivo,
    );
  }
  function resultado(a) {
    const buenas = a.tiradas.filter((t) => t.valida).length;
    const c = caja(
      'Lo que se ve en la grabación',
      node(
        'p',
        a.origen === 'REAL'
          ? 'Captura directa'
          : a.origen === 'SIMULADO'
            ? 'Simulación. No cuenta para calibrar.'
            : 'Archivo aportado. Puedes solicitar la verificación del propietario en Centro IA mediante save_learning_run. No cuenta para calibrar.',
      ),
      node(
        'p',
        a.muestras +
          ' muestras · ' +
          a.tiradas.length +
          (a.tiradas.length === 1 ? ' tirada' : ' tiradas') +
          ', ' +
          buenas +
          (buenas === 1 ? ' sirve' : ' sirven'),
        'result',
      ),
    );
    for (const t of a.tiradas)
      c.append(
        node(
          'p',
          'De ' +
            t.rpmDesde +
            ' a ' +
            t.rpmHasta +
            ' rpm en ' +
            String(t.segundos).replace('.', ',') +
            ' s. ' +
            (t.valida ? 'Sirve.' : t.motivos.map((m) => m.texto).join(' ')),
        ),
      );
    if (a.picado.real) c.append(node('p', 'Hay picado repetido.', 'note'));
    if (a.mezcla.pobre) c.append(node('p', 'La mezcla se queda pobre a fondo.', 'note'));
    if (a.avisos.length) c.append(lista(a.avisos));
    const marcha = elegir(
      [['', 'Sin apuntar'], ...[1, 2, 3, 4, 5, 6].map((n) => [String(n), n + '.ª'])],
      '',
    );
    const fuera = entrada('number', '', { min: -30, max: 55, step: 1 }),
      averias = entrada('number', '', { min: 0, max: 99, step: 1 }),
      picado = elegir(
        [
          ['', 'Sin apuntar'],
          ['no-tengo', 'No tengo ese aviso'],
          ['apagado', 'No se encendió'],
          ['encendido', 'Se encendió'],
        ],
        '',
      ),
      notas = entrada('text', '', { maxLength: 1000, placeholder: 'Sin matrícula ni bastidor' });
    c.append(
      grupo(
        'control-row',
        campo('Marcha', marcha),
        campo('°C en la calle', fuera),
        campo('Averías guardadas (0 si no hay)', averias),
        campo('Aviso de picado', picado),
        campo('Notas', notas),
      ),
      grupo(
        'actions',
        button('Guardar como prueba', async () => {
          const n = (x) => (x.value === '' ? null : Number(x.value));
          if (averias.value === '') {
            averias.focus();
            return decir('Apunta cuántas averías hay guardadas. Sin ese dato no se propone nada.');
          }
          const r = await hacer(() =>
            post('/aprendizaje/prueba', {
              coche: coche.ficha.id,
              grabacion: a.grabacion,
              condiciones: {
                marcha: n(marcha),
                temperaturaExterior: n(fuera),
                averias: n(averias),
                avisoPicado: picado.value || null,
                notas: notas.value,
              },
            }),
          );
          if (!r) return;
          grabacion = null;
          await abrir(coche.ficha.id);
        }),
        button(
          'No guardarla',
          () => {
            grabacion = null;
            pintar();
          },
          true,
        ),
      ),
    );
    return c;
  }
  function pruebas() {
    const { pruebas: todas } = coche;
    const c = caja('Pruebas guardadas');
    for (const p of coche.sinVerificar ?? [])
      c.append(
        node('p', p.id + ' · Histórico sin procedencia acreditada. No cuenta para calibrar.'),
      );
    for (const p of coche.simuladas ?? [])
      c.append(
        node('p', fecha(p.fecha) + ' · ' + p.origen + ' · ' + (p.motivo ?? 'No computable')),
      );
    if (!todas.length) {
      c.append(node('p', 'Todavía no hay pruebas físicas.', 'muted'));
      return c;
    }
    const grupos = new Map();
    for (const p of todas) {
      const k = nombreMapa(p.mapa);
      grupos.set(k, [...(grupos.get(k) ?? []), p]);
    }
    for (const [k, l] of grupos) {
      c.append(node('h3', k));
      c.append(
        lista(
          l.map(
            (p) =>
              fecha(p.fecha) +
              ' · ' +
              p.validas +
              (p.validas === 1 ? ' tirada buena' : ' tiradas buenas') +
              (p.condiciones.marcha ? ' · ' + p.condiciones.marcha + '.ª' : '') +
              (p.condiciones.temperaturaExterior !== null
                ? ' · ' + p.condiciones.temperaturaExterior + ' °C'
                : ''),
          ),
        ),
      );
    }
    if (grupos.size > 1) {
      const nombres = [...grupos.keys()].map((k) => [k, k]),
        a = elegir(nombres, nombres.at(-2)[0]),
        b = elegir(nombres, nombres.at(-1)[0]),
        dice = node('p', '', 'result');
      dice.setAttribute('role', 'status');
      const ids = (s) =>
        grupos
          .get(s.value)
          .map((p) => p.id)
          .slice(-50);
      c.append(
        grupo('control-row', campo('Antes', a), campo('Después', b)),
        grupo(
          'actions',
          button(
            'Comparar',
            async () => {
              const r = await hacer(() =>
                enviar('/aprendizaje/comparar', { coche: coche.ficha.id, a: ids(a), b: ids(b) }),
              );
              if (r)
                dice.textContent =
                  r.resultado[0].toUpperCase() + r.resultado.slice(1) + '. ' + r.porque;
            },
            true,
          ),
        ),
        dice,
      );
    }
    return c;
  }
  function lecciones() {
    const c = caja(
      'Lecciones',
      node(
        'p',
        'Ideas de vídeos, documentos o tuyas. No se dan por buenas hasta que dos comparaciones reales las confirman.',
      ),
    );
    for (const l of coche.lecciones) {
      const [t, tono] = ESTADO[l.estado] ?? [l.estado, ''],
        fila = grupo('field', node('strong', l.texto), node('span', t, 'chip ' + tono));
      if (l.enlace) {
        const a = node('a', 'Ver la fuente' + (l.minuto ? ' (' + l.minuto + ')' : ''));
        a.href = l.enlace;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        fila.append(a);
      }
      if (!l.aplica) fila.append(node('p', 'No es para este motor o estas piezas.', 'muted'));
      if (l.motivo) fila.append(node('p', l.motivo, 'muted'));
      c.append(fila);
    }
    const texto = entrada('text', '', { maxLength: 600 }),
      enlace = entrada('url', '', { maxLength: 500, placeholder: 'https://' }),
      minuto = entrada('text', '', { maxLength: 8, placeholder: '12:34' }),
      origen = elegir(
        [
          ['video', 'Vídeo'],
          ['documento', 'Documento o foro'],
          ['medida', 'Lo he medido yo'],
        ],
        'video',
      );
    const d = node('details');
    d.append(
      node('summary', 'Apuntar una idea'),
      grupo(
        'control-row',
        campo('Idea', texto),
        campo('De dónde sale', origen),
        campo('Enlace', enlace),
        campo('Minuto', minuto),
      ),
      grupo(
        'actions',
        button(
          'Apuntar',
          async () => {
            const r = await hacer(() =>
              post('/aprendizaje/leccion', {
                coche: coche.ficha.id,
                texto: texto.value,
                origen: origen.value,
                enlace: enlace.value,
                minuto: minuto.value,
              }),
            );
            if (r) await abrir(coche.ficha.id);
          },
          true,
        ),
      ),
    );
    c.append(d);
    return c;
  }
  function pintar() {
    const { ficha, paso, danados } = coche;
    const editar = node('details', null, 'sub');
    editar.append(
      node('summary', 'Ficha y piezas del coche'),
      node(
        'p',
        'Si cambias una pieza, las pruebas de antes ya no se comparan con las nuevas.',
        'muted',
      ),
      formulario(ficha, async (cambios) => {
        const r = await hacer(() => post('/aprendizaje/editar', { coche: ficha.id, cambios }));
        if (r) await abrir(ficha.id);
      }),
    );
    const titulo = grupo(
      'franja',
      grupo(
        '',
        node('h2', ficha.nombre),
        node('p', ficha.motor + ' · ' + ficha.familia + ' · gasolina ' + ficha.gasolina, 'muted'),
      ),
      button('Cambiar de coche', () => void cargar(), true),
    );
    panel.replaceChildren(
      titulo,
      siguiente(paso),
      mapaPuesto(),
      grabar(),
      ...(grabacion ? [resultado(grabacion)] : []),
      pruebas(),
      lecciones(),
      editar,
      ...(danados.length ? [node('p', 'Archivos dañados: ' + danados.join(', '), 'note')] : []),
    );
  }

  /* ---------- Grabación ---------- */
  async function analizar(id) {
    const r = await hacer(() =>
      enviar('/aprendizaje/analizar', { coche: coche.ficha.id, grabacion: id }),
    );
    if (r) {
      grabacion = r;
      pintar();
    }
  }
  async function seguir() {
    if (siguiendo) return;
    siguiendo = true;
    ocupar(true);
    let p = null,
      fallos = 0;
    try {
      while (fallos < 10) {
        p = await enviar('/aprendizaje/progreso', {}).catch(() => null);
        fallos = p ? 0 : fallos + 1;
        if (p && !p.activa) break;
        const e = byId('aprendizaje-grabar'),
          f = byId('aprendizaje-parar'),
          v = byId('aprendizaje-vivo');
        if (p && e) {
          e.disabled = true;
          f.hidden = false;
          f.disabled = p.parando;
          const dato = ([id, re]) => {
            const x = p.ultima.find((y) => re.test(y.clave));
            return x
              ? NOMBRES[id] + ' ' + Math.round(x.valor) + (x.unidad ? ' ' + x.unidad : '')
              : '';
          };
          v.textContent = p.muestras
            ? p.segundos +
              ' s · ' +
              String(p.porSegundo).replace('.', ',') +
              ' muestras por segundo · ' +
              RAPIDOS.map(dato).filter(Boolean).join(' · ')
            : 'Conectando con la centralita…';
        }
        tarea(p?.parando ? 'Terminando la grabación' : 'Grabando el motor');
        await new Promise((ok) => setTimeout(ok, 700));
      }
    } finally {
      siguiendo = false;
      tarea('');
      ocupar(false);
    }
    if (inicio && p) inicio.grabacion = p;
    if (coche) pintar();
    if (!p || p.activa) return decir('TITÁN no contesta. Ciérralo y ábrelo otra vez.');
    if (coche && p.grabacion) await analizar(p.grabacion);
    if (p.error) decir(p.error);
  }
  async function importar(archivo) {
    const r = await hacer(async () => {
      const resp = await fetch('/aprendizaje/importar', {
        method: 'POST',
        headers: {
          'X-Session': clave,
          'Content-Type': 'text/csv',
          'X-Nombre': encodeURIComponent(archivo.name.slice(-120)),
        },
        body: await archivo.arrayBuffer(),
      });
      const d = await resp.json();
      if (!resp.ok) throw Error(d.error || 'No se pudo abrir el registro.');
      return d;
    });
    if (!r) return;
    await analizar(r.grabacion);
    if (r.sinUsar.length && !aviso.textContent)
      decir('Columnas que no se usan: ' + r.sinUsar.join(', ') + '.');
  }

  const mirar = () => {
    if (location.hash === '#aprendizaje' && !coche && !siguiendo) void cargar();
  };
  window.addEventListener('hashchange', mirar);
  mirar();
}
