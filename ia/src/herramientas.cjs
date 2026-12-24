'use strict';
// Registro único de herramientas: lo usan la API REST y el servidor MCP.
const fs = require('node:fs');
const path = require('node:path');
const { fallar, noDisponible, rutas, asegurar, sha256, raizApp } = require('./base.cjs');
const analisis = require('./analisis.cjs');
const diagnostico = require('./diagnostico.cjs');
const config = require('../../escritorio/config.cjs');

const txt = (description, extra = {}) => ({ type: 'string', description, ...extra });
const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const obj = (properties = {}, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const MODULO = txt('Identificador de módulo (ver list_modules)');
const MODO = txt('simulacion (por defecto) o real', { enum: ['simulacion', 'real'] });
const DESTINO = txt('coche (por defecto) o banco', { enum: ['coche', 'banco'] });
const ARCHIVO = txt('Identificador SHA-256 de un archivo de la biblioteca (ver import_file)');
const lectura = { modulo: MODULO, modo: MODO, destino: DESTINO };
const SALIDA = {
  type: 'object',
  description: 'Objeto JSON. Los datos indican «origen»: REAL, SIMULADO, GRABACION o ARCHIVO (archivo importado o generado, no leído del coche).',
};

function buscarDocs(consulta, max = 8) {
  const terminos = String(consulta).toLowerCase().split(/\s+/).filter((t) => t.length > 2);
  if (!terminos.length) fallar('Escribe al menos una palabra de 3 letras.');
  const out = [];
  const recorrer = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(f);
      else if (/\.(md|json)$/.test(e.name)) {
        const texto = fs.readFileSync(f, 'utf8');
        for (const parrafo of texto.split(/\r?\n\s*\r?\n/)) {
          const p = parrafo.toLowerCase();
          const puntos = terminos.filter((t) => p.includes(t)).length;
          if (puntos)
            out.push({ puntos, documento: path.relative(raizApp, f), texto: parrafo.slice(0, 600) });
        }
      }
    }
  };
  const docs = path.join(raizApp, 'docs');
  if (fs.existsSync(docs)) recorrer(docs);
  return out.sort((a, b) => b.puntos - a.puntos).slice(0, max);
}

