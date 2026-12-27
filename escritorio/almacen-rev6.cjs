'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const pathRoot = path.resolve(__dirname, '..');
const sha = (x) => createHash('sha256').update(x).digest('hex');
const hex = /^[a-f0-9]{64}$/;
const format = Object.freeze({
  copia: 'titan-copia/1',
  averias: 'titan-averias/1',
  banco: 'titan-banco/1',
});
const modules = {
  motor: 'Motor',
  cuadro: 'Cuadro',
  dsc: 'Frenos DSC',
  clima: 'Climatización',
  ews: 'EWS',
};
const ident = /^[\p{L}\d][\p{L}\d _-]{0,79}$/u;
const privateKey =
  /VIN|FAHRGESTELL|CHASIS|CHASSIS|(?:^|_)FG(?:NR|_NR|_NUMMER|NUMMER)?(?:_|$)|(?:^|_)FIN(?:_|$)|BASTIDOR|TOKEN|PASSWORD|PASSPHRASE|SECRETO|IMMOBILIZER|ISN|(?:^|_)EWS_KEY/i;
const vinValue = /(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])/gi;
const vinLabeled =
  /(\b(?:VIN|FIN|FG[ _-]?(?:NR|NUMMER)|BASTIDOR|FAHRGESTELLNUMMER|CHASSIS(?: NUMBER)?)\s*[:=]\s*)[\w-]+/gi;
