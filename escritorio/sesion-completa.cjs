'use strict';
/* Sesión completa: módulos y averías, codificación y mapa, uno detrás de otro y todo guardado.
   Solo lee. Si un paso falla se apunta y se sigue; sin cable no se insiste.
   Lo usan la aplicación y el servidor MCP. */
const fs = require('node:fs');
const path = require('node:path');
const { recogerVehiculo } = require('./recoger-vehiculo.cjs');

const SIN_CABLE =
  /^(?:No se detecta el cable|Otro programa está usando el cable|EDIABAS no está configurado)/;
// Solo estas dos familias tienen lectura de mapas.
const FAMILIA = Object.freeze({ MS420DS0: 'MS42', MS430DS0: 'MS43' });
// El bastidor no sale de su módulo: ni en el resumen ni en la copia de la nube.
const BASTIDOR = /FAHRGESTELL|FGST|FG_NR|FGNR|VIN/i;
const ALCANCES = Object.freeze(['completo', 'mapas', 'no']);

class SesionError extends Error {
  constructor(mensaje, status = 422) {
    super(mensaje);
    this.status = status;
  }
}
const mensajeDe = (e) => (typeof e?.message === 'string' && e.message) || 'No se completó.';
const contar = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

function crearSesionCompleta({
  root,
  catalogo,
  ejecutar,
  informes,
  codificacion,
  mapas,
  clock = Date.now,
}) {
  let actual = null;
  const activa = () => actual?.activa === true;

  function progreso() {
    if (!actual) return { activa: false, pasos: [] };
    const { cancelar, ...publico } = actual;
    const p = structuredClone(publico);
    const mapa = p.pasos.find((x) => x.id === 'mapa');
    if (mapa.estado === 'en curso') {
      const m = mapas.progreso();
      if (m.activa) Object.assign(mapa, { porcentaje: m.porcentaje, quedan: m.quedan });
    }
    return { ...p, cancelando: p.activa && cancelar };
  }
  function cancelar() {
    if (activa()) {
      actual.cancelar = true;
      mapas.cancelar();
    }
    return progreso();
  }

  async function leerModulos(paso) {
    let corte = null,
      hechos = new Set();
    const datos = await recogerVehiculo({
      catalogo,
      modo: 'fisico',
      confirmado: true,
      ejecutar: async (solicitud) => {
        if (actual.cancelar) throw Error('Cancelado antes de leerlo.');
        if (corte) throw Error(corte);
        hechos.add(solicitud.modulo);
        const m = catalogo.find((x) => x.id === solicitud.modulo);
        paso.texto = m.nombre;
        paso.porcentaje = Math.floor((100 * (hechos.size - 1)) / catalogo.length);
        try {
          return await ejecutar(solicitud);
        } catch (e) {
          if (SIN_CABLE.test(mensajeDe(e))) corte = mensajeDe(e);
          throw e;
        }
      },
    });
    const leidos = datos.modulos.filter((m) => ['ok', 'parcial'].includes(m.estado));
    if (!leidos.length) {
      if (corte) throw new SesionError(corte, 503);
      if (!actual.cancelar)
        throw new SesionError('No ha contestado ningún módulo. Pon el contacto y repasa el cable.');
    }
    if (leidos.length) actual.origen = 'REAL';
    const averias = leidos.reduce((n, m) => n + (m.averias?.length ?? 0), 0);
    paso.estado = leidos.length === datos.modulos.length ? 'hecho' : 'con avisos';
    paso.texto =
      leidos.length +
      ' de ' +
      contar(datos.modulos.length, 'módulo', 'módulos') +
      ' · ' +
      contar(averias, 'avería', 'averías');
    paso.avisos = datos.modulos
      .filter((m) => !leidos.includes(m))
      .map((m) => m.nombre + ': ' + (m.motivo || 'sin respuesta.'));
    return { datos, corte };
  }

  async function leerCodificacion(paso, datos) {
    const callados = new Set(
      datos.modulos.filter((m) => m.estado === 'sin respuesta').map((m) => m.id),
    );
    const lista = codificacion.modulos(),
      leidas = [];
    for (const [i, { id, nombre }] of lista.entries()) {
      if (actual.cancelar) break;
      paso.texto = nombre;
      paso.porcentaje = Math.floor((100 * i) / lista.length);
      if (callados.has(id)) {
        paso.avisos.push(nombre + ': no contestó al leer las averías.');
        continue;
      }
      try {
        const r = await codificacion.leer({ modulo: id });
        leidas.push({
          modulo: id,
          nombre,
          referencia: r.referencia,
          ficha: r.ficha,
          copia: r.copia,
          opciones: r.funciones
            .filter((f) => !BASTIDOR.test(f.clave))
            .map(({ clave, titulo, valorTexto }) => ({ clave, titulo, valor: valorTexto })),
        });
      } catch (e) {
        // Muchos E46 no llevan ayuda al aparcamiento: que no conteste no es un fallo.
        paso.avisos.push(
          nombre + ': ' + mensajeDe(e) + (id === 'aparcamiento' ? ' Puede que no lo lleve.' : ''),
        );
        if (SIN_CABLE.test(mensajeDe(e))) break;
      }
    }
    paso.estado = !leidas.length ? 'no hecho' : paso.avisos.length ? 'con avisos' : 'hecho';
    paso.texto = contar(leidas.length, 'módulo copiado', 'módulos copiados');
    return leidas;
  }

  async function leerMapa(paso, datos, { mapa, coche }) {
    const omitir = (texto) => {
      paso.estado = 'no hecho';
      paso.texto = texto;
      return null;
    };
    if (mapa === 'no') return omitir('No lo has pedido.');
    const motor = datos.modulos.find((m) => m.id === 'motor');
    if (!['ok', 'parcial'].includes(motor?.estado))
      return omitir('El motor no se ha identificado. Sin saber su centralita no se lee el mapa.');
    const familia = FAMILIA[motor.identificacion?.variante];
    if (!familia) return omitir('Esta centralita no es MS42 ni MS43. TITÁN no lee su mapa.');
    let s;
    try {
      s = await mapas.leerCoche({ familia, completo: mapa === 'completo', coche });
    } catch (e) {
      const motivo = mensajeDe(e);
      if (
        e.codigo === 'FLASH_SIN_CONTRATO' ||
        actual.cancelar ||
        mapa !== 'completo' ||
        SIN_CABLE.test(motivo)
      )
        return omitir(motivo);
      // La lectura entera tarda mucho más: si se corta, se salva al menos la parte de los mapas.
      paso.avisos.push('Lectura entera: ' + motivo);
      try {
        s = await mapas.leerCoche({ familia, completo: false, coche });
      } catch (e2) {
        return omitir(mensajeDe(e2));
      }
    }
    paso.estado = paso.avisos.length ? 'con avisos' : 'hecho';
    paso.texto =
      s.familia + ' ' + s.version + ' · ' + (s.completo ? 'lectura entera' : 'solo los mapas');
    return {
      sesion: s.sesion,
      familia: s.familia,
      version: s.version,
      completo: s.completo,
      sha256: s.sha256,
    };
  }

  /* Carpeta nueva dentro de Sesiones: la copia en Drive ya la recoge. Nunca pisa otra. */
  function guardar(contenido, archivos) {
    const base = path.join(root, 'Sesiones');
    fs.mkdirSync(base, { recursive: true });
    const d = new Date(clock()),
      p = (n) => String(n).padStart(2, '0');
    const nombre =
      [d.getFullYear(), p(d.getMonth() + 1), p(d.getDate())].join('-') +
      ' ' +
      p(d.getHours()) +
      p(d.getMinutes()) +
      p(d.getSeconds()) +
      ' sesión completa';
    let id = nombre;
    for (let i = 2; ; i++) {
      try {
        fs.mkdirSync(path.join(base, id));
        break;
      } catch (e) {
        if (e.code !== 'EEXIST' || i > 99) throw e;
        id = nombre + ' (' + i + ')';
      }
    }
    const dir = path.join(base, id);
    for (const [tipo, archivo] of Object.entries(archivos))
      fs.writeFileSync(path.join(dir, 'informe.' + tipo), informes.leer(archivo), { flag: 'wx' });
    fs.writeFileSync(
      path.join(dir, 'sesion completa.json'),
      JSON.stringify({ formato: 'titan-sesion-completa/1', sesion: id, ...contenido }, null, 2) +
        '\n',
      { flag: 'wx' },
    );
    return 'Sesiones/' + id;
  }

  async function hacer(pedido) {
    const [pModulos, pCodificacion, pMapa, pGuardar] = actual.pasos;
    const empezar = (p) => Object.assign(p, { estado: 'en curso', texto: '' });
    const acabar = (p) => delete p.porcentaje;

    empezar(pModulos);
    const { datos, corte } = await leerModulos(pModulos);
    acabar(pModulos);
    actual.lecturaPanel = {
      modo: 'fisico',
      destino: 'coche',
      fecha: new Date(clock()).toISOString(),
      modulos: datos.modulos,
      tension: datos.tension,
      inmovilizador: datos.inmovilizador,
    };

    const saltar = (p) =>
      Object.assign(p, { estado: 'no hecho', texto: corte ?? 'Cancelado antes de empezar.' });
    let codificaciones = [],
      mapa = null;
    if (corte || actual.cancelar) saltar(pCodificacion);
    else {
      empezar(pCodificacion);
      codificaciones = await leerCodificacion(pCodificacion, datos);
      acabar(pCodificacion);
    }
    if (corte || actual.cancelar) saltar(pMapa);
    else {
      empezar(pMapa);
      mapa = await leerMapa(pMapa, datos, pedido);
      acabar(pMapa);
    }

    // Aunque se cancele a medias, lo que ya se ha leído se guarda.
    empezar(pGuardar);
    const archivos = informes.vehiculo(datos);
    actual.archivos = archivos;
    actual.mapa = mapa;
    actual.carpeta = guardar(
      {
        fecha: new Date(clock()).toISOString(),
        coche: pedido.coche,
        origen: actual.origen,
        cancelada: actual.cancelar,
        pasos: actual.pasos
          .filter((p) => p !== pGuardar)
          .map(({ titulo, estado, texto, avisos }) => ({ titulo, estado, texto, avisos })),
        modulos: datos.modulos,
        codificacion: codificaciones,
        mapa,
      },
      archivos,
    );
    Object.assign(pGuardar, { estado: 'hecho', texto: actual.carpeta });
    void mapas.nube.sincronizar();
  }

  /* Empieza y devuelve la promesa del final; el avance se pregunta con progreso(). */
  function iniciar({ mapa = 'completo', coche = '' } = {}) {
    if (activa()) throw new SesionError('Ya hay una sesión en marcha.', 409);
    if (!ALCANCES.includes(mapa) || typeof coche !== 'string')
      throw new SesionError('Elige qué parte del mapa quieres leer.');
    actual = {
      activa: true,
      cancelar: false,
      inicio: new Date(clock()).toISOString(),
      error: null,
      carpeta: null,
      archivos: null,
      mapa: null,
      lecturaPanel: null,
      pasos: [
        ['modulos', 'Módulos y averías'],
        ['codificacion', 'Copia de la codificación'],
        ['mapa', 'Mapa de la centralita'],
        ['guardar', 'Guardar el informe'],
      ].map(([id, titulo]) => ({ id, titulo, estado: 'pendiente', texto: '', avisos: [] })),
    };
    const sesion = actual;
    return hacer({ mapa, coche: coche.trim().slice(0, 60) })
      .catch((e) => {
        sesion.error = e instanceof SesionError ? e.message : 'No se completó la sesión.';
        for (const p of sesion.pasos)
          if (['en curso', 'pendiente'].includes(p.estado)) {
            p.estado = 'no hecho';
            delete p.porcentaje;
          }
      })
      .then(() => {
        sesion.activa = false;
        return progreso();
      });
  }
  return { iniciar, progreso, cancelar };
}
module.exports = { crearSesionCompleta, SesionError };
