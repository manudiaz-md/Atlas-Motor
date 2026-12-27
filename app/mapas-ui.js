'use strict';
/* Mapas de la centralita: leer o abrir, ver en gráfica, elegir qué se quiere y guardar el archivo. */
function crearControlMapas({
  byId,
  post,
  enviar,
  node,
  button,
  errText,
  confirmar,
  tarea,
  clave,
  modo: modoTaller,
}) {
  const G = globalThis.titanGrafica;
  const $ = (id) => byId('mapas-' + id);
  const aviso = $('aviso');
  const fecha = (t) =>
    new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(t),
    );
  const icono = (id) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    s.setAttribute('class', 'icono');
    s.setAttribute('aria-hidden', 'true');
    u.setAttribute('href', '#i-' + id);
    s.append(u);
    return s;
  };
  function ficha(titulo, resumen, { puesta = false, apagada = null, alPulsar, dibujo }) {
    const b = node('button', null, 'icono-boton ficha-mapa');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(puesta));
    b.disabled = apagada !== null;
    if (dibujo) b.append(icono(dibujo));
    b.append(node('h3', titulo), node('p', apagada ?? resumen));
    b.addEventListener('click', alPulsar);
    return b;
  }
  const rejilla = (...hijos) => {
    const d = node('div', null, 'iconos-rejilla');
    d.append(...hijos);
    return d;
  };
  const vacio = () => ({
    rendimiento: [],
    mejoras: [],
    petardeo: null,
    salida: null,
    cuadroM: null,
    opciones: [],
    casillas: [],
  });

  let sesion = null,
    menu = null,
    mejoras = null,
    zona = 'ver',
    pedido = vacio(),
    prueba = null,
    vuelta = 0,
    apertura = 0,
    vistazo = 0,
    definiciones = 0,
    turnoMejoras = 0,
    novedades = null,
    guardando = false,
    temporizador,
    tablas = [],
    elegida = null,
    datos = null,
    modo = 'ahora',
    dibujo = 'relieve',
    corte = 0;
  const giro = { vuelta: -0.7, altura: 0.6 };

  function decir(texto) {
    aviso.textContent = texto || '';
  }
  async function hacer(fn) {
    decir('');
    try {
      return await fn();
    } catch (e) {
      decir(errText(e));
      return null;
    }
  }

  /* ---------- Entrada: leer, abrir y sesiones ---------- */
  function pintarNube(n) {
    const caja = $('nube');
    caja.replaceChildren(node('strong', 'Copia en Google Drive'), node('p', n.texto));
    if (n.carpeta && n.activa) caja.append(node('p', 'Carpeta: ' + n.carpeta, 'muted'));
    const fila = node('div', null, 'actions');
    if (n.estado === 'lista' || n.estado === 'error')
      fila.append(button('Copiar ahora', () => void nube({}), true));
    fila.append(
      button(
        n.activa ? 'Apagar la copia' : 'Encender la copia',
        () => void nube({ activa: !n.activa }),
        true,
      ),
    );
    caja.append(fila);
  }
  const nube = (cambio) =>
    hacer(async () => {
      await post('/mapas/nube', cambio);
      await cargarSesiones();
    });
  async function cargarSesiones() {
    const r = await hacer(() => enviar('/mapas/sesiones', {}));
    if (!r) return;
    pintarNube(r.nube);
    const caja = $('sesiones');
    caja.replaceChildren();
    if (!r.sesiones.length) return;
    caja.append(node('h2', 'Tus mapas guardados'));
    const lista = node('div', null, 'sesiones-mapa');
    for (const s of r.sesiones) {
      const b = node('button', null, 'alt sesion-mapa');
      b.type = 'button';
      b.append(
        node('strong', s.motor + ' · ' + s.familia + ' ' + s.version),
        node(
          'span',
          fecha(s.fecha) +
            ' · ' +
            (s.origen === 'SIMULADO' ? 'SIMULADO' : 'APORTADO · ' + (s.archivo || 'archivo local')),
        ),
        node(
          'span',
          (s.completo ? 'Imagen flash · Alcance sin verificar' : 'Solo mapas') +
            (s.propuestas
              ? ' · ' + s.propuestas + (s.propuestas === 1 ? ' propuesta' : ' propuestas')
              : ''),
        ),
      );
      b.addEventListener('click', () => void abrir(s.sesion));
      lista.append(b);
    }
    caja.append(lista);
  }
  async function subir(archivo) {
    const s = await hacer(async () => {
      const r = await fetch('/mapas/abrir', {
        method: 'POST',
        headers: {
          'X-Session': clave,
          'Content-Type': 'application/octet-stream',
          'X-Nombre': encodeURIComponent(archivo.name.slice(0, 120)),
        },
        body: await archivo.arrayBuffer(),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error || 'No se pudo abrir el archivo.');
      return d;
    });
    if (s) await abrir(s.sesion);
  }
  async function leer() {
    if (modoTaller?.() !== 'fisico')
      return decir('En simulación no se lee la centralita. Elige Coche real en la cabecera.');
    const familia = $('familia').value,
      completo = $('alcance').value === 'completo';
    const r = await hacer(() => post('/mapas/leer', { familia, completo, modo: modoTaller() }));
    if (r) await seguirLectura();
  }
  async function seguirLectura() {
    $('empezar').disabled = true;
    $('cancelar').hidden = false;
    for (;;) {
      const p = await enviar('/mapas/progreso', {}).catch(() => null);
      if (p && !p.activa) {
        tarea('');
        $('empezar').disabled = false;
        $('cancelar').hidden = true;
        $('avance').textContent = '';
        if (p.error) decir(p.error);
        else if (p.sesion) await abrir(p.sesion);
        return;
      }
      if (p) {
        const quedan =
          p.quedan === null
            ? ''
            : p.quedan > 90
              ? ' · quedan unos ' + Math.round(p.quedan / 60) + ' min'
              : ' · queda poco más de ' + p.quedan + ' s';
        $('avance').textContent =
          'Leyendo ' + p.porcentaje + ' %' + quedan + '. No quites el contacto.';
        tarea('Leyendo el mapa del coche', p.porcentaje);
      }
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  }

  /* ---------- Sesión abierta ---------- */
  /* Lo que se pidió para otra sesión o para otro pedido ya no se pinta. */
  function olvidar() {
    clearTimeout(temporizador);
    vuelta++;
    vistazo++;
    prueba = null;
    datos = null;
  }
  function soltarMejoras() {
    mejoras = null;
    turnoMejoras++;
  }
  function textoSuma(s) {
    // Los CRC están bien, así que volver a leer no lo arregla.
    if (s.suma.monitorizacion === false)
      return 'la suma de monitorización no cuadra: la copia vale, pero TITÁN no prepara cambios con ella';
    if (!s.suma.correcta) return 'la suma no cuadra: vuelve a leer';
    return s.completo && s.suma.alcance === 'mapas'
      ? 'suma de los mapas correcta; la del programa no se comprueba'
      : 'suma correcta';
  }
  async function abrir(id, numero) {
    const mia = ++apertura,
      conDefiniciones = definiciones;
    olvidar();
    const r = await hacer(async () => {
      const s = await post('/mapas/sesion', { sesion: id });
      if (mia !== apertura) return null;
      $('entrada').hidden = true;
      $('taller').hidden = false;
      $('taller-titulo').textContent = s.motor + ' · ' + s.familia + ' ' + s.version;
      $('taller-dato').textContent =
        fecha(s.fecha) +
        ' · ' +
        (s.completo ? 'lectura de 512 KiB, restauración sin verificar' : 'solo los mapas') +
        ' · ' +
        textoSuma(s) +
        ' · guardado en ' +
        s.carpeta;
      decir('Preparando los mapas. La primera vez trae las definiciones de MS4X…');
      const m = await post('/mapas/menu', { sesion: id });
      const t = await post('/mapas/tablas', { sesion: id });
      return { s, m, t };
    });
    if (mia !== apertura) return;
    if (!r) {
      // Sin definiciones no hay nada que enseñar: el archivo ya está guardado en la lista.
      if (!sesion) cerrar(false);
      return;
    }
    sesion = r.s;
    menu = r.m;
    soltarMejoras();
    novedades = null;
    tablas = r.t.tablas;
    grupos = r.t.grupos;
    pedido = vacio();
    prueba = null;
    elegida = null;
    modo = 'ahora';
    ir(numero ? 'guardadas' : 'ver');
    pintarPropuesta();
    // Se han actualizado mientras se abría.
    if (conDefiniciones !== definiciones) await refrescarDefiniciones();
  }
  let grupos = {};
  function cerrar(limpiar = true) {
    apertura++;
    olvidar();
    sesion = null;
    if (limpiar) decir('');
    $('taller').hidden = true;
    $('entrada').hidden = false;
    void cargarSesiones();
  }
  const ZONAS = { ver: verMapas, potencia, petardeo, salida, opciones, guardadas };
  function ir(nueva) {
    zona = nueva;
    // Lo que no se pudo traer de MS4X se vuelve a pedir al entrar.
    if (zona === 'opciones') void alVolverConexion();
    for (const b of document.querySelectorAll('[data-mapas-zona]'))
      b.setAttribute('aria-pressed', String(b.dataset.mapasZona === zona));
    pintar();
  }
  function pintar() {
    $('panel').replaceChildren();
    ZONAS[zona]($('panel'));
  }

  /* ---------- Pedido y resultado ---------- */
  function limpio() {
    const p = {};
    if (pedido.rendimiento.length) p.rendimiento = pedido.rendimiento;
    if (pedido.mejoras.length) p.mejoras = pedido.mejoras;
    if (pedido.petardeo) p.petardeo = pedido.petardeo;
    if (pedido.salida) p.salida = pedido.salida;
    if (pedido.cuadroM) p.cuadroM = pedido.cuadroM;
    if (pedido.opciones.length) p.opciones = pedido.opciones;
    if (pedido.casillas.length) p.casillas = pedido.casillas;
    return p;
  }
  const hayPedido = () => Object.keys(limpio()).length > 0;
  function cambiar(fn) {
    fn(pedido);
    const mio = ++vuelta;
    vistazo++;
    prueba = null;
    clearTimeout(temporizador);
    pintarPropuesta(hayPedido() ? 'Calculando…' : '');
    if (zona !== 'ver') pintar();
    if (!hayPedido()) {
      modo = 'ahora';
      if (zona === 'ver' && elegida) void verTabla(elegida);
      return;
    }
    temporizador = setTimeout(async () => {
      try {
        const r = await post('/mapas/probar', {
          sesion: sesion.sesion,
          pedido: limpio(),
          piezas: piezas(),
          ...(elegida ? { tabla: elegida } : {}),
        });
        if (mio !== vuelta) return;
        prueba = r;
        pintarPropuesta();
        if (zona === 'ver' && r.vista && r.vista.tabla === elegida) {
          datos = r.vista;
          pintarTabla();
        }
      } catch (e) {
        if (mio === vuelta) pintarPropuesta('', errText(e));
      }
    }, 250);
  }
  function pintarPropuesta(esperando = '', fallo = '') {
    const caja = $('propuesta');
    caja.hidden = !hayPedido();
    caja.replaceChildren(node('h2', 'Tu propuesta'));
    if (esperando) caja.append(node('p', esperando));
    if (fallo) caja.append(node('p', fallo, 'note'));
    const quitar = button('Empezar de cero', () => cambiar((p) => Object.assign(p, vacio())), true);
    const aMano = pedido.casillas.length
      ? [button('Quitar cambios a mano', () => cambiar((p) => (p.casillas = [])), true)]
      : [];
    if (!prueba) {
      const fila = node('div', null, 'actions');
      fila.append(...aMano, quitar);
      caja.append(fila);
      return;
    }
    const ul = node('ul', null, 'partes-mapa');
    for (const p of prueba.partes) {
      const li = node('li');
      li.append(node('strong', p.titulo), node('p', p.texto));
      if (p.consejo) li.append(node('p', p.consejo, 'muted'));
      ul.append(li);
    }
    caja.append(ul);
    if (prueba.tablas.length) {
      const fila = node('div', null, 'actions');
      fila.append(node('span', 'Ver el cambio en:'));
      for (const t of prueba.tablas)
        fila.append(
          button(
            t.titulo,
            () => {
              modo = 'propuesta';
              elegida = t.tabla;
              ir('ver');
              $('panel').scrollIntoView({ block: 'start' });
            },
            true,
          ),
        );
      caja.append(fila);
    }
    if (prueba.avisos.length) {
      const avisos = node('ul', null, 'note');
      for (const a of prueba.avisos) avisos.append(node('li', a));
      caja.append(avisos);
    }
    // «pendiente»: solo falta la suma que cierra MS4X Flasher al grabar. Lo demás no se guarda.
    const { correctas, pendiente, texto } = prueba.sumas,
      cerrada = correctas || pendiente === 'programa';
    caja.append(
      node(
        'p',
        (cerrada || prueba.iguales ? '' : 'No se puede guardar. ') + texto,
        correctas ? 'good' : 'note',
      ),
    );
    const fila = node('div', null, 'actions'),
      guardar = button('Guardar esta propuesta', () => void guardarPropuesta());
    guardar.disabled = prueba.iguales || !cerrada || guardando;
    fila.append(guardar, ...aMano, quitar);
    caja.append(fila);
  }
  async function guardarPropuesta() {
    if (guardando) return;
    guardando = true;
    const mia = apertura,
      id = sesion.sesion,
      enviado = JSON.stringify(limpio());
    if (prueba) pintarPropuesta();
    const s = await hacer(async () => {
      await post('/mapas/proponer', { sesion: id, pedido: JSON.parse(enviado), piezas: piezas() });
      return post('/mapas/sesion', { sesion: id });
    });
    guardando = false;
    if (mia !== apertura) {
      if (prueba) pintarPropuesta();
      return;
    }
    if (s) sesion = s;
    // Si mientras tanto ha seguido editando, eso no se tira ni se le cambia la pantalla.
    const sigue =
      JSON.stringify(limpio()) !== enviado || $('vista')?.querySelector('input[type="number"]');
    if (!s || sigue) {
      if (prueba) pintarPropuesta();
      if (s) {
        decir('Guardada. Lo que has cambiado mientras se guardaba sigue en tu propuesta.');
        if (zona === 'guardadas') pintar();
      }
      return;
    }
    olvidar();
    pedido = vacio();
    modo = 'ahora';
    pintarPropuesta();
    ir('guardadas');
  }

  /* ---------- Ver mapas ---------- */
  function verMapas(caja) {
    const lateral = node('div', null, 'lista-mapas'),
      vista = node('div', null, 'vista-mapa');
    vista.id = 'mapas-vista';
    const buscar = node('input');
    buscar.type = 'search';
    buscar.placeholder = 'Buscar: picado, ralentí, ventilador…';
    buscar.setAttribute('aria-label', 'Buscar una tabla');
    const lista = node('div');
    const pintarLista = (t) => {
      lista.replaceChildren();
      let grupo = null;
      for (const x of t) {
        if (x.grupo !== grupo) {
          grupo = x.grupo;
          lista.append(node('h3', grupos[grupo] ?? grupo));
        }
        const b = node('button', x.titulo, 'alt');
        b.type = 'button';
        b.dataset.tabla = x.tabla;
        b.title = x.explicacion || x.tabla;
        b.setAttribute('aria-pressed', String(x.tabla === elegida));
        b.addEventListener('click', () => void verTabla(x.tabla));
        lista.append(b);
      }
      if (!t.length) lista.append(node('p', 'No hay ninguna tabla con ese nombre.'));
    };
    let espera,
      turno = 0;
    buscar.addEventListener('input', () => {
      clearTimeout(espera);
      const mio = ++turno,
        q = buscar.value.trim();
      espera = setTimeout(async () => {
        if (!q) return pintarLista(tablas);
        if (!sesion || !lista.isConnected) return;
        const r = await hacer(() =>
          post('/mapas/tablas', { sesion: sesion.sesion, buscar: q, todas: true }),
        );
        if (r && mio === turno && lista.isConnected) pintarLista(r.tablas);
      }, 250);
    });
    lateral.append(buscar, lista);
    caja.append(lateral, vista);
    elegida ??= tablas[0]?.tabla ?? null;
    pintarLista(tablas);
    if (elegida) void verTabla(elegida);
  }
  async function verTabla(nombre) {
    if (elegida !== nombre) corte = 0;
    elegida = nombre;
    for (const b of document.querySelectorAll('[data-tabla]'))
      b.setAttribute('aria-pressed', String(b.dataset.tabla === nombre));
    // Cambiar de sesión, de tabla o de pedido deja vieja esta respuesta, también si es un fallo.
    const mio = ++vistazo,
      id = sesion.sesion;
    decir('');
    try {
      const r = hayPedido()
        ? (
            await post('/mapas/probar', {
              sesion: id,
              pedido: limpio(),
              piezas: piezas(),
              tabla: nombre,
            })
          ).vista
        : await post('/mapas/tabla', { sesion: id, tabla: nombre });
      if (mio !== vistazo || zona !== 'ver') return;
      if (!r) {
        decir('MS4X ya no trae esa tabla. Elige otra.');
        $('vista')?.replaceChildren();
      }
      datos = r;
      pintarTabla();
    } catch (e) {
      if (mio === vistazo) decir(errText(e));
    }
  }
  function botones(opciones, actual, alElegir) {
    const d = node('div', null, 'selector-mapa');
    for (const [id, texto] of opciones) {
      const b = button(texto, () => alElegir(id), true);
      b.setAttribute('aria-pressed', String(id === actual));
      d.append(b);
    }
    return d;
  }
  function pintarTabla() {
    const vista = $('vista');
    if (!vista || !datos) return;
    const t = datos,
      dos = t.valores.length > 1 && t.valores[0].length > 1,
      una = t.valores.length === 1 && t.valores[0].length === 1;
    if (!t.propuesta) modo = 'ahora';
    vista.replaceChildren(node('h2', t.titulo), node('p', t.explicacion || t.original));
    if (una) {
      vista.append(
        node(
          'p',
          G.numero(t.valores[0][0], 2) +
            ' ' +
            t.unidad +
            (t.propuesta && t.propuesta[0][0] !== t.valores[0][0]
              ? ' → ' + G.numero(t.propuesta[0][0], 2) + ' ' + t.unidad
              : ''),
          'figure valor-mapa',
        ),
      );
    } else {
      const forma = dos ? dibujo : dibujo === 'casillas' ? 'casillas' : 'curva';
      const mandos = node('div', null, 'control-row');
      mandos.append(
        botones(
          [...(dos ? [['relieve', 'Relieve']] : []), ['curva', 'Curva'], ['casillas', 'Valores']],
          forma,
          (id) => {
            dibujo = id;
            pintarTabla();
          },
        ),
      );
      if (t.propuesta && forma !== 'curva')
        mandos.append(
          botones(
            [
              ['ahora', 'Ahora'],
              ['propuesta', 'Propuesta'],
              ['diferencia', 'Diferencia'],
            ],
            modo,
            (id) => {
              modo = id;
              pintarTabla();
            },
          ),
        );
      vista.append(mandos);
      if (forma === 'relieve') vista.append(...relieve(t));
      else if (forma === 'curva') vista.append(...curva(t, dos));
      else {
        const marco = node('div', null, 'marco-casillas');
        marco.append(
          G.casillas(t, modo, {
            editar: modo === 'diferencia' ? null : editarCasilla,
            texto: textoCasilla,
          }),
        );
        vista.append(
          marco,
          node(
            'p',
            'Doble clic en una casilla para cambiarla a mano. Unidad: ' +
              (t.unidad || 'sin unidad') +
              '.',
            'muted',
          ),
        );
      }
    }
    if (una)
      vista.append(
        button(
          'Cambiar el valor',
          () => editarCasilla(0, 0, vista.querySelector('.valor-mapa')),
          true,
        ),
      );
    const d = node('details');
    d.append(
      node('summary', 'Nombre de Siemens y texto de MS4X'),
      node('p', t.tabla, 'mono'),
      node('p', t.original, 'muted'),
    );
    vista.append(d);
  }
  function textoCasilla(i, j) {
    const t = datos,
      y = G.ejeDe(t.filas, t.valores.length)[i],
      x = G.ejeDe(t.columnas, t.valores[0].length)[j];
    return (
      [
        t.valores.length > 1 ? G.numero(y, 0) + ' ' + (t.filas.unidad || '') : '',
        t.valores[0].length > 1 ? G.numero(x, 0) + ' ' + (t.columnas.unidad || '') : '',
      ]
        .filter(Boolean)
        .join(', ') +
      ': ' +
      G.numero(t.valores[i][j], 2) +
      (t.propuesta ? ' → ' + G.numero(t.propuesta[i][j], 2) : '') +
      ' ' +
      t.unidad
    );
  }
  function editarCasilla(i, j, celda) {
    const t = datos,
      entrada = node('input');
    entrada.type = 'number';
    entrada.step = 'any';
    entrada.value = (t.propuesta ?? t.valores)[i][j];
    entrada.setAttribute('aria-label', 'Valor nuevo, ' + textoCasilla(i, j));
    let hecho = false;
    const cerrarEntrada = (guardar) => {
      if (hecho) return;
      hecho = true;
      const v = entrada.valueAsNumber;
      if (!guardar || !Number.isFinite(v) || v === (t.propuesta ?? t.valores)[i][j])
        return pintarTabla();
      if (v < t.minimo || v > t.maximo) {
        decir(
          'Ese valor no cabe en la tabla. Va de ' +
            G.numero(t.minimo, 2) +
            ' a ' +
            G.numero(t.maximo, 2) +
            '.',
        );
        return pintarTabla();
      }
      decir('');
      if (modo === 'ahora') modo = 'propuesta';
      cambiar((p) => {
        p.casillas = p.casillas.filter(
          (c) => !(c.tabla === t.tabla && c.fila === i && c.columna === j),
        );
        p.casillas.push({ tabla: t.tabla, fila: i, columna: j, valor: v });
      });
    };
    entrada.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') cerrarEntrada(true);
      if (e.key === 'Escape') cerrarEntrada(false);
    });
    entrada.addEventListener('blur', () => cerrarEntrada(true));
    celda.replaceChildren(entrada);
    entrada.select();
  }
  function relieve(t) {
    const lienzo = node('canvas', null, 'mapa-relieve');
    lienzo.setAttribute('role', 'img');
    lienzo.setAttribute('aria-label', t.titulo + ' en relieve. Los números están en «Valores».');
    let previo = null;
    const pintarRelieve = () => G.relieve(lienzo, t, modo, giro);
    lienzo.addEventListener('pointerdown', (e) => {
      previo = [e.clientX, e.clientY];
      lienzo.setPointerCapture(e.pointerId);
    });
    lienzo.addEventListener('pointermove', (e) => {
      if (!previo) return;
      giro.vuelta += (e.clientX - previo[0]) / 140;
      giro.altura = Math.min(1.35, Math.max(0.15, giro.altura + (e.clientY - previo[1]) / 200));
      previo = [e.clientX, e.clientY];
      pintarRelieve();
    });
    for (const n of ['pointerup', 'pointercancel'])
      lienzo.addEventListener(n, () => (previo = null));
    new ResizeObserver(pintarRelieve).observe(lienzo);
    const nombres = [G.titulo(t.columnas, ''), G.titulo(t.filas, '')].filter(Boolean).join(' y ');
    return [
      lienzo,
      node(
        'p',
        'Arrastra para girarlo. Suelo: ' + nombres + '. Altura: ' + (t.unidad || 'valor') + '.',
        'muted',
      ),
    ];
  }
  function curva(t, dos) {
    const zonaCurva = node('div'),
      dibujar = () => zonaCurva.replaceChildren(G.curva(t, corte));
    if (!dos) {
      dibujar();
      return [zonaCurva];
    }
    const x = G.ejeDe(t.columnas, t.valores[0].length);
    corte = Math.min(corte || Math.floor(x.length * 0.7), x.length - 1);
    const etiqueta = node('label'),
      texto = node('span'),
      mando = node('input');
    mando.type = 'range';
    mando.min = 0;
    mando.max = x.length - 1;
    mando.value = corte;
    const rotular = () =>
      (texto.textContent =
        (G.titulo(t.columnas, 'Columna') || 'Columna') + ': ' + G.numero(x[corte], 0));
    mando.addEventListener('input', () => {
      corte = Number(mando.value);
      rotular();
      dibujar();
    });
    rotular();
    dibujar();
    etiqueta.append(texto, mando);
    const fila = node('div', null, 'control-row');
    fila.append(etiqueta);
    return [fila, zonaCurva];
  }

  /* Un mando deslizante. Al soltarlo se repinta la zona: el foco vuelve a él. */
  function mando(id, titulo, unidad, valor, min, max, paso, alCambiar) {
    const e = node('label'),
      rotulo = (v) => titulo + ': ' + G.numero(v, 0) + ' ' + unidad,
      t = node('span', rotulo(valor)),
      r = node('input');
    Object.assign(r, { id: 'mapas-mando-' + id, type: 'range', min, max, step: paso });
    r.value = valor;
    r.addEventListener('input', () => (t.textContent = rotulo(Number(r.value))));
    r.addEventListener('change', () => {
      alCambiar(Number(r.value));
      $('mando-' + id)?.focus();
    });
    e.append(t, r);
    return e;
  }

  /* ---------- Elegir ---------- */
  const DIBUJOS = {
    bajos: 'coche',
    medios: 'grafica',
    altos: 'potencia',
    consumo: 'gota',
    vanos: 'repro',
    respuesta: 'probar',
  };
  const alternar = (lista, id) =>
    lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id];
  function potencia(caja) {
    caja.append(
      node(
        'p',
        'Elige lo que buscas. Puedes sumar varias cosas; TITÁN calcula con las tablas de tu centralita y te dice cuánto da de verdad.',
      ),
      rejilla(
        ...menu.rendimiento.map((o) =>
          ficha(o.titulo, o.resumen, {
            dibujo: DIBUJOS[o.id],
            puesta: pedido.rendimiento.includes(o.id),
            alPulsar: () => cambiar((p) => (p.rendimiento = alternar(p.rendimiento, o.id))),
          }),
        ),
      ),
    );
  }
  function petardeo(caja) {
    const ahora = pedido.petardeo;
    caja.append(
      node('h2', 'Cuánto'),
      rejilla(
        ...[...menu.petardeo.niveles].reverse().map((n) =>
          ficha(n.titulo, n.resumen, {
            dibujo: 'llama',
            puesta: ahora?.nivel === n.nivel,
            alPulsar: () =>
              cambiar(
                (p) =>
                  (p.petardeo =
                    p.petardeo?.nivel === n.nivel
                      ? null
                      : { boton: p.petardeo?.boton ?? 'siempre', nivel: n.nivel }),
              ),
          }),
        ),
        ficha('Sin petardeo', 'Queda como está en tu mapa', {
          puesta: !ahora,
          dibujo: 'bien',
          alPulsar: () => cambiar((p) => (p.petardeo = null)),
        }),
      ),
      node('h2', 'Cuándo suena'),
      rejilla(
        ...menu.petardeo.botones.map((b) =>
          ficha(
            b.titulo,
            b.id === 'siempre'
              ? 'Con el motor caliente'
              : 'Lo enciendes y lo apagas desde el coche',
            {
              puesta: ahora?.boton === b.id,
              apagada: b.disponible ? null : b.motivo,
              alPulsar: () =>
                cambiar((p) => (p.petardeo = { nivel: p.petardeo?.nivel ?? 1, boton: b.id })),
            },
          ),
        ),
      ),
    );
  }
  function salida(caja) {
    const s = pedido.salida,
      base = { rpm: 3500, boton: 'embrague', antilag: false, velocidad: 20 },
      motivo = menu.salida.disponible ? null : menu.salida.motivo;
    const poner = (cambio) => cambiar((p) => (p.salida = { ...base, ...p.salida, ...cambio }));
    caja.append(
      rejilla(
        ficha('Con el embrague', 'Pisa embrague y gas a fondo', {
          dibujo: 'potencia',
          apagada: motivo,
          puesta: s?.boton === 'embrague',
          alPulsar: () => poner({ boton: 'embrague' }),
        }),
        ficha('Con el control de velocidad', 'Igual, pero solo si lo enciendes en el volante', {
          dibujo: 'opciones',
          apagada: motivo,
          puesta: s?.boton === 'volante',
          alPulsar: () => poner({ boton: 'volante' }),
        }),
        ficha('Sin salida lanzada', 'Queda como está', {
          dibujo: 'bien',
          puesta: !s,
          alPulsar: () => cambiar((p) => (p.salida = null)),
        }),
      ),
    );
    if (!s) return;
    const lag = node('label'),
      marca = node('input');
    marca.type = 'checkbox';
    marca.checked = s.antilag;
    marca.addEventListener('change', () => poner({ antilag: marca.checked }));
    lag.append(marca, ' Anti-lag en marcha, manteniendo «–» en el volante');
    const fila = node('div', null, 'mandos-salida');
    fila.append(
      mando('salida-rpm', 'Vueltas de salida', 'rpm', s.rpm, 2000, 5000, 100, (rpm) =>
        poner({ rpm }),
      ),
      mando('salida-vel', 'Se apaga al pasar de', 'km/h', s.velocidad, 5, 60, 5, (velocidad) =>
        poner({ velocidad }),
      ),
      lag,
    );
    caja.append(fila);
  }
  /* ---------- MS4X: mejoras para este mapa, opciones y repositorio ---------- */
  const DIBUJO_USO = { calle: 'coche', circuito: 'potencia', medir: 'grafica' };
  const USO = { calle: 'Calle', circuito: 'Solo circuito', medir: 'Para medir' };
  const enlace = (texto, url) => {
    const a = node('a', texto, 'enlace-ms4x');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const pedida = (m) =>
    Object.entries(m.pedir).every(([k, ids]) => ids.every((id) => pedido[k].includes(id)));
  function sumar(p, m, poner) {
    for (const [k, ids] of Object.entries(m.pedir)) {
      p[k] = p[k].filter((id) => !ids.includes(id));
      if (poner) p[k].push(...ids);
    }
  }
  function mejora(m) {
    const caja = node('article', null, 'mejora'),
      elegible = m.estado === 'recomendada' || m.estado === 'opcional',
      cuerpo = node(elegible ? 'button' : 'div', null, 'mejora-cuerpo'),
      texto = node('span');
    if (elegible) {
      cuerpo.type = 'button';
      cuerpo.setAttribute('aria-pressed', String(pedida(m)));
      cuerpo.addEventListener('click', () => cambiar((p) => sumar(p, m, !pedida(m))));
    }
    texto.append(node('strong', m.titulo), node('span', m.resumen));
    if (m.motivo) texto.append(node('em', m.motivo));
    // Las de medir tocan el programa: se dice antes de elegirlas.
    else if (elegible && m.uso === 'medir') texto.append(node('em', m.avisos.join(' ')));
    cuerpo.append(icono(elegible && pedida(m) ? 'bien' : DIBUJO_USO[m.uso]), texto);
    const pie = node('p', null, 'mejora-pie');
    const toca = !elegible ? '' : pedida(m) ? ' · en tu propuesta' : ' · toca para añadir';
    pie.append(node('span', USO[m.uso] + toca), enlace('Lo que dice MS4X', m.fuente));
    caja.append(cuerpo, pie);
    return caja;
  }
  /* Qué piezas lleva el motor. Se recuerda en este navegador, sesión por sesión. */
  const PIEZA_SERIE = { admision: 'serie', caudalimetro: 'no se', inyectores: 'no se' };
  const NOMBRE_PIEZA = {
    admision: ['Colector de admisión', { serie: 'El de serie', m54b30: 'El del M54B30 (330)' }],
    caudalimetro: [
      'Caudalímetro',
      { 'no se': 'No lo sé', serie: 'El de serie', m54b30: 'El del 330' },
    ],
    inyectores: ['Inyectores', { 'no se': 'No lo sé', serie: 'Los de serie', otros: 'Otros' }],
  };
  const clavePiezas = () => 'titan-piezas ' + sesion.sesion;
  // Por si el navegador no deja guardar: al menos vale mientras dura la ventana.
  const piezasDeAhora = {};
  function piezas() {
    let p = piezasDeAhora[clavePiezas()];
    if (!p)
      try {
        p = JSON.parse(localStorage.getItem(clavePiezas()));
      } catch {}
    return Object.fromEntries(
      Object.entries(PIEZA_SERIE).map(([k, v]) => [
        k,
        Object.hasOwn(NOMBRE_PIEZA[k][1], p?.[k]) ? p[k] : v,
      ]),
    );
  }
  let enfocar = null;
  function cambiarPieza(k, v) {
    const p = { ...piezas(), [k]: v };
    piezasDeAhora[clavePiezas()] = p;
    try {
      localStorage.setItem(clavePiezas(), JSON.stringify(p));
    } catch {}
    enfocar = 'pieza-' + k;
    soltarMejoras();
    // Los avisos de la propuesta también dependen de las piezas.
    cambiar(() => {});
  }
  function elegirPiezas() {
    const p = piezas(),
      caja = node('div', null, 'piezas-motor');
    for (const [k, [titulo, valores]] of Object.entries(NOMBRE_PIEZA)) {
      if (k !== 'admision' && p.admision === 'serie') continue;
      const e = node('label', titulo),
        s = node('select');
      s.id = 'mapas-pieza-' + k;
      for (const [v, texto] of Object.entries(valores)) {
        const o = node('option', texto);
        o.value = v;
        s.append(o);
      }
      s.value = p[k];
      s.addEventListener('change', () => cambiarPieza(k, s.value));
      e.append(s);
      caja.append(e);
    }
    return [node('h2', 'Qué lleva tu motor'), caja];
  }
  function guiaPiezas(g) {
    const d = node('div', null, 'sub'),
      pasos = node('ol', null, 'guia-piezas'),
      avisos = node('ul', null, 'note'),
      fuentes = node('p');
    d.append(node('h2', g.titulo), node('p', g.resumen + ' ' + g.ganancia));
    for (const x of g.parar) d.append(node('p', 'Para antes de seguir. ' + x, 'note'));
    for (const x of g.pasos) {
      const li = node('li');
      li.append(
        node('strong', x.titulo),
        node('span', x.bloqueado ? 'En espera. ' + x.texto : x.texto),
        node('span', 'Hace falta: ' + x.haceFalta.join('; ') + '.', 'muted'),
      );
      pasos.append(li);
    }
    avisos.append(...g.avisos.map((x) => node('li', x)));
    fuentes.append(
      enlace('Del 2.5 M52TU al M54, en MS4X', g.fuentes[0]),
      ' ',
      enlace('MS42 explicada, en MS4X', g.fuentes[1]),
    );
    d.append(pasos, avisos, fuentes);
    return d;
  }
  function grupoMejoras(titulo, lista) {
    const d = node('div', null, 'mejoras');
    d.append(...lista.map(mejora));
    return [node('h2', titulo), d];
  }
  function pintarMejoras(caja) {
    const de = (estado) => mejoras.mejoras.filter((m) => m.estado === estado),
      buenas = de('recomendada'),
      faltan = buenas.filter((m) => !pedida(m));
    caja.replaceChildren(
      node(
        'p',
        (mejoras.motor
          ? 'Tu mapa es de un ' + mejoras.motor.titulo + '. '
          : 'TITÁN no reconoce el motor de este mapa. ') + mejoras.version.texto,
      ),
    );
    if (mejoras.admitePiezas) caja.append(...elegirPiezas());
    if (mejoras.guia) caja.append(guiaPiezas(mejoras.guia));
    if (buenas.length) {
      caja.append(...grupoMejoras('Lo que MS4X mejora en tu mapa', buenas));
      const fila = node('div', null, 'actions');
      fila.append(
        faltan.length
          ? button(
              buenas.length === 1 ? 'Añadirla a mi propuesta' : 'Añadir todas a mi propuesta',
              () => cambiar((p) => faltan.forEach((m) => sumar(p, m, true))),
            )
          : button(
              'Quitar de mi propuesta',
              () => cambiar((p) => buenas.forEach((m) => sumar(p, m, false))),
              true,
            ),
      );
      caja.append(fila);
    }
    for (const [estado, titulo] of [
      ['opcional', 'Si las quieres'],
      ['puesta', 'Tu mapa ya las lleva'],
    ])
      if (de(estado).length) caja.append(...grupoMejoras(titulo, de(estado)));
    const no = de('no');
    if (no.length) {
      const d = node('details'),
        l = node('div', null, 'mejoras');
      l.append(...no.map(mejora));
      d.append(node('summary', 'Ahora no valen para este mapa (' + no.length + ')'), l);
      caja.append(d);
    }
    if (mejoras.incompleto)
      caja.append(
        node(
          'p',
          'Falta algo por traer de MS4X. TITÁN volverá a mirar cuando haya conexión.',
          'note',
        ),
      );
    caja.append(node('p', mejoras.fuera, 'muted'));
    if (enfocar) $(enfocar)?.focus();
    enfocar = null;
  }
  async function verMejoras(caja) {
    if (mejoras) return pintarMejoras(caja);
    const mio = ++turnoMejoras;
    caja.append(node('p', 'Mirando tu mapa…'));
    try {
      const r = await post('/mapas/mejoras', { sesion: sesion.sesion, piezas: piezas() });
      if (mio !== turnoMejoras) return;
      mejoras = r;
      const ahora = $('mejoras');
      if (ahora) pintarMejoras(ahora);
    } catch (e) {
      caja.replaceChildren(node('p', errText(e), 'note'));
    }
  }
  /* Vuelve la conexión: lo que faltaba de MS4X se pide otra vez. */
  async function alVolverConexion() {
    if (!sesion || !mejoras?.incompleto) return;
    const mia = apertura;
    soltarMejoras();
    const m = await post('/mapas/menu', { sesion: sesion.sesion }).catch(() => null);
    if (mia !== apertura) return;
    if (m) menu = m;
    if (zona === 'opciones') pintar();
  }
  window.addEventListener('online', () => void alVolverConexion());
  const ESTADO_REPO = {
    dentro: 'Dentro de TITÁN',
    aparte: 'Programa aparte',
    fuera: 'No se usa',
    nuevo: 'Nuevo',
  };
  async function verRepositorio(caja, renovar = false) {
    caja.replaceChildren(node('h2', 'Repositorio de MS4X'), node('p', 'Mirando en MS4X…'));
    try {
      const r = await post('/mapas/repositorio', { renovar });
      if (renovar && r.conexion) void alVolverConexion();
      const rejas = node('div', null, 'mejoras'),
        guias = node('ul', null, 'guias-ms4x');
      for (const x of r.repositorios) {
        const a = node('article', null, 'mejora repositorio'),
          c = node('div', null, 'mejora-cuerpo'),
          t = node('span'),
          pie = node('p', null, 'mejora-pie');
        t.append(node('strong', x.titulo), node('span', x.trae), node('em', x.titan));
        c.append(icono(x.uso === 'dentro' ? 'bien' : 'abrir'), t);
        pie.append(
          node(
            'span',
            ESTADO_REPO[x.uso] +
              (x.actualizado
                ? ' · actualizado el ' + new Date(x.actualizado).toLocaleDateString('es-ES')
                : ''),
          ),
          enlace('Abrir en GitHub', x.enlace),
        );
        a.append(c, pie);
        rejas.append(a);
      }
      for (const g of r.guias) {
        const li = node('li');
        li.append(enlace(g.titulo, g.enlace), node('span', g.resumen));
        guias.append(li);
      }
      const fila = node('div', null, 'actions');
      fila.append(button('Volver a mirar', () => void verRepositorio(caja, true), true));
      caja.replaceChildren(
        node('h2', 'Repositorio de MS4X'),
        node(
          'p',
          r.conexion
            ? 'Mirado el ' +
                fecha(r.consultado) +
                '. Todo es de MS4X, con licencia ' +
                r.licencia +
                '.'
            : 'Ahora no hay conexión con MS4X. Esto es lo último que TITÁN sabe.',
        ),
        rejas,
        node('h3', 'Sus guías'),
        guias,
        fila,
      );
    } catch (e) {
      caja.replaceChildren(node('h2', 'Repositorio de MS4X'), node('p', errText(e), 'note'));
    }
  }
  /* Las luces del cuadro M3 se eligen como las demás, y debajo se ajusta cuándo se encienden. */
  function lucesCuadro(o) {
    const l = menu.cuadroM,
      p = pedido.cuadroM,
      caja = node('div', null, 'opcion-ajustable');
    const partida = { rpmCambio: l.rpmCambio?.valor, aceiteCaliente: l.aceiteCaliente?.valor };
    caja.append(
      ficha(o.titulo, o.explicacion, {
        puesta: !!p || pedido.opciones.includes(o.id),
        apagada: l.disponible ? null : o.explicacion + ' ' + l.motivo,
        alPulsar: () =>
          cambiar((x) => {
            const estaba = x.cuadroM || x.opciones.includes(o.id);
            x.opciones = x.opciones.filter((id) => id !== o.id);
            x.cuadroM = estaba ? null : partida;
          }),
      }),
    );
    if (l.puesta) caja.append(node('p', 'Tu centralita ya la lleva. Puedes cambiar sus puntos.'));
    if (!p) return caja;
    const v = { ...partida, ...p },
      fila = node('div', null, 'mandos-salida');
    const uno = (id, titulo, unidad, clave) =>
      mando(id, titulo, unidad, v[clave], l[clave].minimo, l[clave].maximo, l[clave].paso, (n) =>
        cambiar((x) => (x.cuadroM = { ...v, [clave]: n })),
      );
    fila.append(
      uno('luz-rpm', 'Todas encendidas, para cambiar', 'rpm', 'rpmCambio'),
      uno('luz-aceite', 'Aceite caliente', '°C', 'aceiteCaliente'),
      node(
        'p',
        'MS4X trae ' +
          G.numero(l.rpmCambio.serie, 0) +
          ' rpm y ' +
          l.aceiteCaliente.serie +
          ' °C. El tope de vueltas es el corte de tu mapa.',
        'muted',
      ),
    );
    caja.append(fila);
    return caja;
  }
  function opciones(caja) {
    const propias = node('div');
    propias.id = 'mapas-mejoras';
    caja.append(propias);
    void verMejoras(propias);
    // Las de medir ya salen arriba, propuestas o con el motivo por el que no valen.
    const lista = menu.opciones,
      todas = node('details'),
      elegidas = lista.filter(
        (o) => pedido.opciones.includes(o.id) || (o.id === 'cuadro-m' && pedido.cuadroM),
      ).length;
    todas.open = opcionesAbiertas;
    todas.addEventListener('toggle', () => (opcionesAbiertas = todas.open));
    todas.append(
      node(
        'summary',
        'Todas las opciones de programa de MS4X (' +
          lista.length +
          (elegidas ? ', ' + elegidas + ' en tu propuesta' : '') +
          ')',
      ),
    );
    if (lista.length)
      todas.append(
        rejilla(
          ...lista.map((o) =>
            o.id === 'cuadro-m'
              ? lucesCuadro(o)
              : ficha(o.titulo, o.puesta ? 'Tu centralita ya la lleva.' : o.explicacion, {
                  puesta: o.puesta || pedido.opciones.includes(o.id),
                  apagada: o.puesta
                    ? 'Tu centralita ya la lleva.'
                    : o.disponible
                      ? null
                      : o.explicacion + ' ' + o.motivo,
                  alPulsar: () => cambiar((p) => (p.opciones = alternar(p.opciones, o.id))),
                }),
          ),
        ),
      );
    else
      todas.append(
        node('p', 'MS4X no tiene opciones para esta versión, o no hay internet para traerlas.'),
      );
    const n = node('div', null, 'sub'),
      repo = node('details');
    repo.append(node('summary', 'Repositorio de MS4X'));
    repo.addEventListener(
      'toggle',
      () => {
        const d = node('div');
        repo.append(d);
        void verRepositorio(d);
      },
      { once: true },
    );
    n.id = 'mapas-novedades';
    caja.append(todas, repo, n);
    pintarNovedades(novedades);
    const edad = Date.now() - Date.parse(menu.ms4x.consultado ?? '');
    if (!(edad >= 0 && edad < 86400000)) void buscarNovedades(true);
  }
  let opcionesAbiertas = false;
  function pintarNovedades(r, texto = '') {
    const caja = $('novedades');
    if (!caja) return;
    caja.replaceChildren(node('h2', 'Novedades de MS4X'));
    const activos = Object.entries(menu.ms4x.activos).filter(([k]) =>
      k.includes(menu.familia + ' ' + menu.version),
    );
    for (const [k, v] of activos)
      caja.append(
        node(
          'p',
          (k.startsWith('mapas') ? 'Mapas' : 'Opciones') +
            ': versión ' +
            v.version +
            (v.revisada ? '' : ' (nueva, sin revisar por TITÁN)'),
        ),
      );
    if (texto) caja.append(node('p', texto));
    const nuevas = r?.versiones.filter((v) => v.hayNueva) ?? [];
    for (const v of nuevas)
      caja.append(
        node(
          'p',
          v.familia +
            ' ' +
            v.calibracion +
            ' · ' +
            v.tipo +
            ': hay una versión ' +
            v.publicada +
            (v.revisada ? '.' : ', todavía sin revisar por TITÁN.'),
        ),
      );
    const fila = node('div', null, 'actions');
    if (nuevas.length) fila.append(button('Actualizar', () => void actualizarMs4x()));
    fila.append(button('Buscar novedades', () => void buscarNovedades(false), true));
    caja.append(fila);
  }
  async function buscarNovedades(callada) {
    pintarNovedades(null, 'Mirando en ms4x.net…');
    try {
      const r = await post('/mapas/novedades', {});
      novedades = r;
      menu.ms4x.consultado = r.consultado;
      void alVolverConexion();
      pintarNovedades(
        r,
        r.versiones.some((v) => v.hayNueva) ? '' : 'Tienes lo último que ha publicado MS4X.',
      );
    } catch (e) {
      pintarNovedades(
        null,
        callada ? 'No hay conexión con MS4X. Sigues con lo que ya tienes.' : errText(e),
      );
    }
  }
  /* Lo calculado con las definiciones de antes ya no vale: ni se enseña ni se guarda. */
  async function refrescarDefiniciones() {
    if (!sesion) return;
    const mia = apertura,
      id = sesion.sesion;
    soltarMejoras();
    novedades = null;
    olvidar();
    pintarPropuesta(hayPedido() ? 'Calculando…' : '');
    const [m, t] = await Promise.all(
      ['/mapas/menu', '/mapas/tablas'].map((ruta) => post(ruta, { sesion: id }).catch(() => null)),
    );
    if (mia !== apertura) return;
    if (m) menu = m;
    if (t) {
      ({ tablas, grupos } = t);
      // La tabla abierta puede haber desaparecido.
      if (!tablas.some((x) => x.tabla === elegida)) elegida = null;
    }
    cambiar(() => {});
    if (zona === 'ver') pintar();
  }
  async function actualizarMs4x() {
    pintarNovedades(null, 'Trayendo la versión nueva…');
    const mia = apertura;
    let r, fallo;
    try {
      r = await post('/mapas/actualizar', {});
    } catch (e) {
      // Puede haber traído una parte antes de fallar: se recalcula igual.
      fallo = e;
    }
    definiciones++;
    // La sesión abierta ahora puede ser otra: también se refresca, pero sin contarle lo de esta.
    await refrescarDefiniciones();
    if (mia !== apertura) return;
    if (fallo) return pintarNovedades(null, errText(fallo));
    const nuevas = r.aplicadas.flatMap((a) => a.cambios?.nuevas ?? []);
    pintarNovedades(
      null,
      r.alDia
        ? 'Ya estabas al día.'
        : 'Actualizado.' + (nuevas.length ? ' Nuevo: ' + nuevas.slice(0, 12).join(', ') + '.' : ''),
    );
  }

  /* ---------- Propuestas guardadas ---------- */
  async function descargar(numero) {
    await hacer(async () => {
      const r = await fetch('/mapas/archivo', {
        method: 'POST',
        headers: { 'X-Session': clave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sesion: sesion.sesion, ...(numero ? { propuesta: numero } : {}) }),
      });
      if (!r.ok) throw Error('No se pudo sacar el archivo.');
      const url = URL.createObjectURL(await r.blob()),
        a = node('a');
      a.href = url;
      a.download = sesion.sesion + (numero ? ' propuesta ' + numero : ' original') + '.bin';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
  }
  function guardadas(caja) {
    const original = node('div', null, 'sub');
    original.append(
      node('h2', 'Mapa original'),
      node('p', 'Tal como estaba. No se cambia nunca.'),
      button('Descargar el original', () => void descargar(null), true),
    );
    caja.append(original);
    for (const p of [...sesion.propuestas].reverse()) {
      const d = node('div', null, 'sub'),
        fila = node('div', null, 'actions');
      d.append(
        node('h2', 'Propuesta ' + p.numero + ' · ' + p.titulo),
        node('p', fecha(p.fecha) + ' · ' + p.sumas.texto, 'muted'),
      );
      if (p.notas) d.append(node('p', p.notas));
      fila.append(
        button('Descargar el archivo', () => void descargar(p.numero)),
        button(
          'Seguir desde esta',
          () => {
            cambiar((x) => Object.assign(x, vacio(), structuredClone(p.pedido)));
            $('propuesta').scrollIntoView({ block: 'nearest' });
          },
          true,
        ),
      );
      d.append(fila);
      caja.append(d);
    }
    caja.append(
      node(
        'p',
        sesion.propuestas.length
          ? 'TITÁN prepara el archivo, no lo graba en la centralita. Grábalo con MS4X Flasher, con el cargador puesto y el original a mano.'
          : 'Todavía no hay propuestas. Elige algo en Potencia, Petardeo, Salida o Mejoras MS4X y guárdalo.',
      ),
    );
  }

  /* ---------- Botones fijos ---------- */
  $('leer').addEventListener('click', () => {
    $('lectura').hidden = !$('lectura').hidden;
    const m = /MS4[23]/.exec(byId('coche-leido').textContent);
    if (m) $('familia').value = m[0];
  });
  $('empezar').addEventListener('click', () => void leer());
  $('cancelar').addEventListener('click', () => void enviar('/mapas/cancelar', {}).catch(() => {}));
  $('ver-repositorio').addEventListener('click', () => {
    const caja = $('repositorio');
    caja.hidden = !caja.hidden;
    $('ver-repositorio').setAttribute('aria-expanded', String(!caja.hidden));
    if (!caja.hidden) {
      void verRepositorio(caja).then(() => caja.scrollIntoView({ block: 'nearest' }));
    }
  });
  $('abrir').addEventListener('click', () => $('archivo').click());
  $('archivo').addEventListener('change', () => {
    const f = $('archivo').files[0];
    $('archivo').value = '';
    if (f) void subir(f);
  });
  $('volver').addEventListener('click', async () => {
    if (
      hayPedido() &&
      !(await confirmar(
        'Salir sin guardar',
        'La propuesta que estás preparando se pierde. El mapa original sigue guardado.',
      ))
    )
      return;
    pedido = vacio();
    cerrar();
  });
  for (const b of document.querySelectorAll('[data-mapas-zona]'))
    b.addEventListener('click', () => ir(b.dataset.mapasZona));
  let cargada = false;
  const alEntrar = () => {
    if (cargada || location.hash !== '#mapas') return;
    cargada = true;
    void cargarSesiones();
    // Si la ventana se cerró durante una lectura, se retoma donde iba.
    void enviar('/mapas/progreso', {})
      .then((p) => {
        if (!p.activa) return;
        $('lectura').hidden = false;
        void seguirLectura();
      })
      .catch(() => {});
  };
  window.addEventListener('hashchange', alEntrar);
  alEntrar();
}