function crearHerramientas({ motor, sesiones, biblioteca, operaciones, seguridad, env = process.env, estadoServicio }) {
  const lista = [];
  const herramienta = (grupo, nombre, description, inputSchema, run, extra = {}) =>
    lista.push({ grupo, name: nombre, description, inputSchema, outputSchema: SALIDA, run, ...extra });
  // Todo lo que sale de un archivo se marca: nunca debe confundirse con una lectura del coche.
  const deArchivo = (grupo, nombre, description, inputSchema, run) =>
    herramienta(grupo, nombre, description, inputSchema, async (a, c) => ({ ...(await run(a, c)), origen: 'ARCHIVO' }));
  const origenCopia = (ruta) => (ruta.includes('/Simulación/') ? 'SIMULADO' : 'ARCHIVO');
  const pendiente = (grupo, nombre, motivo) =>
    herramienta(grupo, nombre, 'NO DISPONIBLE: ' + motivo, obj(), () => noDisponible(motivo), {
      disponible: false,
      motivo,
    });
  const leer = (id) => biblioteca.leer(id).bytes;
  const accion = (a, cliente, id) => motor.accion({ ...a, accion: id, cliente });
  const preparar = (cliente) => {
    if (cliente.preparar !== true)
      fallar('Este cliente no tiene permiso para preparar operaciones.', 'permiso', 403);
  };

  // ---------- Sistema ----------
  herramienta('sistema', 'get_titan_status', 'Estado del servicio, modo, puerto, grabaciones y autorizaciones pendientes.', obj(), () => ({
    version: '8.1.0',
    ...estadoServicio(),
    puerto: config.obd.puerto,
    interfaz: config.obd.interfaz,
    operacionesActivas: operaciones.listar().filter((o) => o.estado === 'en_curso'),
    autorizacionesPendientes: seguridad.listarSolicitudes().filter((s) => s.estado === 'pendiente').length,
  }));
  herramienta('sistema', 'get_capabilities', 'Herramientas disponibles y no disponibles, con el motivo.', obj(), () => ({
    disponibles: lista.filter((h) => h.disponible !== false).map((h) => h.name),
    noDisponibles: lista.filter((h) => h.disponible === false).map((h) => ({ nombre: h.name, motivo: h.motivo })),
  }));
  herramienta('sistema', 'run_self_diagnostics', 'Autodiagnóstico completo con causas y soluciones en español.', obj(), () =>
    diagnostico.ejecutar({ env, motor, servicio: estadoServicio() }),
  );
  herramienta('sistema', 'get_dependencies', 'Programas BMW, PRG/GRP y SP-Daten presentes, con huellas.', obj(), () => diagnostico.dependencias());
  herramienta('sistema', 'get_connection_status', 'Etapas reales de la conexión: controlador, cable, puerto, EDIABAS, vehículo, centralita.', obj(), async () => {
    const d = await diagnostico.ejecutar({ env, motor });
    return { puerto: d.puerto, etapas: d.etapas, nota: d.notaEtapas, ftdi: d.ftdi };
  });
  herramienta('sistema', 'list_modules', 'Módulos E46 del catálogo.', obj(), () => ({ modulos: motor.listarModulos() }));
  herramienta('sistema', 'get_module_capabilities', 'Trabajos EDIABAS verificados y pendientes de un módulo.', obj({ modulo: MODULO }, ['modulo']), (a) =>
    motor.capacidadesModulo(a.modulo),
  );
  herramienta('sistema', 'list_sessions', 'Sesiones grabadas.', obj(), () => ({ sesiones: sesiones.listar() }));
  herramienta('sistema', 'get_operation_status', 'Estado de una tarea larga o de una solicitud de autorización.', obj({ id: txt('Identificador') }, ['id']), (a) => {
    const r = operaciones.estado(a.id) ?? seguridad.solicitud(a.id);
    if (!r) fallar('Identificador desconocido.', 'no_encontrado', 404);
    return r;
  });
  herramienta('sistema', 'cancel_operation', 'Cancela una tarea larga en curso.', obj({ id: txt('Identificador') }, ['id']), (a) => operaciones.cancelar(a.id));

  // ---------- Diagnóstico ----------
  herramienta('diagnostico', 'identify_vehicle', 'Identifica el vehículo a través de la DME (módulo motor). No devuelve el bastidor.', obj({ modo: MODO, destino: DESTINO }), (a, c) =>
    accion({ ...a, modulo: 'motor' }, c, 'identificar'),
  );
  herramienta('diagnostico', 'scan_modules', 'Recorre todos los módulos: identificación y averías de los que tienen lectura disponible. Úsala para leer todas las averías de una vez. Los demás se informan como pendientes.', obj({ modo: MODO, destino: DESTINO }), async (a, c) => {
    const op = operaciones.crear('escaneo', a);
    const resultados = [];
    for (const m of motor.listarModulos()) {
      if (op.cancelada()) break;
      try {
        const trabajo = a.modo === 'real' && m.id === 'luces' ? 'leer-averias' : 'identificar';
        const { respuestaOriginalEdiabas, ...r } = await accion({ ...a, modulo: m.id }, c, trabajo);
        resultados.push({ modulo: m.id, estado: 'leído', ...r });
      } catch (e) {
        resultados.push({ modulo: m.id, estado: 'no leído', motivo: e.message });
      }
      op.progreso({ hechos: resultados.length });
    }
    const origen = a.modo === 'real' ? 'REAL' : 'SIMULADO';
    op.terminar({ leidos: resultados.filter((r) => r.estado === 'leído').length });
    return { origen, operacion: op.id, modulos: resultados };
  });
  herramienta('diagnostico', 'identify_module', 'Identifica un módulo y guarda su copia automática.', obj(lectura, ['modulo']), (a, c) => accion(a, c, 'identificar'));
  herramienta('diagnostico', 'read_faults', 'Lee las averías de un módulo, con texto original y traducción orientativa.', obj(lectura, ['modulo']), (a, c) => accion(a, c, 'leer-averias'));
  herramienta('diagnostico', 'read_live_data', 'Lee una muestra de parámetros en directo.', obj(lectura, ['modulo']), (a, c) => accion(a, c, 'datos-vivo'));
  herramienta('diagnostico', 'list_available_jobs', 'Trabajos EDIABAS que TITÁN puede ejecutar (solo los contrastados con su ficha).', obj({ modulo: MODULO }, ['modulo']), (a) => ({
    modulo: a.modulo,
    trabajos: motor.capacidadesModulo(a.modulo).trabajosVerificados,
  }));
  herramienta('diagnostico', 'start_recording', 'Empieza a grabar identificación, averías y datos en directo, en segundo plano. Sin «modulo» graba el motor. Acaba sola al llegar a la duración máxima (600 s por defecto) o con stop_recording.', obj({ ...lectura, intervaloSegundos: num('0,2 a 60'), duracionMaximaSegundos: num('hasta 14400'), notas: txt('Condiciones de la prueba') }), (a, c) =>
    sesiones.iniciar({ ...a, cliente: c }),
  );
  herramienta('diagnostico', 'stop_recording', 'Detiene la grabación en curso.', obj({ sesion: txt('Identificador de sesión') }), (a) => sesiones.detener(a.sesion));
  herramienta('diagnostico', 'get_recording', 'Devuelve una sesión grabada por tramos.', obj({ sesion: txt('Identificador'), desde: num('Primera muestra', { minimum: 0 }), cuantas: num('Máximo 500', { minimum: 1, maximum: 500 }), originales: { type: 'boolean', description: 'Incluir respuestas originales de EDIABAS' } }, ['sesion']), (a) =>
    sesiones.obtener(a.sesion, a),
  );
  herramienta('diagnostico', 'analyze_session', 'Estadísticas por canal y averías de una sesión.', obj({ sesion: txt('Identificador') }, ['sesion']), (a) => sesiones.analizar(a.sesion));
  herramienta('diagnostico', 'export_recording', 'Exporta una sesión a CSV o JSON.', obj({ sesion: txt('Identificador'), formato: txt('csv o json', { enum: ['csv', 'json'] }) }, ['sesion']), (a) =>
    sesiones.exportar(a.sesion, a.formato),
  );
  herramienta('diagnostico', 'compare_diagnostics', 'Compara dos sesiones (antes y después).', obj({ sesionA: txt('Antes'), sesionB: txt('Después') }, ['sesionA', 'sesionB']), (a) =>
    sesiones.comparar(a.sesionA, a.sesionB),
  );
  herramienta('diagnostico', 'generate_diagnostic_report', 'Genera un informe en Markdown de una sesión grabada.', obj({ sesion: txt('Identificador'), observaciones: txt('Análisis del técnico o de la IA, marcado como tal') }, ['sesion']), (a) => {
    const s = sesiones.analizar(a.sesion);
    const md = [
      '# Informe de diagnóstico TITÁN',
      '',
      '- Origen de los datos: **' + s.origen + '**',
      '- Módulo: ' + s.modulo + ' (' + (s.variante ?? 'variante sin confirmar') + ')',
      '- Inicio: ' + s.inicio + ' · Fin: ' + (s.fin ?? 'en curso'),
      '- Muestras: ' + s.muestras,
      '',
      '## Averías',
      ...(s.averias.length ? s.averias.map((f) => '- ' + f.codigo + ': ' + f.texto + ' — ' + f.orientativa) : ['Ninguna en la lectura inicial.']),
      '',
      '## Parámetros',
      '| Canal | Unidad | Mín. | Media | Máx. |',
      '|---|---|---|---|---|',
      ...Object.values(s.canales).map((c) => '| ' + [c.etiqueta, c.unidad, c.min, c.media, c.max].join(' | ') + ' |'),
      ...(a.observaciones ? ['', '## Observaciones (interpretación, no dato medido)', '', String(a.observaciones).slice(0, 8000)] : []),
      '',
    ].join('\n');
    const destino = path.join(asegurar(path.join(rutas(env).datos, 'informes', 'ia')), a.sesion + '.md');
    fs.writeFileSync(destino, md);
    return { origen: s.origen, archivo: destino, sha256: sha256(md), informe: md };
  });
  herramienta('diagnostico', 'prepare_clear_faults', 'Guarda las averías y PIDE autorización al propietario para borrarlas. No borra nada por sí misma.', obj(lectura, ['modulo']), async (a, c) => {
    preparar(c);
    const p = await motor.prepararBorrado({ ...a, cliente: c });
    const s = seguridad.solicitar({
      cliente: c.nombre,
      operacion: 'borrar-averias',
      modulo: a.modulo,
      modo: a.modo ?? 'simulacion',
      destino: a.destino ?? 'coche',
      resumen: 'Borrar ' + p.averias.length + ' avería(s) del módulo ' + a.modulo,
      contenido: { identificacion: p.identificacion, averias: p.averias, copia: p.copia },
      ejecutar: p.ejecutar,
    });
    return { origen: s.origen, autorizacion: s, averias: p.averias, copia: p.copia, siguientePaso: 'El propietario debe aprobarla con su PIN en el Centro de control IA (enlace del panel de TITÁN o acceso directo) antes de «caduca». La IA no puede. Consulta el estado con get_operation_status.' };
  });
  pendiente('diagnostico', 'prepare_actuator_test', 'No hay trabajos de actuador contrastados con la ficha de un PRG en el catálogo.');

  // ---------- Copias ----------
  herramienta('copias', 'backup_module', 'Lee identificación y averías y guarda una copia de diagnóstico (no es copia de codificación ni de firmware). Para conservar la codificación: exporta la traza FSW_PSW con NCS Expert e impórtala con import_file.', obj(lectura, ['modulo']), async (a, c) => {
    const r = await accion(a, c, 'identificar');
    return { origen: r.origen, tipoDeCopia: 'diagnóstico e identificación', copia: r.copia, incluyeCodificacion: false, incluyeFirmware: false };
  });
  deArchivo('copias', 'read_coding', 'Lee una traza de codificación FSW_PSW ya exportada por NCS Expert e importada en la biblioteca.', obj({ archivo: ARCHIVO, modulo: MODULO }, ['archivo', 'modulo']), (a) => ({
    ...analisis.leerTraza(leer(a.archivo), a.modulo),
    notaCompleta: '«completa: false» indica que no está acreditado que la traza contenga todas las opciones del módulo: no la trates como copia íntegra.',
  }));
  pendiente('copias', 'read_firmware', 'TITÁN no lee memoria de centralitas: no hay un procedimiento verificado.');
  pendiente('copias', 'read_eeprom', 'TITÁN no lee EEPROM: no hay un procedimiento verificado.');
  herramienta('copias', 'list_backups', 'Copias guardadas por TITÁN y archivos de la biblioteca.', obj(), () => ({ copias: biblioteca.copias(), biblioteca: biblioteca.listar() }));
  herramienta('copias', 'verify_backup', 'Comprueba la huella de una copia o de un archivo de la biblioteca.', obj({ copia: txt('Ruta relativa de list_backups, o identificador de la biblioteca') }, ['copia']), (a) => {
    if (/^[0-9a-f]{64}$/.test(a.copia)) {
      // leer() falla si los bytes ya no coinciden con su huella.
      const { ficha } = biblioteca.leer(a.copia);
      return { origen: 'ARCHIVO', archivo: ficha.nombre, sha256: ficha.id, integra: true };
    }
    return { origen: origenCopia(a.copia), ...biblioteca.verificarCopia(a.copia) };
  });
  herramienta('copias', 'compare_backups', 'Compara dos copias (JSON campo a campo; binarios por regiones).', obj({ a: txt('Copia A'), b: txt('Copia B') }, ['a', 'b']), async (x) => {
    const a = biblioteca.leerCopia(x.a),
      b = biblioteca.leerCopia(x.b);
    if (!x.a.endsWith('.json') || !x.b.endsWith('.json')) {
      const { a: _a, b: _b, ...r } = await analisis.compararBin(a, b);
      return r;
    }
    const cambios = [];
    const ver = (p, q, ruta) => {
      if (cambios.length >= 200 || JSON.stringify(p) === JSON.stringify(q)) return;
      if (p && q && typeof p === 'object' && typeof q === 'object')
        for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) ver(p[k], q[k], ruta ? ruta + '.' + k : k);
      else cambios.push({ campo: ruta, antes: p ?? null, despues: q ?? null });
    };
    ver(JSON.parse(a).datos, JSON.parse(b).datos, '');
    return { iguales: !cambios.length, cambios };
  });
  herramienta('copias', 'prepare_restore', 'Prepara una restauración sin escribirla. Codificación: indica original, actual y modulo (trazas de la biblioteca) y genera el FSW_PSW.MAN que devuelve los valores originales. Copia de TITÁN: indica copia (ruta de list_backups).', obj({ copia: txt('Ruta relativa de la copia'), original: ARCHIVO, actual: ARCHIVO, modulo: MODULO }), (a, c) => {
    preparar(c);
    if (a.original || a.actual) {
      if (!a.original || !a.actual || !a.modulo || a.copia)
        fallar('Para restaurar codificación indica original, actual y modulo, sin copia.');
      const r = analisis.prepararRestauracion(leer(a.original), leer(a.actual), a.modulo);
      if (!r.man) return { origen: 'ARCHIVO', ejecutablePorTitan: false, ...r };
      const { man, ...resto } = r;
      const f = biblioteca.guardar(Buffer.from(man, 'latin1'), 'FSW_PSW.MAN', { procedencia: 'generado', basadoEn: a.original, modulo: a.modulo });
      return {
        origen: 'ARCHIVO',
        ejecutablePorTitan: false,
        ...resto,
        archivo: f,
        ruta: biblioteca.leer(f.id).ruta,
        instrucciones: 'Copia este FSW_PSW.MAN en la carpeta WORK de NCS Expert, revísalo y codifica desde NCS Expert.',
      };
    }
    if (!a.copia) fallar('Indica copia, o bien original, actual y modulo.');
    if (/^[0-9a-f]{64}$/.test(a.copia))
      fallar('Eso es un archivo de la biblioteca, no una copia. Usa original, actual y modulo.');
    const v = biblioteca.verificarCopia(a.copia);
    return {
      origen: origenCopia(a.copia),
      verificacion: v,
      ejecutablePorTitan: false,
      instrucciones: a.copia.endsWith('.trc')
        ? 'Copia esta traza como FSW_PSW.MAN en la carpeta WORK de NCS Expert, revísala y codifica desde NCS Expert.'
        : 'Esta copia es de diagnóstico: documenta el estado, pero no permite restaurar un módulo.',
    };
  });

  // ---------- Biblioteca ----------
  deArchivo('archivos', 'import_file', 'Importa un BIN, TRC u otro archivo de trabajo desde una carpeta permitida. El original queda protegido.', obj({ ruta: txt('Ruta o nombre dentro de biblioteca/entrada') }, ['ruta']), (a) => biblioteca.importar(a.ruta));

  // ---------- Codificación ----------
  deArchivo('codificacion', 'get_coding_parameters', 'Opciones presentes en una traza, con traducción orientativa.', obj({ archivo: ARCHIVO, modulo: MODULO }, ['archivo', 'modulo']), (a) => ({
    opciones: analisis.leerTraza(leer(a.archivo), a.modulo).opciones,
    nota: 'Solo las opciones presentes en la traza. Las alternativas posibles requieren los SP-Daten.',
  }));
  pendiente('codificacion', 'decode_coding', 'Decodificar bytes de codificación requiere los SP-Daten E46, que no están instalados.');
  deArchivo('codificacion', 'compare_coding', 'Compara dos trazas FSW_PSW del mismo módulo.', obj({ a: ARCHIVO, b: ARCHIVO, modulo: MODULO }, ['a', 'b', 'modulo']), (x) =>
    analisis.compararCodificacion(leer(x.a), leer(x.b), x.modulo),
  );
  pendiente('codificacion', 'get_factory_coding_reference', 'No hay referencia de fábrica sin SP-Daten y la orden de vehículo. Importa una traza original para comparar.');
  herramienta('codificacion', 'interpret_hex_values', 'Convierte hexadecimal a números, binario y ASCII de forma determinista.', obj({ hex: txt('Bytes en hexadecimal') }, ['hex']), (a) => analisis.interpretarHex(a.hex));
  const cambios = { type: 'array', description: 'Cambios', items: obj({ nombre: txt('Función'), valor: txt('Nuevo valor') }, ['nombre', 'valor']) };
  deArchivo('codificacion', 'prepare_coding', 'Prepara cambios sobre una traza original y los muestra. No escribe en el vehículo.', obj({ archivo: ARCHIVO, modulo: MODULO, cambios }, ['archivo', 'modulo', 'cambios']), (a, c) => {
    preparar(c);
    const { man, ...r } = analisis.prepararMan(leer(a.archivo), a.modulo, a.cambios);
    return { ...r, escrituraPorTitan: false };
  });
  deArchivo('codificacion', 'generate_man_file', 'Genera un FSW_PSW.MAN para revisarlo en NCS Expert.', obj({ archivo: ARCHIVO, modulo: MODULO, cambios }, ['archivo', 'modulo', 'cambios']), (a, c) => {
    preparar(c);
    const r = analisis.prepararMan(leer(a.archivo), a.modulo, a.cambios);
    const f = biblioteca.guardar(Buffer.from(r.man, 'latin1'), 'FSW_PSW.MAN', { procedencia: 'generado', basadoEn: a.archivo, modulo: a.modulo });
    return { ...r, archivo: f, ruta: biblioteca.leer(f.id).ruta };
  });
  deArchivo('codificacion', 'validate_coding', 'Comprueba que los cambios existen en la traza original. No valida contra SP-Daten.', obj({ archivo: ARCHIVO, modulo: MODULO, cambios }, ['archivo', 'modulo', 'cambios']), (a) => ({
    veredicto: 'SIN VALIDAR: las funciones existen en la traza, pero los valores no están contrastados con los SP-Daten.',
    ...analisis.prepararMan(leer(a.archivo), a.modulo, a.cambios).validacion,
  }));
  herramienta('codificacion', 'simulate_coding', 'Muestra todas las opciones de la traza antes y después de los cambios, sin tocar el vehículo.', obj({ archivo: ARCHIVO, modulo: MODULO, cambios }, ['archivo', 'modulo', 'cambios']), (a) => ({
    origen: 'SIMULADO',
    ...analisis.simularCodificacion(leer(a.archivo), a.modulo, a.cambios),
  }));
  const curva = { type: 'array', description: 'Puntos con temperatura creciente. La aguja puede repetir valor (tramo plano), pero no bajar', items: obj({ celsius: num('°C'), aguja: num('0-100 % del recorrido') }, ['celsius', 'aguja']) };
  herramienta('codificacion', 'simulate_temperature_curve', 'Prepara y simula una curva de la aguja de temperatura frente a la original. No se guarda ni se aplica al cuadro. Solo da hexadecimal si aportas equivalencias contrastadas con los SP-Daten; TITÁN no las tiene.', obj({ original: curva, propuesta: curva, equivalencias: { type: 'array', items: obj({ celsius: num('°C'), hex: txt('Valor verificado') }, ['celsius', 'hex']) } }, ['original', 'propuesta']), (a) =>
    analisis.simularCurva(a),
  );

  // ---------- Firmware ----------
  const checksum = (id) => {
    const { avisoContenido } = analisis.avisoVacio(leer(id));
    return { ...analisis.verificarChecksum(leer(id)), ...(avisoContenido ? { avisoContenido } : {}) };
  };
  const uno = obj({ archivo: ARCHIVO }, ['archivo']);
  const dos = obj({ a: ARCHIVO, b: ARCHIVO }, ['a', 'b']);
  deArchivo('firmware', 'analyze_bin', 'Tamaño, huella e identificación de un BIN.', uno, (a) => analisis.analizarBin(leer(a.archivo)));
  deArchivo('firmware', 'compare_bin', 'Compara dos BIN por regiones.', dos, (a) => analisis.compararBin(leer(a.a), leer(a.b)));
  deArchivo('firmware', 'identify_firmware', 'Familia y versión base MS42/MS43.', uno, async (a) => ({
    ...(await analisis.identificarFirmware(leer(a.archivo))),
    ...analisis.avisoVacio(leer(a.archivo)),
  }));
  pendiente('firmware', 'list_known_maps', 'TITÁN no incluye definiciones XDF. Ábrelas en la sección de mapas de la aplicación.');
  deArchivo('firmware', 'calculate_checksum', 'Calcula los checksums verificados (solo DME MS430069 completa). No incluye el de arranque.', uno, (a) => checksum(a.archivo));
  deArchivo('firmware', 'verify_checksum', 'Comprueba los checksums verificados (solo DME MS430069 completa).', uno, (a) => checksum(a.archivo));
  deArchivo('firmware', 'correct_checksum', 'Crea una copia con esos cuatro checksums corregidos. El original no cambia. No la hace apta para programar.', uno, (a, c) => {
    preparar(c);
    const r = analisis.corregirChecksum(leer(a.archivo));
    const f = biblioteca.guardar(r.bytes, 'checksum-corregido.bin', { procedencia: 'generado', basadoEn: a.archivo });
    return { archivo: f, antes: r.antes, despues: r.despues, cambios: r.cambios, aviso: r.despues.alcance };
  });
  deArchivo('firmware', 'validate_calibration', 'Comprueba estructura e integridad. No valida rangos de mapas ni seguridad de la calibración.', uno, (a) => ({
    integridad: checksum(a.archivo),
    rangosDeMapas: 'no comprobados',
    aptoParaProgramar: false,
  }));
  pendiente('firmware', 'prepare_flash', 'TITÁN no programa centralitas: no hay un procedimiento verificado.');
  pendiente('firmware', 'simulate_flash', 'No hay simulador de programación fiable.');

  // ---------- Simulación ----------
  herramienta('simulacion', 'load_recorded_session', 'Carga una sesión para reproducirla.', obj({ sesion: txt('Identificador') }, ['sesion']), (a) => sesiones.cargar(a.sesion));
  herramienta('simulacion', 'replay_session', 'Devuelve las siguientes muestras de una sesión cargada.', obj({ sesion: txt('Identificador'), cuantas: num('1 a 200', { minimum: 1, maximum: 200 }) }, ['sesion']), (a) =>
    sesiones.reproducir(a.sesion, a.cuantas),
  );
  pendiente('simulacion', 'create_simulated_module', 'Los módulos simulados son los del catálogo con «accionesSimuladas» en list_modules; no se crean otros todavía.');
  herramienta('simulacion', 'simulate_diagnostic_job', 'Ejecuta un trabajo contra los módulos simulados de TITÁN.', obj({ modulo: MODULO, trabajo: txt('Trabajo', { enum: ['identificar', 'leer-averias', 'datos-vivo'] }), destino: DESTINO }, ['modulo', 'trabajo']), (a, c) =>
    motor.accion({ modulo: a.modulo, destino: a.destino, modo: 'simulacion', accion: a.trabajo, cliente: c }),
  );
  herramienta('simulacion', 'compare_simulation_results', 'Compara dos sesiones simuladas.', obj({ sesionA: txt('A'), sesionB: txt('B') }, ['sesionA', 'sesionB']), (a) => {
    const r = sesiones.comparar(a.sesionA, a.sesionB);
    if (r.a.origen !== 'SIMULADO' || r.b.origen !== 'SIMULADO') fallar('Ambas sesiones deben ser simuladas.');
    return r;
  });

  // ---------- Documentación ----------
  herramienta('documentacion', 'search_technical_documentation', 'Busca en la documentación local de TITÁN.', obj({ consulta: txt('Palabras clave') }, ['consulta']), (a) => ({ resultados: buscarDocs(a.consulta) }));
  herramienta('documentacion', 'get_module_documentation', 'Ficha del módulo y menciones en la documentación.', obj({ modulo: MODULO }, ['modulo']), (a) => {
    const m = motor.capacidadesModulo(a.modulo);
    return { modulo: m, documentacion: buscarDocs(m.sgbdFijo ?? m.nombre.split(' · ')[0], 5) };
  });
  herramienta('documentacion', 'get_fault_information', 'Apariciones de un código de avería en las sesiones guardadas, con su texto original.', obj({ codigo: txt('F_ORT_NR'), modulo: MODULO }, ['codigo']), (a) => {
    const apariciones = [];
    for (const s of sesiones.listar())
      if (!a.modulo || s.modulo === a.modulo)
        for (const f of sesiones.obtener(s.sesion, { cuantas: 1 }).averiasDetalle)
          if (f.codigo === a.codigo) apariciones.push({ sesion: s.sesion, origen: s.origen, fecha: s.inicio, ...f });
    return { codigo: a.codigo, apariciones, nota: apariciones.length ? undefined : 'TITÁN no tiene una base de averías BMW: sin lecturas guardadas no puede describir este código.' };
  });
  pendiente('documentacion', 'get_repair_procedure', 'TITÁN no dispone de procedimientos de reparación con licencia (TIS).');

  return lista;
}

module.exports = { crearHerramientas };