const vinGrouped =
  /(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{3}(?:[ .-][A-HJ-NPR-Z0-9]{4,8}){2,4}(?![A-Z0-9])/gi;
function redactText(v) {
  return v
    .replace(vinLabeled, '$1[oculto]')
    .replace(vinValue, '[bastidor oculto]')
    .replace(vinGrouped, (m) =>
      m.replace(/[ .-]/g, '').length === 17 && /\d/.test(m) && /[A-Z]/i.test(m)
        ? '[bastidor oculto]'
        : m,
    );
}
function redacted(v, depth = 0) {
  if (depth > 32) throw Error('Dato demasiado anidado.');
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') return redactText(v);
  if (Array.isArray(v)) return v.map((x) => redacted(x, depth + 1));
  if (v && typeof v === 'object' && [null, Object.prototype].includes(Object.getPrototypeOf(v))) {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .filter((k) => !privateKey.test(k) && redactText(k) === k && v[k] !== undefined)
        .map((k) => [k, redacted(v[k], depth + 1)]),
    );
  }
  throw Error('Dato local no serializable.');
}
function token(v) {
  return (
    typeof v === 'string' &&
    ident.test(v) &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(v.trim())
  );
}
function name(v) {
  if (!token(v)) throw Error('Nombre local no válido.');
  const n = v.replaceAll('_', ' ').trim().replace(/ +/g, ' ');
  if (!token(n) || redactText(n) !== n) throw Error('Nombre local no válido.');
  return n;
}
function scope(x) {
  if (
    !['demo', 'fisico'].includes(x.modo) ||
    !['coche', 'banco'].includes(x.destino) ||
    !token(x.modulo) ||
    !token(x.variante) ||
    redactText(x.modulo) !== x.modulo ||
    redactText(x.variante) !== x.variante
  )
    throw Error('Módulo, variante o destino no válido.');
  return { modo: x.modo, modulo: x.modulo, variante: x.variante, destino: x.destino };
}
function sessionHash(s) {
  if (typeof s !== 'string' || !s.length || s.length > 512) throw Error('Sesión no válida.');
  return sha(s);
}
function date(v) {
  if (typeof v !== 'number' && typeof v !== 'string' && !(v instanceof Date))
    throw Error('Fecha local no válida.');
  const d = new Date(v);
  if (!Number.isFinite(+d)) throw Error('Fecha local no válida.');
  return d;
}
function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    '-' +
    p(d.getMonth() + 1) +
    '-' +
    p(d.getDate()) +
    ' ' +
    p(d.getHours()) +
    p(d.getMinutes())
  );
}
const canonical = (x) => JSON.stringify(redacted(x));
function changeKeys(a, b, base = '', out = []) {
  if (out.length >= 12 || JSON.stringify(a) === JSON.stringify(b)) return out;
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      if (out.length >= 12) break;
      changeKeys(
        Object.hasOwn(a, k) ? a[k] : undefined,
        Object.hasOwn(b, k) ? b[k] : undefined,
        base ? base + '.' + k : k,
        out,
      );
    }
    if (out.length === 0 && base) out.push(base);
  } else out.push(base || 'contenido');
  return out;
}
function makeStore({ root = pathRoot, clock = Date.now } = {}) {
  root = fs.realpathSync(path.resolve(root));
  const copiasDeSesion = new Map();
  const moduleName = (m) => name(Object.hasOwn(modules, m) ? modules[m] : m);
  const folders = (base, modo) => (modo === 'demo' ? [base, 'Simulación'] : [base]);
  function pieces(parts) {
    if (
      !Array.isArray(parts) ||
      !parts.length ||
      parts.some(
        (x) => typeof x !== 'string' || !x || x === '.' || x === '..' || /[/\\:\x00-\x1f]/.test(x),
      )
    )
      throw Error('Ruta local no válida.');
    return parts;
  }
  function folder(parts, create = false) {
    let p = root;
    for (const part of pieces(parts)) {
      p = path.join(p, part);
      if (create) {
        try {
          fs.mkdirSync(p, { mode: 0o700 });
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
        }
      }
      const st = fs.lstatSync(p);
      if (!st.isDirectory() || st.isSymbolicLink()) throw Error('Carpeta local no válida.');
    }
    return p;
  }
  function artifact(rel) {
    const parts = pieces(rel.split('/')),
      file = parts.pop();
    if (!parts.length) throw Error('Archivo fuera de las carpetas de TITÁN.');
    const p = path.join(folder(parts), file);
    const st = fs.lstatSync(p);
    if (!st.isFile() || st.isSymbolicLink() || st.size > 30 * 1024 * 1024)
      throw Error('Archivo local no válido.');
    return p;
  }
  function write(parts, stem, ext, data) {
    const dir = folder(parts, true),
      buf = Buffer.from(data, 'utf8');
    if (buf.length > 30 * 1024 * 1024) throw Error('Archivo local demasiado grande.');
    const tmp = path.join(dir, 'Temporal ' + randomUUID() + '.tmp');
    let fd;
    try {
      fd = fs.openSync(tmp, 'wx', 0o600);
      fs.writeFileSync(fd, buf);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      for (let i = 1; i <= 9999; i++) {
        const file = stem + (i === 1 ? '' : ' (' + i + ')') + ext;
        try {
          fs.linkSync(tmp, path.join(dir, file));
          return { archivo: [...parts, file].join('/'), sha256: sha(buf) };
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
        }
      }
      throw Error('No se pudo reservar el nombre del archivo.');
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
      try {
        fs.unlinkSync(tmp);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
  }
  function readRecord(archivo, tipo, shaFile) {
    const bytes = fs.readFileSync(artifact(archivo));
    if (shaFile !== undefined && (!hex.test(shaFile) || sha(bytes) !== shaFile))
      throw Error('La huella del archivo no coincide.');
    const v = JSON.parse(bytes.toString('utf8'));
    if (
      v?.formato !== format[tipo] ||
      !hex.test(v.huellaDatos) ||
      v.datos === undefined ||
      v.huellaDatos !== sha(canonical(v.datos))
    )
      throw Error('Contenido no verificable.');
    return v;
  }
  const source = (v, e) => Object.keys(e).every((k) => v[k] === e[k]);
  const prefix = (p, parts) =>
    p.startsWith(parts.join('/') + '/') && p.slice(parts.join('/').length + 1).indexOf('/') < 0;
  const sequence = (p) => Number(/ \((\d+)\)\.json$/.exec(p)?.[1] ?? 1);
  function records(parts, tipo, expected) {
    try {
      return fs
        .readdirSync(folder(parts))
        .filter((f) => f.endsWith('.json'))
        .flatMap((f) => {
          const archivo = [...parts, f].join('/');
          try {
            const x = readRecord(archivo, tipo);
            return source(x, expected) ? [{ x, archivo }] : [];
          } catch {
            return [];
          }
        })
        .sort(
          (a, b) =>
            a.x.fecha.localeCompare(b.x.fecha) ||
            sequence(a.archivo) - sequence(b.archivo) ||
            a.archivo.localeCompare(b.archivo, undefined, { numeric: true }),
        );
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }
  function record(tipo, ctx, d, datos) {
    const limpio = redacted(datos);
    return {
      formato: format[tipo],
      ...ctx,
      fecha: d.toISOString(),
      datos: limpio,
      huellaDatos: sha(canonical(limpio)),
    };
  }
  function guardarCopia(x) {
    const m = scope(x),
      sesion = sessionHash(x.sesion),
      d = date(clock()),
      parts = [...folders('copias', m.modo), moduleName(m.modulo)];
    const current = record('copia', { ...m, sesion }, d, x.datos);
    const anterior = records(parts, 'copia', m).at(-1);
    const prev = anterior?.x;
    const iguales = prev?.huellaDatos === current.huellaDatos;
    const cambios = !prev
      ? 'Primera copia de este módulo.'
      : iguales
        ? 'Igual que la copia anterior.'
        : 'Campos que han cambiado: ' + changeKeys(prev.datos, current.datos).join(', ') + '.';
    // El sufijo distingue copias diferentes en el mismo minuto. No duplica una réplica idéntica
    // de esta misma sesión, ni reaprovecha como propia una copia de otra sesión.
    const key = canonical({ ...m, sesion });
    const cached = copiasDeSesion.get(key);
    if (
      iguales &&
      prev.sesion === sesion &&
      cached?.archivo === anterior.archivo &&
      verificarCopia({ ...x, ref: cached })
    )
      return { ...cached, cambios };
    const base = stamp(d) + ' ' + moduleName(m.modulo) + ' ' + name(m.variante);
    const ref = write(parts, base, '.json', JSON.stringify(current, null, 2) + '\n');
    copiasDeSesion.set(key, ref);
    if (copiasDeSesion.size > 128) copiasDeSesion.delete(copiasDeSesion.keys().next().value);
    return { ...ref, cambios };
  }
  function verificarCopia(x) {
    try {
      const m = scope(x),
        p = x.ref?.archivo,
        hash = x.ref?.sha256;
      const parts = [...folders('copias', m.modo), moduleName(m.modulo)];
      if (
        typeof p !== 'string' ||
        typeof hash !== 'string' ||
        !hex.test(hash) ||
        !prefix(p, parts) ||
        !p.endsWith('.json')
      )
        return false;
      return source(readRecord(p, 'copia', hash), { ...m, sesion: sessionHash(x.sesion) });
    } catch {
      return false;
    }
  }
  /* Bytes exactos de la traza: es lo que NCS necesita para volver a la codificación anterior. */
  function guardarTrazaNcs({ modulo, bytes }) {
    if (!token(modulo) || !Buffer.isBuffer(bytes) || !bytes.length)
      throw Error('Traza de codificación no válida.');
    const parts = ['copias', 'Codificación NCS', moduleName(modulo)];
    return releida(write(parts, stamp(date(clock())) + ' ' + moduleName(modulo), '.trc', bytes));
  }
  /* Codificación completa de un módulo, tal como se leyó. Nunca se sobrescribe. */
  const CARPETA_COD = 'Codificación';
  function guardarCodificacion(registro) {
    if (!token(registro.modulo)) throw Error('Copia de codificación no válida.');
    const d = date(clock()),
      cuerpo = { formato: 'titan-codificacion/1', fecha: d.toISOString(), ...registro };
    return releida(
      write(
        ['copias', CARPETA_COD, moduleName(registro.modulo)],
        stamp(d) + ' ' + moduleName(registro.modulo),
        '.json',
        JSON.stringify({ ...cuerpo, huella: sha(JSON.stringify(cuerpo)) }, null, 2) + '\n',
      ),
    );
  }
  function leerCodificacion(archivo) {
    if (typeof archivo !== 'string' || !archivo.startsWith('copias/' + CARPETA_COD + '/'))
      throw Error('Copia de codificación no válida.');
    return validarCodificacion(fs.readFileSync(artifact(archivo)));
  }
  function validarCodificacion(bytes) {
    const { huella, ...cuerpo } = JSON.parse(bytes.toString('utf8'));
    if (cuerpo.formato !== 'titan-codificacion/1' || sha(JSON.stringify(cuerpo)) !== huella)
      throw Error('La copia de codificación está dañada.');
    return cuerpo;
  }
  function buscarCodificacion(modulo, hash) {
    const partes = ['copias', CARPETA_COD, moduleName(modulo)];
    let nombres;
    try {
      nombres = fs.readdirSync(folder(partes));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw Error('Carpeta de copias no válida.');
    }
    for (const nombre of nombres) {
      if (!nombre.endsWith('.json')) continue;
      let bytes;
      try {
        const ruta = artifact([...partes, nombre].join('/'));
        if (fs.lstatSync(ruta).nlink !== 1) continue;
        bytes = fs.readFileSync(ruta);
      } catch {
        continue;
      }
      if (sha(bytes) === hash) return bytes;
    }
    return null;
  }
  function codificacionesGuardadas(modulo) {
    const parts = ['copias', CARPETA_COD, moduleName(modulo)];
    let nombres;
    try {
      nombres = fs.readdirSync(folder(parts));
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    return nombres
      .filter((n) => n.endsWith('.json'))
      .flatMap((n) => {
        const archivo = [...parts, n].join('/');
        try {
          return [{ archivo, ...leerCodificacion(archivo) }];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || sequence(b.archivo) - sequence(a.archivo));
  }
  function guardarOrdenZcs({ origen, zcs }) {
    if (!token(origen)) throw Error('Origen del ZCS no válido.');
    const d = date(clock()),
      registro = { formato: 'titan-zcs/1', origen, fecha: d.toISOString(), zcs };
    return releida(
      write(
        ['copias', 'Orden ZCS'],
        stamp(d) + ' ' + moduleName(origen),
        '.json',
        JSON.stringify(registro, null, 2) + '\n',
      ),
    );
  }
  function releida(ref) {
    if (sha(fs.readFileSync(artifact(ref.archivo))) !== ref.sha256)
      throw Error('La copia guardada no coincide con la lectura.');
    return ref;
  }
  function guardarAverias(x) {
    const m = scope(x),
      d = date(clock()),
      parts = folders('capturas', m.modo);
    return write(
      parts,
      stamp(d) + ' ' + moduleName(m.modulo) + ' ' + name(m.variante) + ' Averías',
      '.json',
      JSON.stringify(record('averias', m, d, x.datos), null, 2) + '\n',
    );
  }
  function verificarAverias(ref, ctx) {
    try {
      if (
        typeof ref?.archivo !== 'string' ||
        typeof ref?.sha256 !== 'string' ||
        !hex.test(ref.sha256) ||
        !ref.archivo.endsWith('.json')
      )
        return false;
      if (!prefix(ref.archivo, ['capturas']) && !prefix(ref.archivo, ['capturas', 'Simulación']))
        return false;
      const v = readRecord(ref.archivo, 'averias', ref.sha256),
        m = scope(v);
      return prefix(ref.archivo, folders('capturas', m.modo)) && (!ctx || source(v, scope(ctx)));
    } catch {
      return false;
    }
  }
  function guardarCSV({ modo, modulo, muestras }) {
    if (
      !['demo', 'fisico'].includes(modo) ||
      !Array.isArray(muestras) ||
      !muestras.length ||
      muestras.length > 10000
    )
      throw Error('Grabación sin muestras válidas.');
    const channels = new Map();
    const rpm = (k) =>
      [
        'RPM',
        'SIM_RPM',
        'REGIMEN',
        'ENGINE_SPEED',
        'MOTORDREHZAHL',
        'STATUS_MOTORDREHZAHL',
      ].includes(k.toUpperCase());
    let first,
      prev = -Infinity;
    const values = muestras.map(({ fecha, lectura }) => {
      const t = +date(fecha);
      if (t <= prev) throw Error('Las muestras requieren tiempos crecientes y distintos.');
      if (first === undefined) first = t;
      prev = t;
      if (!Array.isArray(lectura) || lectura.length > 125)
        throw Error('Canales de muestra no válidos.');
      const v = new Map();
      for (const c of lectura) {
        if (
          typeof c?.clave !== 'string' ||
          !c.clave ||
          c.clave.length > 100 ||
          privateKey.test(c.clave) ||
          redactText(c.clave) !== c.clave
        )
          continue;
        const k = rpm(c.clave) ? 'rpm' : c.clave;
        if (v.has(k)) throw Error('Canal duplicado.');
        let etiqueta = k === 'rpm' ? 'Régimen del motor' : c.etiqueta,
          unidad = c.unidad;
        if (
          typeof etiqueta !== 'string' ||
          typeof unidad !== 'string' ||
          !etiqueta.trim() ||
          etiqueta.length > 120 ||
          unidad.length > 30
        )
          throw Error('Etiqueta o unidad de canal no válida.');
        if (
          privateKey.test(etiqueta) ||
          redactText(etiqueta) !== etiqueta ||
          redactText(unidad) !== unidad
        )
          continue;
        if (!channels.has(k)) channels.set(k, { etiqueta, unidad });
        else if (JSON.stringify(channels.get(k)) !== JSON.stringify({ etiqueta, unidad }))
          throw Error('Unidad o etiqueta de canal no consistente.');
        let valor = c.valor;
        if (valor == null) valor = '';
        else if (typeof valor === 'number') {
          if (!Number.isFinite(valor) || Math.abs(valor) > 1e7)
            throw Error('Dato numérico no válido.');
        } else if (typeof valor === 'string') valor = redactText(valor);
        else throw Error('Dato de muestra no válido.');
        v.set(k, valor);
      }
      v.set('t', (t - first) / 1000);
      return v;
    });
    if (!channels.size || channels.size > 125) throw Error('No hay canales exportables.');
    if (
      channels.has('rpm') &&
      (String(channels.get('rpm').unidad).toLowerCase() !== 'rpm' ||
        values.some(
          (v) =>
            !v.has('rpm') ||
            !/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(String(v.get('rpm'))) ||
            Number(String(v.get('rpm')).replace(',', '.')) > 1e7,
        ))
    )
      throw Error('Cada muestra de motor necesita RPM válidas.');
    const escape = (v) => {
      if (v == null || v === '') return '';
      let s = String(v);
      if (
        typeof v === 'string' &&
        /^[\s]*[=@+−-]/.test(s) &&
        !/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s)
      )
        s = "'" + s;
      return /[";\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
    };
    const labels = [...channels.values()];
    if (
      new Set(labels.map((x) => x.etiqueta.toLowerCase().trim())).size !== labels.length ||
      labels.some((x) => x.etiqueta.toLowerCase().trim() === 'tiempo')
    )
      throw Error('Encabezados duplicados.');
    const data =
      [
        ['Tiempo', ...labels.map((x) => x.etiqueta)],
        ['s', ...labels.map((x) => x.unidad)],
        ...values.map((v) => [v.get('t'), ...[...channels.keys()].map((k) => v.get(k))]),
      ]
        .map((r) => r.map(escape).join(';'))
        .join('\r\n') + '\r\n';
    if (Buffer.byteLength(data) > 1048576)
      throw Error('El CSV supera el límite de importación de 1 MiB.');
    return write(
      folders('capturas', modo),
      stamp(date(clock())) + ' ' + moduleName(modulo) + ' datos en vivo',
      '.csv',
      data,
    );
  }
  function registrar(x) {
    const data = redacted(x);
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw Error('Registro local no válido.');
    delete data.sesion;
    const p = path.join(root, 'registro-local.jsonl');
    try {
      const st = fs.lstatSync(p);
      if (!st.isFile() || st.isSymbolicLink()) throw Error('Registro local no válido.');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const fd = fs.openSync(p, 'a', 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(data) + '\n');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  }
  function registrarBanco(x) {
    const m = scope(x),
      d = date(clock()),
      accion = x.accion;
    if (m.destino !== 'banco' || !token(accion) || x.prueba?.exito !== true)
      throw Error('No hay una prueba de banco satisfactoria.');
    const parts = folders('pruebas de banco', m.modo);
    return {
      ...write(
        parts,
        stamp(d) +
          ' ' +
          moduleName(m.modulo) +
          ' ' +
          name(m.variante) +
          ' ' +
          name(accion).replaceAll('-', ' '),
        '.json',
        JSON.stringify(record('banco', { ...m, accion }, d, x.prueba), null, 2) + '\n',
      ),
      fecha: d.toISOString(),
    };
  }
  function bancoVerificado({ modo, modulo, variante, accion }) {
    try {
      const m = scope({ modo, modulo, variante, destino: 'banco' });
      if (!token(accion)) return false;
      const last = records(folders('pruebas de banco', modo), 'banco', { ...m, accion })
        .filter((r) => r.x.datos.exito === true)
        .at(-1);
      return last ? { archivo: last.archivo, fecha: last.x.fecha } : false;
    } catch {
      return false;
    }
  }
  // El BIN aportado no es la copia JSON de identificación. Nunca reemplazar una lectura.
  function historialBanco(datos, guardar) {
    const { modo, familia } = datos;
    if (!['demo', 'fisico'].includes(modo) || !['MS42', 'MS43'].includes(familia))
      throw Error('Perfil no válido.');
    const dir = folder(folders('Conocimiento', modo).concat(familia), true);
    function campo(valor, limite, obligatorio = true) {
      if (
        typeof valor !== 'string' ||
        valor.length > limite ||
        (obligatorio && !valor.trim()) ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(valor) ||
        redactText(valor) !== valor
      )
        throw Error('Campo no válido.');
      return valor.trim();
    }
    function ficha(d) {
      if (
        !['Diagnóstico', 'Reparación', 'Puesta a punto', 'Tanda'].includes(d.tipo) ||
        !['Pendiente', 'Confirmado', 'Descartado'].includes(d.estado) ||
        d.familia !== familia ||
        d.modo !== modo
      )
        throw Error('Ficha no válida.');
      return {
        modo,
        familia,
        coche: campo(d.coche, 40),
        unidad: campo(d.unidad, 40),
        tipo: d.tipo,
        estado: d.estado,
        contexto: campo(d.contexto, 250),
        accion: campo(d.accion, 250),
        resultado: campo(d.resultado, 300),
      };
    }
    if (guardar) {
      const registro = { ...ficha(datos), fecha: new Date(clock()).toISOString() };
      const json = JSON.stringify(registro);
      const file = path.join(dir, randomUUID() + '-' + sha(json) + '.json');
      fs.writeFileSync(file, json, { flag: 'wx', mode: 0o600 });
      return { fecha: registro.fecha };
    }
    const normal = (x) => x.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const coche = normal(campo(datos.coche, 40, false));
    const unidad = normal(campo(datos.unidad, 40, false));
    const busca = normal(campo(datos.busca, 80, false));
    const casos = [];
    let omitidos = 0;
    for (const nombre of fs.readdirSync(dir)) {
      const m = /^[a-f0-9-]{36}-([a-f0-9]{64})\.json$/.exec(nombre);
      if (!m) continue;
      try {
        const file = path.join(dir, nombre);
        const st = fs.lstatSync(file);
        if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 8192) throw Error();
        const json = fs.readFileSync(file, 'utf8');
        if (sha(json) !== m[1]) throw Error();
        const d = JSON.parse(json);
        const caso = ficha(d);
        if (new Date(d.fecha).toISOString() !== d.fecha) throw Error();
        if (coche && normal(caso.coche) !== coche) continue;
        if (unidad && normal(caso.unidad) !== unidad) continue;
        if (busca && !normal(Object.values(caso).join(' ')).includes(busca)) continue;
        casos.push({ ...caso, fecha: d.fecha });
      } catch {
        omitidos++;
      }
    }
    casos.sort((a, b) => b.fecha.localeCompare(a.fecha));
    return { casos: casos.slice(0, 50), total: casos.length, omitidos };
  }
  function conservarOriginalDme(bytes) {
    if (!Buffer.isBuffer(bytes) || bytes.length !== 524288)
      throw Error('Se requiere una lectura completa de 512 KiB.');
    const version = bytes.subarray(0x70042, 0x70048).toString('latin1');
    if (!['430037', '430055', '430056', '430064', '430066', '430069'].includes(version))
      throw Error('Cabecera MS43 no reconocida.');
    const huella = sha(bytes);
    const dir = folder(['copias', 'Originales MS43'], true);
    const nombre = huella + '.bin';
    const file = path.join(dir, nombre);
    let existente = false;
    let fd;
    try {
      fd = fs.openSync(file, 'wx', 0o600);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      existente = true;
    }
    if (!existente) {
      try {
        fs.writeFileSync(fd, bytes);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    }
    const st = fs.lstatSync(file);
    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      st.nlink !== 1 ||
      st.size !== bytes.length ||
      !fs.readFileSync(file).equals(bytes)
    )
      throw Error('No se pudo verificar el original.');
    return { sha256: huella, version, existente, archivo: 'copias/Originales MS43/' + nombre };
  }
  return {
    verificarReferencia(ref) {
      try {
        releida(ref);
        return true;
      } catch {
        return false;
      }
    },
    historialBanco,
    conservarOriginalDme,
    guardarCopia,
    verificarCopia,
    guardarTrazaNcs,
    guardarOrdenZcs,
    guardarCodificacion,
    leerCodificacion,
    codificacionesGuardadas,
    validarCodificacion,
    buscarCodificacion,
    guardarAverias,
    verificarAverias,
    guardarCSV,
    registrar,
    registrarBanco,
    bancoVerificado,
  };
}
module.exports = { makeStore, redactText, redacted };
