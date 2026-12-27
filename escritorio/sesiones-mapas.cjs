'use strict';
/* Sesiones de mapas: leer el mapa del coche o abrir un archivo, guardarlo, proponer y dejar
   el archivo nuevo al lado del original. Lo usan la aplicación y el servidor MCP. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const M = require('./mapas-dme.cjs');
const { crearMs4x, MapaError } = require('./ms4x.cjs');
const { proponerMejoras, avisosPiezas, leerPiezas, motorDe } = require('./mejoras-ms4x.cjs');
const { crearNube } = require('./nube.cjs');

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const NOMBRE = /^\d{4}-\d{2}-\d{2} \d{6} MS4[23] [0-9A-F]{6}(?: \(\d+\))?$/;
const TROZO = 128,
  TANDA = 64;
const FALLOS = {
  2: 'No se detecta el cable. Enchúfalo al PC.',
  3: 'Otro programa está usando el cable. Ciérralo y vuelve a leer.',
  4: 'EDIABAS no está configurado para este cable. Repasa «Comprobar el cable».',
  5: 'La centralita ha tardado demasiado. Vuelve a leer.',
  6: 'La centralita no contesta. Pon el contacto.',
};
const sello = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    '-' +
    p(d.getMonth() + 1) +
    '-' +
    p(d.getDate()) +
    ' ' +
    p(d.getHours()) +
    p(d.getMinutes()) +
    p(d.getSeconds())
  );
};

function crearMapas({ root, simularTramo, descargar, clock = Date.now, buscarDrive }) {
  const carpeta = path.join(root, 'Sesiones');
  const ms4x = crearMs4x({ carpeta: path.join(root, 'definiciones'), descargar, clock });
  const nube = crearNube({ root, clock, ...(buscarDrive ? { buscar: buscarDrive } : {}) });
  // Solo se inyecta en pruebas. El lector de diagnóstico nunca es un backend flash.
  const simulada = Symbol('simulada');
  const historial = [];
  // Prueba de contrato sin puerto ni implementación física. Una única reserva para las tres pasadas.
  async function ensayarFlash({ familia, completo = false, version }, adaptador) {
    if (
      !['MS42', 'MS43'].includes(familia) ||
      typeof completo !== 'boolean' ||
      typeof version !== 'string'
    )
      throw new MapaError('Petición de ensayo no válida.');
    if (lectura?.activa) throw new MapaError('Operación en curso.', 409);
    const longitud = completo ? M.CAL[familia].completo : M.CAL[familia].largo;
    const operacion = completo ? 'B02' : 'B01';
    lectura = {
      activa: true,
      origen: 'SIMULADO',
      familia,
      operacion,
      total: 3,
      hechos: 0,
      inicio: clock(),
      sesion: null,
    };
    try {
      return await adaptador.exclusivo(async () => {
        const huellas = [];
        let bytes;
        for (let pasada = 1; pasada <= 3; pasada++) {
          if (lectura.cancelar) throw new MapaError('Lectura cancelada.');
          const r = await adaptador.leer({ familia, version, operacion, pasada });
          if (
            lectura.cancelar ||
            r?.estado !== 'OK' ||
            !Buffer.isBuffer(r.bytes) ||
            r.bytes.length !== longitud
          )
            throw new MapaError('Ensayo interrumpido o incompleto.');
          bytes = Buffer.from(r.bytes);
          const m = M.abrir(bytes);
          if (m.familia !== familia || m.version !== version || m.completo !== completo)
            throw new MapaError('Variante o versión incompatible.');
          huellas.push(sha256(bytes));
          if (huellas.at(-1) !== huellas[0]) throw new MapaError('Lecturas diferentes.');
          lectura.hechos = pasada;
        }
        const ficha = guardar(bytes, { procedencia: simulada, huellas });
        lectura.sesion = ficha.sesion;
        return ficha;
      });
    } catch (e) {
      lectura.error = 'Ensayo no completado.';
      throw e;
    } finally {
      lectura.activa = false;
    }
  }
  function bloqueoFlash({ familia, completo = false }) {
    if (!['MS42', 'MS43'].includes(familia) || typeof completo !== 'boolean')
      throw new MapaError('Elige MS42 o MS43 y un alcance válido.');
    if (lectura?.activa) throw new MapaError('Operación en curso.', 409);
    lectura = null;
    const operacion = completo ? 'B02' : 'B01';
    const ultimo = {
      operacion,
      familia,
      alcance: completo ? 'imagen-flash' : 'calibracion',
      estado: 'BLOQUEADA',
      codigo: 'FLASH_SIN_CONTRATO',
      origen: null,
      activa: false,
      enMarcha: false,
      sesion: null,
      fecha: new Date(clock()).toISOString(),
      error:
        operacion +
        ' · Falta validar el perfil de lectura flash ' +
        familia +
        ' por OBD. No se ha usado el cable ni guardado un BIN.',
    };
    historial.push(ultimo);
    if (historial.length > 32) historial.shift();
    return { ...ultimo };
  }
  let lectura = null;

  /* ---------- Carpetas ---------- */
  function escribirNuevo(dir, nombre, datos) {
    const fd = fs.openSync(path.join(dir, nombre), 'wx', 0o600);
    try {
      fs.writeFileSync(fd, datos);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    const b = Buffer.from(datos);
    if (sha256(fs.readFileSync(path.join(dir, nombre))) !== sha256(b))
      throw new MapaError('La copia guardada no coincide con la lectura.', 500);
  }
  function rutaDe(sesion) {
    if (typeof sesion !== 'string' || !NOMBRE.test(sesion))
      throw new MapaError('Sesión no válida.', 404);
    const dir = path.join(carpeta, sesion);
    const st = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!st?.isDirectory() || st.isSymbolicLink())
      throw new MapaError('Esa sesión no existe.', 404);
    return dir;
  }
  const ficheroDe = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'sesion.json'), 'utf8'));
  function guardar(bytes, { procedencia, huellas, nombre = null, coche = '' }) {
    const origen = procedencia === simulada ? 'SIMULADO' : 'APORTADO';
    const m = M.abrir(bytes);
    const d = new Date(clock());
    fs.mkdirSync(carpeta, { recursive: true });
    const base = sello(d) + ' ' + m.familia + ' ' + m.version;
    let id = base;
    for (let i = 2; ; i++) {
      try {
        fs.mkdirSync(path.join(carpeta, id));
        break;
      } catch (e) {
        if (e.code !== 'EEXIST' || i > 99) throw e;
        id = base + ' (' + i + ')';
      }
    }
    const dir = path.join(carpeta, id);
    escribirNuevo(dir, 'mapa actual.bin', m.bytes);
    escribirNuevo(
      dir,
      'sesion.json',
      JSON.stringify(
        {
          formato: 'titan-sesion-mapa/1',
          sesion: id,
          fecha: d.toISOString(),
          procedencia: origen === 'SIMULADO' ? 'simulacion' : 'archivo',
          origen,
          longitud: bytes.length,
          restaurable: false,
          regionesVerificadas: [],
          ...(origen === 'SIMULADO' && huellas ? { huellas } : {}),
          alcance: m.completo ? 'imagen-flash' : 'calibracion',
          archivo: nombre && path.basename(String(nombre)).slice(0, 120),
          coche: String(coche || '').slice(0, 60),
          ...M.resumen(m),
        },
        null,
        2,
      ) + '\n',
    );
    if (origen !== 'SIMULADO') void nube.sincronizar();
    return abrirSesion(id);
  }
  function mapaDe(sesion) {
    const dir = rutaDe(sesion),
      f = ficheroDe(dir),
      bytes = fs.readFileSync(path.join(dir, 'mapa actual.bin'));
    if (sha256(bytes) !== f.sha256)
      throw new MapaError('El mapa guardado de esta sesión está dañado.');
    const m = M.abrir(bytes);
    return m;
  }
  function propuestasDe(dir) {
    return fs
      .readdirSync(dir)
      .flatMap((n) => {
        const k = /^propuesta (\d{1,3})\.json$/.exec(n);
        if (!k) return [];
        try {
          return [
            { numero: Number(k[1]), ...JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) },
          ];
        } catch {
          return [];
        }
      })
      .sort((a, b) => a.numero - b.numero);
  }
  const carpetaVisible = (id) => 'Sesiones/' + id;
  function abrirSesion(sesion) {
    const dir = rutaDe(sesion);
    const ficha = ficheroDe(dir);
    const bytes = fs.readFileSync(path.join(dir, 'mapa actual.bin'));
    if (ficha.sesion !== sesion || sha256(bytes) !== ficha.sha256)
      throw new MapaError('BIN de sesión dañado.');
    return {
      ...ficha,
      ...M.resumen(M.abrir(bytes)),
      restaurable: false,
      regionesVerificadas: [],
      procedenciaOriginal: ficha.procedencia,
      procedencia: ficha.procedencia === 'simulacion' ? 'simulacion' : 'archivo',
      origen: ficha.procedencia === 'simulacion' ? 'SIMULADO' : 'APORTADO',
      longitud: bytes.length,
      carpeta: carpetaVisible(sesion),
      propuestas: propuestasDe(dir),
    };
  }
  function sesiones() {
    let lista;
    try {
      lista = fs.readdirSync(carpeta);
    } catch {
      return [];
    }
    return lista
      .filter((n) => NOMBRE.test(n))
      .sort()
      .reverse()
      .slice(0, 100)
      .flatMap((n) => {
        try {
          const { propuestas, ...s } = abrirSesion(n);
          return [{ ...s, propuestas: propuestas.length }];
        } catch {
          return [];
        }
      });
  }

  /* ---------- Leer del coche ---------- */
  async function tramo(sgbd, desde, largo, avance) {
    const partes = [];
    for (let hecho = 0; hecho < largo; ) {
      if (lectura?.cancelar) throw new MapaError('Lectura cancelada.', 409);
      const veces = Math.min(TANDA, Math.ceil((largo - hecho) / TROZO));
      const r = await simularTramo(sgbd, { desde: desde + hecho, trozo: TROZO, veces });
      if (r.exit !== 0)
        throw new MapaError(
          FALLOS[r.exit] ?? 'No se pudo leer la centralita (código ' + r.exit + ').',
          503,
        );
      if (r.estado === 'ERROR_ECU_PARAMETER')
        throw new MapaError(
          'La centralita rechazó los parámetros de lectura (ERROR_ECU_PARAMETER). Verifica la variante y el perfil. No se ha guardado nada.',
          503,
        );
      if (r.bytes.length !== veces * TROZO)
        throw new MapaError(
          r.error
            ? 'Se ha cortado la comunicación a mitad de lectura. Revisa el cable y vuelve a leer.'
            : 'Respuesta de memoria incompleta (' + r.estado + '). No se ha guardado nada.',
          503,
        );
      partes.push(r.bytes);
      hecho += r.bytes.length;
      avance(r.bytes.length);
    }
    return Buffer.concat(partes);
  }
  const avisoMS42 =
    'Lectura de mapa pendiente de validar el perfil de memoria MS42. No se usará el perfil MS43. No se ha guardado nada.';
  const PERFIL = { MS43: 'MS430DS0' };
  /* Primero pregunta la firma: solo sigue si la memoria que contesta es de verdad la de los mapas. */
  async function leerCoche({ familia, completo = false, coche = '' }) {
    if (!simularTramo) {
      const estado = bloqueoFlash({ familia, completo });
      throw Object.assign(new MapaError(estado.error, 409), { codigo: estado.codigo });
    }
    if (familia === 'MS42') throw new MapaError(avisoMS42, 409);
    if (!Object.hasOwn(PERFIL, familia)) throw new MapaError('Elige MS42 o MS43.');
    if (lectura?.activa) throw new MapaError('Ya hay una lectura en marcha.', 409);
    const c = M.CAL[familia],
      total = completo ? c.completo : c.largo;
    lectura = {
      activa: true,
      familia,
      completo,
      hechos: 0,
      total,
      inicio: clock(),
      error: null,
      sesion: null,
    };
    try {
      const cabecera = await tramo(PERFIL[familia], c.inicio, TROZO, () => {});
      const f = cabecera.subarray(0x42, 0x4c).toString('latin1');
      if (!/^4300\d\d\.DAT$/.test(f))
        throw new MapaError(
          'La centralita contesta, pero lo que devuelve no son sus mapas. Verifica la variante. No se ha guardado nada.',
        );
      const avance = (n) => (lectura.hechos += n);
      const bytes = await tramo(PERFIL[familia], completo ? 0 : c.inicio, total, avance);
      const m = M.abrir(bytes);
      // Si solo falla la de monitorización, la lectura es buena: se guarda como copia.
      const suma = M.verificar(m);
      if (!suma.correcta && suma.monitorizacion !== false)
        throw new MapaError(
          'La suma del mapa leído no cuadra: la lectura llegó con errores. Vuelve a leer.',
        );
      const s = guardar(bytes, { procedencia: simulada, coche });
      lectura.sesion = s.sesion;
      return s;
    } catch (e) {
      lectura.error = e instanceof MapaError ? e.message : 'No se completó la lectura.';
      throw e;
    } finally {
      lectura.activa = false;
    }
  }
  function progreso() {
    if (!lectura) return { activa: false, ...historial.at(-1) };
    const { inicio, cancelar, ...l } = lectura;
    const seg = (clock() - inicio) / 1000;
    return {
      ...l,
      porcentaje: Math.floor((100 * l.hechos) / l.total),
      quedan: l.activa && l.hechos ? Math.round((seg / l.hechos) * (l.total - l.hechos)) : null,
    };
  }
  function cancelar() {
    if (lectura?.activa) lectura.cancelar = true;
    return progreso();
  }

  /* ---------- Ver y proponer ---------- */
  async function contexto(sesion) {
    const m = mapaDe(sesion);
    return { m, def: await ms4x.obtener('mapas', m.familia, m.version) };
  }
  const opcionesDe = (m) => ms4x.obtener('opciones', m.familia, m.version);
  async function tablas({ sesion, buscar, todas }) {
    const { m, def } = await contexto(sesion);
    return { ...M.listar(m, def, { buscar, todas }), grupos: M.GRUPOS };
  }
  async function tabla({ sesion, tabla: nombre, propuesta }) {
    const { m, def } = await contexto(sesion);
    if (propuesta === undefined || propuesta === null) return M.mostrar(m, def, String(nombre));
    const b = bytesPropuesta(sesion, propuesta);
    return M.comparar(m, def, b, String(nombre));
  }
  const quiereVanos = (p) => Array.isArray(p?.rendimiento) && p.rendimiento.includes('vanos');
  const quierePrograma = (p) =>
    p?.salida || p?.cuadroM || p?.opciones?.length || p?.petardeo?.boton === 'volante';
  async function calcular(sesion, pedido, piezas) {
    const { m, def } = await contexto(sesion);
    leerPiezas(piezas);
    let ops = quierePrograma(pedido) && m.completo ? await opcionesDe(m) : null;
    // En una MS42 entera hay que saber si el programa ya venía cambiado, aunque no se pida nada de él.
    if (!ops && m.familia === 'MS42' && m.completo) ops = await opcionesDe(m).catch(() => null);
    if (quierePrograma(pedido) && !m.completo)
      throw new MapaError(
        'Eso cambia el programa y necesita la lectura entera de la centralita (512 KB). Esta sesión tiene solo los mapas.',
      );
    const r = M.construir(
      m,
      def,
      ops,
      pedido,
      quiereVanos(pedido) ? { vanos: await ms4x.vanos() } : {},
    );
    r.avisos.push(...avisosPiezas(m, M.crearTrabajo(m, def).original, piezas, pedido));
    return { m, def, ops, r };
  }
  const publica = (r) => ({
    iguales: r.iguales,
    partes: r.partes,
    tablas: r.tablas,
    avisos: r.avisos,
    sumas: r.sumas,
    tocaPrograma: r.tocaPrograma,
    bytesDistintos: r.bytesDistintos,
  });
  /* Sin guardar nada: para ver en gráfica qué cambiaría. */
  async function probar({ sesion, pedido, piezas, tabla: nombre }) {
    const { m, def, r } = await calcular(sesion, pedido, piezas);
    const elegida = nombre || r.tablas[0]?.tabla;
    let vista = null;
    // Una tabla que MS4X ha retirado no tumba el cálculo entero: solo se queda sin gráfica.
    if (elegida)
      try {
        vista = M.comparar(m, def, r.bytes, elegida);
      } catch (e) {
        if (e?.status !== 404) throw e;
      }
    return { ...publica(r), vista };
  }
  async function proponer({ sesion, pedido, piezas, notas = '' }) {
    const { ops, def, r } = await calcular(sesion, pedido, piezas);
    if (r.iguales) throw new MapaError(r.partes[0]?.texto ?? 'No hay ningún cambio que guardar.');
    if (!M.sePuedeGuardar(r.sumas)) throw new MapaError('No se ha guardado. ' + r.sumas.texto);
    const dir = rutaDe(sesion);
    const siguiente = (propuestasDe(dir).at(-1)?.numero ?? 0) + 1;
    const archivo = 'propuesta ' + siguiente + '.bin';
    escribirNuevo(dir, archivo, r.bytes);
    escribirNuevo(
      dir,
      'propuesta ' + siguiente + '.json',
      JSON.stringify(
        {
          formato: 'titan-propuesta/1',
          fecha: new Date(clock()).toISOString(),
          archivo,
          sha256: sha256(r.bytes),
          titulo: r.partes.map((p) => p.titulo).join(' + '),
          pedido,
          ...(piezas ? { piezas } : {}),
          notas: String(notas || '').slice(0, 2000),
          definiciones: def.archivo,
          ...(ops ? { opcionesMs4x: ops.archivo } : {}),
          ...publica(r),
        },
        null,
        2,
      ) + '\n',
    );
    void nube.sincronizar();
    return { sesion, carpeta: carpetaVisible(sesion), ...propuestasDe(dir).at(-1) };
  }
  function bytesPropuesta(sesion, numero) {
    const dir = rutaDe(sesion);
    const p = propuestasDe(dir).find((x) => x.numero === Number(numero));
    if (!p) throw new MapaError('Esa propuesta no existe.', 404);
    const b = fs.readFileSync(path.join(dir, 'propuesta ' + p.numero + '.bin'));
    if (sha256(b) !== p.sha256) throw new MapaError('El archivo de la propuesta está dañado.');
    return b;
  }
  const archivo = ({ sesion, propuesta }) =>
    propuesta ? bytesPropuesta(sesion, propuesta) : mapaDe(sesion).bytes;
  /* El mapa abierto (bytes + familia + versión) con su definición XDF, igual que lo obtienen
     get_map y preview_map_changes. Lo usa el banco virtual: nunca sube un BIN, trabaja sobre una
     sesión ya abierta en el PC. Con «propuesta» devuelve esa propuesta en vez del original. */
  async function obtenerMapa({ sesion, propuesta = null }) {
    const base = mapaDe(sesion);
    const def = await ms4x.obtener('mapas', base.familia, base.version);
    return { m: propuesta ? M.abrir(bytesPropuesta(sesion, propuesta)) : base, def };
  }
  /* Qué mejoras de MS4X le sirven a este mapa. No cambia nada: cada una dice qué hay que pedir. */
  async function mejoras({ sesion, piezas }) {
    leerPiezas(piezas);
    const { m, def } = await contexto(sesion);
    // «incompleto»: algo no se pudo traer de MS4X y conviene volver a preguntar.
    let incompleto = false;
    const ops = await opcionesDe(m).catch(() => {
      incompleto = true;
      return null;
    });
    const pedido = { rendimiento: ['vanos'] };
    let vanos = null;
    // A los demás motores no les vale: no hace falta traerlo.
    if (motorDe(M.crearTrabajo(m, def).original)?.codigo === 'M54B30')
      try {
        vanos = !M.construir(m, def, null, pedido, { vanos: await ms4x.vanos() }).iguales;
      } catch (e) {
        vanos = e instanceof MapaError ? e.message : null;
        incompleto ||= e?.status === 503;
      }
    return {
      sesion,
      incompleto,
      ...proponerMejoras({
        m,
        crearTrabajo: () => M.crearTrabajo(m, def),
        opciones: ops ? M.opciones(m, ops) : [],
        vanos,
        piezas,
      }),
    };
  }
  async function menu({ sesion }) {
    const m = mapaDe(sesion);
    const ops = await opcionesDe(m).catch(() => null);
    // Solo para leer el corte de vueltas; sin definiciones el resto del menú vale igual.
    const def = await ms4x.obtener('mapas', m.familia, m.version).catch(() => null);
    const lista = ops ? M.opciones(m, ops) : [];
    const de = (id) => lista.find((o) => o.id === id);
    const estadoDe = (id) => {
      const o = de(id);
      return o
        ? { disponible: o.disponible, motivo: o.motivo ?? null }
        : { disponible: false, motivo: 'MS4X no la tiene para esta versión.' };
    };
    return {
      familia: m.familia,
      version: m.version,
      completo: m.completo,
      rendimiento: Object.entries(M.OBJETIVOS)
        .filter(([id]) => id !== 'vanos' || m.familia === 'MS43')
        .map(([id, o]) => ({ id, titulo: o.titulo, resumen: o.resumen })),
      petardeo: {
        niveles: M.NIVELES,
        botones: Object.entries(M.BOTONES).map(([id, titulo]) => ({
          id,
          titulo,
          ...(id === 'volante' ? estadoDe('volante') : { disponible: true, motivo: null }),
        })),
      },
      salida: estadoDe('salida'),
      cuadroM: M.cuadroM(m, def, ops),
      opciones: lista.filter((o) => !['volante', 'salida'].includes(o.id)),
      ms4x: ms4x.estado(),
    };
  }
  /* Las versiones de MS4X que interesan son las de las sesiones guardadas. */
  function familias() {
    const vistas = new Map();
    for (const s of sesiones())
      vistas.set(s.familia + s.version, { familia: s.familia, version: s.version });
    if (!vistas.size)
      return [
        { familia: 'MS43', version: '430069' },
        { familia: 'MS42', version: '0110C6' },
      ];
    return [...vistas.values()];
  }
  const novedades = () => ms4x.novedades(familias());
  const repositorio = ({ renovar = false } = {}) => ms4x.repositorio(renovar === true);
  async function actualizar() {
    const r = await ms4x.actualizar(familias());
    if (familias().some((f) => f.familia === 'MS43')) await ms4x.vanos(true).catch(() => null);
    return r;
  }

  return {
    guardar,
    sesiones,
    abrirSesion,
    ensayo: ensayarFlash,
    bloqueoFlash,
    historialFlash: () => historial.map((x) => ({ ...x })),
    leerCoche,
    progreso,
    cancelar,
    tablas,
    tabla,
    menu,
    mejoras,
    probar,
    proponer,
    archivo,
    obtenerMapa,
    novedades,
    actualizar,
    repositorio,
    nube,
  };
}

module.exports = { crearMapas, MapaError };
