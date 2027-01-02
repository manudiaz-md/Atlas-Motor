'use strict';
// Pruebas de extremo a extremo sin vehículo: datos en carpetas temporales.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { crearServicio } = require('../src/servicio.cjs');
const analisis = require('../src/analisis.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-ia-'));
const env = { ...process.env, TITAN_DATOS: path.join(tmp, 'datos'), TITAN_IA_DIR: path.join(tmp, 'ia'), TITAN_IA_PUERTO: '0' };
fs.mkdirSync(env.TITAN_DATOS, { recursive: true });
let servicio, base, token, clienteHttp;

// Ninguna prueba puede llegar al cable: cualquier trabajo real falla y queda contado.
let llamadasReales = 0;
const trabajosPedidos = [];
const opcionesMotor = {
  runGrupo: async () => ({ exit: 2 }),
  runCodificacion: async () => ({ exit: 2 }),
  // Una memoria que contesta, pero que no es la de los mapas.
  runMemoria: async (_, { trozo, veces }) => ({ exit: 0, bytes: Buffer.alloc(trozo * veces) }),
  descargarMs4x: async () => {
    throw Error('Sin internet en las pruebas.');
  },
  runTrabajo: async (p) => {
    trabajosPedidos.push(p);
    return {
      exit: 0,
      unit: p.sgbd,
      job: p.trabajo,
      complete: true,
      statuses: [{ set: 1, valor: 'OKAY' }],
      rows: [{ set: 0, campos: {} }, { set: 1, campos: { JOB_STATUS: 'OKAY', STAT_OEL_TEMPERATUR_WERT: '88' } }],
      camposPrivadosOmitidos: 0,
    };
  },
  runCatalog: async () => {
    llamadasReales++;
    throw Error('Sin vehículo en las pruebas.');
  },
};

before(async () => {
  servicio = crearServicio({ env, puerto: 0, opcionesMotor });
  base = 'http://127.0.0.1:' + (await servicio.arrancar());
  token = servicio.seguridad.tokenLocal();
  clienteHttp = new Client({ name: 'prueba-http', version: '1' });
  await clienteHttp.connect(
    new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { Authorization: 'Bearer ' + token } } }),
  );
});
after(async () => {
  await clienteHttp.close();
  await servicio.cerrar();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
});

const usar = async (nombre, args = {}, cliente = clienteHttp) => {
  const r = await cliente.callTool({ name: nombre, arguments: args });
  return { error: r.isError === true, texto: r.content[0].text, datos: r.structuredContent };
};
const bien = async (nombre, args, cliente) => {
  const r = await usar(nombre, args, cliente);
  assert.equal(r.error, false, nombre + ': ' + r.texto);
  return r.datos;
};
const rest = (ruta, { metodo = 'GET', cuerpo, cabeceras = {} } = {}) =>
  fetch(base + ruta, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...cabeceras },
    body: cuerpo && JSON.stringify(cuerpo),
  });

test('descubrimiento: herramientas con esquemas y sin ninguna que ejecute escrituras', async () => {
  const { tools } = await clienteHttp.listTools();
  assert.ok(tools.length >= 55, 'herramientas: ' + tools.length);
  for (const t of tools) {
    assert.equal(t.inputSchema.type, 'object');
    assert.equal(t.outputSchema.type, 'object');
    assert.doesNotMatch(t.name, /^(write|execute|flash|clear|approve|authorize)/);
  }
});

test('las no implementadas lo dicen y no inventan datos', async () => {
  for (const nombre of ['read_eeprom', 'prepare_flash', 'get_repair_procedure']) {
    const r = await usar(nombre);
    assert.equal(r.error, true);
    assert.match(r.texto, /no_disponible/);
  }
});

test('mods: la IA consulta las fichas con origen ARCHIVO y el MCP rechaza argumentos inválidos', async () => {
  const l = await bien('list_mods', { grupo: 'luces' });
  assert.ok(l.mods.length >= 5);
  assert.equal(l.origen, 'ARCHIVO');
  const m = await bien('get_mod', { id: 'xenon-original' });
  assert.ok(m.pasos.length && m.fuentes.every((f) => f.url));
  const sinMod = await usar('get_mod', { id: 'nada' });
  assert.equal(sinMod.error, true);
  assert.match(sinMod.texto, /list_mods/);
  const malGrupo = await usar('list_mods', { grupo: 'cohetes' });
  assert.equal(malGrupo.error, true);
  assert.match(malGrupo.texto, /no válidos/);
});

test('diagnóstico simulado, siempre marcado como SIMULADO', async () => {
  const id = await bien('identify_module', { modulo: 'motor', modo: 'simulacion' });
  assert.equal(id.origen, 'SIMULADO');
  const f = await bien('read_faults', { modulo: 'motor', modo: 'simulacion' });
  assert.equal(f.averias.length, 2);
  assert.match(f.averias[0].orientativa, /traducción orientativa/);
  const v = await bien('read_live_data', { modulo: 'motor', modo: 'simulacion' });
  assert.ok(v.lectura.some((c) => c.unidad === 'rpm'));
  const s = await bien('scan_modules', { modo: 'simulacion' });
  assert.ok(s.modulos.filter((m) => m.estado === 'leído').length >= 4);
});

test('el modo real lee sin pedir tensión y no inventa datos si falla', async () => {
  const r = await usar('read_faults', { modulo: 'motor', modo: 'real' });
  assert.equal(r.error, true);
  assert.match(r.texto, /Sin vehículo en las pruebas/);
});

test('argumentos fuera del esquema se rechazan', async () => {
  const r = await usar('read_faults', { modulo: 'motor', trabajo: 'FS_LOESCHEN' });
  assert.equal(r.error, true);
  assert.match(r.texto, /argumentos/i);
});

let sesionA, sesionB;
test('grabar, analizar, exportar, reproducir, comparar e informar', async () => {
  const grabar = async () => {
    const g = await bien('start_recording', { modulo: 'motor', modo: 'simulacion', intervaloSegundos: 0.2, duracionMaximaSegundos: 30 });
    await new Promise((ok) => setTimeout(ok, 800));
    const fin = await bien('stop_recording', {});
    assert.ok(fin.muestras >= 2);
    assert.equal(fin.grabando, false);
    assert.equal((await bien('get_operation_status', { id: g.operacion })).estado, 'terminada');
    return g.sesion;
  };
  sesionA = await grabar();
  sesionB = await grabar();
  const a = await bien('analyze_session', { sesion: sesionA });
  assert.equal(a.origen, 'SIMULADO');
  assert.ok(Object.keys(a.canales).length >= 4);
  assert.equal(a.muestreo.suficiente, true);
  assert.equal(a.muestreo.origen, 'SIMULADO');
  assert.equal(a.muestreo.baseTiempo, 'FECHA');
  const csv = await bien('export_recording', { sesion: sesionA, formato: 'csv' });
  assert.match(fs.readFileSync(csv.archivo, 'utf8'), /^fecha;origen;/);
  assert.equal(csv.muestreo.suficiente, true);
  const cj = await bien('export_recording', { sesion: sesionA, formato: 'json' });
  assert.equal(JSON.parse(fs.readFileSync(cj.archivo, 'utf8')).muestreo.baseTiempo, 'FECHA');
  const r = await bien('replay_session', { sesion: sesionA, cuantas: 1 });
  assert.equal(r.origen, 'GRABACION');
  assert.equal((await bien('compare_diagnostics', { sesionA, sesionB })).comparables, true);
  const informe = await bien('generate_diagnostic_report', { sesion: sesionA });
  assert.match(informe.informe, /SIMULADO/);
  assert.equal((await bien('get_fault_information', { codigo: '17' })).apariciones.length >= 2, true);
});

test('copias: se crean, se verifican y una alteración se detecta', async () => {
  await bien('backup_module', { modulo: 'motor', modo: 'simulacion' });
  const { copias } = await bien('list_backups');
  const c = copias.find((x) => x.archivo.endsWith('.json') && x.archivo.startsWith('copias/'));
  assert.equal((await bien('verify_backup', { copia: c.archivo })).integra, true);
  const f = path.join(env.TITAN_DATOS, c.archivo);
  const v = JSON.parse(fs.readFileSync(f, 'utf8'));
  v.datos.alterado = 1;
  fs.writeFileSync(f, JSON.stringify(v));
  assert.equal((await bien('verify_backup', { copia: c.archivo })).integra, false);
});

const traza = (pares) => pares.map(([k, v]) => k + '\n\t' + v + '\n').join('');
test('codificación: importar, comparar, preparar MAN sin tocar el original', async () => {
  const entrada = path.join(env.TITAN_DATOS, 'biblioteca', 'entrada');
  fs.writeFileSync(path.join(entrada, 'a.trc'), traza([['TAGFAHRLICHT', 'nicht_aktiv'], ['SPRACHE', 'deutsch']]));
  fs.writeFileSync(path.join(entrada, 'b.trc'), traza([['TAGFAHRLICHT', 'aktiv'], ['SPRACHE', 'deutsch']]));
  const a = await bien('import_file', { ruta: 'a.trc' });
  const b = await bien('import_file', { ruta: 'b.trc' });
  assert.equal((await bien('compare_coding', { a: a.id, b: b.id, modulo: 'cuadro' })).cambios.length, 1);
  const man = await bien('generate_man_file', { archivo: a.id, modulo: 'cuadro', cambios: [{ nombre: 'TAGFAHRLICHT', valor: 'aktiv' }] });
  assert.equal(fs.readFileSync(man.ruta, 'latin1'), 'TAGFAHRLICHT\r\n\taktiv\r\n');
  assert.equal(man.validacion.valoresContrastadosConSpDaten, false);
  assert.equal((await bien('verify_backup', { copia: 'copias/noexiste' }).catch(() => ({ integra: 'x' }))).integra, 'x');
});

test('no se importan archivos fuera de las carpetas permitidas', async () => {
  const fuera = path.join(tmp, 'privado.txt');
  fs.writeFileSync(fuera, 'dato ajeno');
  for (const ruta of [fuera, '..\\..\\..\\privado.txt']) {
    const r = await usar('import_file', { ruta });
    assert.equal(r.error, true);
  }
});

/* BIN sintético que solo cumple los descriptores del perfil 430069. No es firmware de BMW. */
function binSintetico() {
  const b = Buffer.alloc(524288, 0xff);
  // Los descriptores se toman del propio verificador para no duplicarlos.
  const fuente = fs.readFileSync(path.join(__dirname, '..', '..', 'paginas', 'checksums-ms43.js'), 'utf8');
  const bloque = fuente.slice(fuente.indexOf('const shape'), fuente.indexOf('const crcPlanes'));
  const shape = [...bloque.matchAll(/(0x[0-9a-f]+),\s*'([0-9a-f]+)'/g)];
  assert.equal(shape.length, 7);
  for (const [, at, hex] of shape) Buffer.from(hex, 'hex').copy(b, Number(at));
  return b;
}
test('checksums: detecta, corrige en copia y no aplica a otros archivos', async () => {
  const b = binSintetico();
  assert.equal(analisis.verificarChecksum(b).coincide, false);
  const entrada = path.join(env.TITAN_DATOS, 'biblioteca', 'entrada');
  fs.writeFileSync(path.join(entrada, 's.bin'), b);
  fs.writeFileSync(path.join(entrada, 'otro.bin'), Buffer.alloc(1024));
  const s = await bien('import_file', { ruta: 's.bin' });
  const otro = await bien('import_file', { ruta: 'otro.bin' });
  const c = await bien('correct_checksum', { archivo: s.id });
  assert.equal(c.despues.coincide, true);
  assert.notEqual(c.archivo.id, s.id);
  assert.equal((await bien('verify_checksum', { archivo: s.id })).coincide, false);
  assert.ok((await bien('compare_bin', { a: s.id, b: c.archivo.id })).bytesDistintos > 0);
  const r = await usar('calculate_checksum', { archivo: otro.id });
  assert.equal(r.error, true);
  assert.match(r.texto, /no_disponible/);
});

/* Fallos encontrados al dar TITÁN a una IA que no conocía el proyecto. */
test('una IA no puede confundir archivos o simulación con lecturas del coche', async () => {
  const entrada = path.join(env.TITAN_DATOS, 'biblioteca', 'entrada');
  fs.writeFileSync(path.join(entrada, 'vacio.bin'), binSintetico());
  const bin = await bien('import_file', { ruta: 'vacio.bin' });
  assert.equal(bin.origen, 'ARCHIVO');
  for (const n of ['analyze_bin', 'identify_firmware', 'verify_checksum', 'validate_calibration'])
    assert.equal((await bien(n, { archivo: bin.id })).origen, 'ARCHIVO', n);
  assert.match((await bien('analyze_bin', { archivo: bin.id })).avisoContenido, /casi vacío/);
  assert.match((await bien('verify_checksum', { archivo: bin.id })).avisoContenido, /casi vacío/);
  assert.match((await bien('identify_firmware', { archivo: bin.id })).avisoContenido, /casi vacío/);
  assert.equal((await bien('verify_backup', { copia: bin.id })).integra, true);
  const lectura = await bien('read_faults', { modulo: 'motor', modo: 'simulacion' });
  assert.equal(lectura.modo, 'simulacion');
  const { modulos } = await bien('list_modules');
  assert.ok(modulos.find((m) => m.id === 'cuadro').accionesSimuladas.includes('leer-averias'));
  const p = await bien('prepare_clear_faults', { modulo: 'motor', modo: 'simulacion' });
  assert.equal(p.origen, 'SIMULADO');
  assert.ok(Date.parse(p.autorizacion.caduca) > Date.parse(p.autorizacion.creada));
});

test('restauración de codificación: vuelve al original y no inventa funciones', async () => {
  const entrada = path.join(env.TITAN_DATOS, 'biblioteca', 'entrada');
  fs.writeFileSync(path.join(entrada, 'o.trc'), traza([['TAGFAHRLICHT', 'nicht_aktiv'], ['SPRACHE', 'deutsch'], ['UHRZEIT', '24h']]));
  fs.writeFileSync(path.join(entrada, 'm.trc'), traza([['TAGFAHRLICHT', 'aktiv'], ['SPRACHE', 'deutsch']]));
  const o = await bien('import_file', { ruta: 'o.trc' });
  const m = await bien('import_file', { ruta: 'm.trc' });
  const r = await bien('prepare_restore', { original: o.id, actual: m.id, modulo: 'cuadro' });
  assert.equal(fs.readFileSync(r.ruta, 'latin1'), 'TAGFAHRLICHT\r\n\tnicht_aktiv\r\n');
  assert.deepEqual(r.sinPareja.soloEnOriginal, ['UHRZEIT']);
  assert.equal(r.ejecutablePorTitan, false);
  assert.match((await usar('prepare_restore', { copia: o.id })).texto, /original, actual y modulo/);
  const s = await bien('simulate_coding', { archivo: m.id, modulo: 'cuadro', cambios: [{ nombre: 'TAGFAHRLICHT', valor: 'nicht_aktiv' }] });
  assert.equal(s.antes.length, 2);
  assert.equal(s.despues[0].valor, 'nicht_aktiv');
});

test('hexadecimal y curva de temperatura deterministas', async () => {
  const h = await bien('interpret_hex_values', { hex: '0x01 F4' });
  assert.equal(h.sinSignoBE, 500);
  const original = [{ celsius: 50, aguja: 0 }, { celsius: 80, aguja: 50 }, { celsius: 120, aguja: 100 }];
  const propuesta = [{ celsius: 50, aguja: 0 }, { celsius: 90, aguja: 50 }, { celsius: 120, aguja: 100 }];
  const c = await bien('simulate_temperature_curve', { original, propuesta });
  assert.equal(c.hex, null);
  assert.equal(c.origen, 'SIMULADO');
  const r = await usar('simulate_temperature_curve', { original, propuesta, equivalencias: [{ celsius: 50, hex: '10' }] });
  assert.equal(r.error, true);
});

function centro(ruta, cuerpo, cookie) {
  return fetch(base + '/centro/api/' + ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(cuerpo),
  });
}
test('autorización: la IA no puede aprobar; solo el PIN del propietario ejecuta', async () => {
  const p = await bien('prepare_clear_faults', { modulo: 'motor', modo: 'simulacion', destino: 'banco' });
  assert.equal(p.autorizacion.estado, 'pendiente');
  const id = p.autorizacion.id,
    huella = p.autorizacion.huella;
  // Con el token de cliente no se llega al Centro de control.
  const conToken = await rest('/centro/api/autorizaciones/resolver', {
    metodo: 'POST',
    cabeceras: { Origin: base },
    cuerpo: { id, huella, aprobar: true, pin: '1234' },
  });
  assert.equal(conToken.status, 401);
  const entrada = await centro('entrar', { pin: '4829' });
  const cookie = entrada.headers.get('set-cookie').split(';')[0];
  assert.equal((await centro('autorizaciones/resolver', { id, huella, aprobar: true, pin: '0000' }, cookie)).status, 403);
  assert.equal((await bien('get_operation_status', { id })).estado, 'pendiente');
  assert.equal((await centro('autorizaciones/resolver', { id, huella: 'x', aprobar: true, pin: '4829' }, cookie)).status, 409);
  const ok = await (await centro('autorizaciones/resolver', { id, huella, aprobar: true, pin: '4829' }, cookie)).json();
  assert.equal(ok.estado, 'ejecutada', ok.error);
  assert.equal((await centro('autorizaciones/resolver', { id, huella, aprobar: true, pin: '4829' }, cookie)).status, 409);
});

test('seguridad HTTP: sin token, origen ajeno, host ajeno y cliente revocado', async () => {
  assert.equal((await fetch(base + '/api/v1/tools')).status, 401);
  assert.equal((await rest('/api/v1/tools', { cabeceras: { Origin: 'http://malo.example' } })).status, 403);
  const estado = await new Promise((ok) => http.get(base + '/api/v1/tools', { headers: { Host: 'malo.example' } }, (r) => (r.resume(), ok(r.statusCode))));
  assert.equal(estado, 403);
  const c = servicio.seguridad.crearCliente('Temporal', { lecturaReal: false, preparar: false });
  const conC = { cabeceras: { Authorization: 'Bearer ' + c.token }, metodo: 'POST' };
  assert.equal((await rest('/api/v1/tools/read_faults', { ...conC, cuerpo: { modulo: 'motor', modo: 'real' } })).status, 403);
  assert.equal((await rest('/api/v1/tools/prepare_clear_faults', { ...conC, cuerpo: { modulo: 'motor' } })).status, 403);
  assert.equal((await rest('/api/v1/tools/read_car_map', { ...conC, cuerpo: { familia: 'MS43' } })).status, 403);
  assert.equal((await rest('/api/v1/tools/read_car_coding', { ...conC, cuerpo: { modulo: 'luces' } })).status, 403);
  servicio.seguridad.revocar(c.id);
  assert.equal((await rest('/api/v1/tools/list_modules', { ...conC, cuerpo: {} })).status, 401);
});

test('apps sencillas: MCP sin sesión ni flujo, con el mismo token y los mismos límites', async () => {
  const pedir = async (method, params, auth = 'Bearer ' + token, extra = {}) => {
    const r = await fetch(base + '/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: '*/*', Authorization: auth, ...extra },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    return { estado: r.status, tipo: r.headers.get('content-type'), datos: await r.json() };
  };
  const ini = await pedir('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'app', version: '1' } });
  assert.equal(ini.estado, 200);
  assert.match(ini.tipo, /application\/json/);
  assert.equal(ini.datos.result.serverInfo.name, 'titan');
  const lista = await pedir('tools/list', {});
  assert.ok(lista.datos.result.tools.some((t) => t.name === 'get_titan_status'));
  const estado = await pedir('tools/call', { name: 'get_titan_status', arguments: {} });
  assert.ok(!estado.datos.result.isError);
  assert.equal((await pedir('tools/list', {}, 'Bearer falso')).estado, 401);
  assert.equal((await pedir('tools/list', {}, undefined, { Accept: 'application/json, text/event-stream' })).estado, 400);
});
test('acceso remoto: un cliente OAuth estándar se conecta solo si el propietario lo aprueba', async () => {
  const { UnauthorizedError } = require('@modelcontextprotocol/sdk/client/auth.js');
  const libre = await new Promise((ok) => {
    const s = http.createServer().listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => ok(p));
    });
  });
  fs.mkdirSync(path.join(tmp, 'datos-remoto'));
  const remoto = crearServicio({
    env: { ...env, TITAN_IA_DIR: path.join(tmp, 'ia-remoto'), TITAN_DATOS: path.join(tmp, 'datos-remoto'), TITAN_IA_PUERTO_PUBLICO: String(libre) },
    puerto: 0,
    opcionesMotor,
  });
  const local = 'http://127.0.0.1:' + (await remoto.arrancar());
  const url = 'http://127.0.0.1:' + libre;
  try {
    await assert.rejects(fetch(url + '/mcp'), 'sin dirección pública no hay puerta');
    remoto.seguridad.definirPin('4829');
    assert.throws(() => remoto.oauth.definirDireccion('http://ejemplo.com'), /https/);
    remoto.oauth.definirDireccion(url);
    await remoto.abrirPublico();

    // La puerta pública no sirve el Centro de control ni la API, y no acepta tokens locales.
    for (const r of ['/centro', '/centro/api/acceso', '/api/v1/tools', '/openapi.json', '/salud'])
      assert.equal((await fetch(url + r)).status, 404, r);
    const conLocal = await fetch(url + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + remoto.seguridad.tokenLocal() } });
    assert.equal(conLocal.status, 401);
    assert.match(conLocal.headers.get('www-authenticate'), /resource_metadata=/);
    assert.equal((await fetch(local + '/centro', { headers: { 'X-Forwarded-For': '1.2.3.4' } })).status, 403);

    let destino, guardados, verificador, app;
    const proveedor = {
      redirectUrl: 'https://ia.example/retorno',
      clientMetadata: { client_name: 'IA <b>remota</b>', redirect_uris: ['https://ia.example/retorno'] },
      state: () => 'estado-1',
      clientInformation: () => app,
      saveClientInformation: (x) => (app = x),
      tokens: () => guardados,
      saveTokens: (x) => (guardados = x),
      redirectToAuthorization: (x) => (destino = x),
      saveCodeVerifier: (x) => (verificador = x),
      codeVerifier: () => verificador,
    };
    const abrir = () => new StreamableHTTPClientTransport(new URL(url + '/mcp'), { authProvider: proveedor });
    const ir = (x) => fetch(x, { redirect: 'manual' });
    const pedir = async () => new URL((await ir(destino)).headers.get('location'), url);
    const t1 = abrir();
    await assert.rejects(new Client({ name: 'remota', version: '1' }).connect(t1), UnauthorizedError);

    // Código equivocado: se rechaza la conexión, aunque el PIN sea bueno.
    const mala = await pedir();
    assert.throws(() => remoto.oauth.resolver({ id: mala.searchParams.get('id'), aprobar: true, clave: 'XXXXXX', pin: '4829' }), /no coincide/);
    assert.equal(new URL((await ir(mala)).headers.get('location')).searchParams.get('error'), 'access_denied');

    const espera = await pedir();
    const pagina = await (await ir(espera)).text();
    assert.doesNotMatch(pagina, /<b>remota/);
    const clave = /<h2>(\w{6})<\/h2>/.exec(pagina)[1];
    const id = espera.searchParams.get('id');
    assert.throws(() => remoto.oauth.resolver({ id, aprobar: true, clave, pin: '0000' }), /PIN/);
    remoto.oauth.resolver({ id, aprobar: true, clave, pin: '4829', lecturaReal: false, preparar: false });
    const vuelta = new URL((await ir(espera)).headers.get('location'));
    assert.equal(vuelta.origin, 'https://ia.example');
    assert.equal(vuelta.searchParams.get('state'), 'estado-1');
    assert.equal(vuelta.searchParams.get('iss'), url);
    const code = vuelta.searchParams.get('code');
    const canjear = (p) => fetch(url + '/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id: app.client_id, ...p }) });
    const conCodigo = { grant_type: 'authorization_code', code, redirect_uri: 'https://ia.example/retorno' };
    assert.equal((await canjear({ ...conCodigo, code_verifier: 'robado' })).status, 400);
    await t1.finishAuth(code);

    const ia = new Client({ name: 'remota', version: '1' });
    await ia.connect(abrir());
    const { tools } = await ia.listTools();
    assert.equal(tools.find((t) => t.name === 'read_faults').annotations.readOnlyHint, true);
    assert.equal((await bien('identify_vehicle', { modo: 'simulacion' }, ia)).origen, 'SIMULADO');
    assert.match((await usar('read_faults', { modulo: 'motor', modo: 'real' }, ia)).texto, /permiso/);
    assert.match((await usar('prepare_clear_faults', { modulo: 'motor', modo: 'simulacion' }, ia)).texto, /permiso/);

    // Renovación con rotación; repetir una renovación usada revoca la conexión.
    const vieja = guardados.refresh_token;
    const renovar = { grant_type: 'refresh_token', refresh_token: vieja };
    const nueva = await canjear(renovar);
    assert.equal(nueva.status, 200);
    const acceso = (await nueva.json()).access_token;
    const estado = async () => (await fetch(url + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + acceso } })).status;
    assert.notEqual(await estado(), 401);
    assert.equal((await canjear(renovar)).status, 400);
    assert.equal(await estado(), 401);
    assert.match((await usar('list_modules', {}, ia).catch((e) => ({ texto: 'revocado ' + e.message }))).texto, /revocado/i);

    // Retornos inseguros o no registrados.
    const reg = (u) => fetch(url + '/oauth/registrar', { method: 'POST', body: JSON.stringify({ redirect_uris: [u] }) });
    for (const u of ['http://malo.example/', 'javascript:alert(1)']) assert.equal((await reg(u)).status, 400);
    const otro = new URL(destino);
    otro.searchParams.set('redirect_uri', 'https://malo.example/');
    assert.equal((await ir(otro)).status, 400);
    const sinPkce = new URL(destino);
    sinPkce.searchParams.delete('code_challenge');
    assert.match((await ir(sinPkce)).headers.get('location'), /error=invalid_request/);
  } finally {
    await remoto.cerrar();
  }
});

test('OpenAPI describe todas las herramientas', async () => {
  const doc = await (await rest('/openapi.json')).json();
  assert.equal(doc.openapi, '3.1.0');
  assert.equal(Object.keys(doc.paths).length, servicio.herramientas.length + 2);
});

test('autodiagnóstico: no declara comunicación sin respuesta del vehículo', async () => {
  const d = await bien('run_self_diagnostics');
  assert.equal(d.etapas.comunicacionRealValidada, false);
  assert.equal(d.etapas.vehiculoConectado, false);
  assert.ok(d.problemas.length >= 0);
});

const hayBmw = fs.existsSync('C:/EDIABAS/ECU/MS430DS0.PRG');
test('todos los trabajos de BMW: leer es libre, mover pide permiso y lo protegido no se hace', { skip: !hayBmw }, async () => {
  const j = await bien('list_ecu_jobs', { modulo: 'motor', fichero: 'MS430DS0' });
  assert.ok(j.total > 200);
  assert.equal(j.trabajos.find((x) => x.trabajo === 'STATUS_OEL_TEMPERATUR').clase, 'lectura');
  const l = await bien('run_ecu_read', { modulo: 'motor', fichero: 'MS430DS0', trabajo: 'STATUS_OEL_TEMPERATUR' });
  assert.equal(l.origen, 'REAL');
  assert.equal(l.resultados[0].STAT_OEL_TEMPERATUR_WERT, '88');
  const antes = trabajosPedidos.length;
  assert.match((await usar('run_ecu_read', { modulo: 'motor', fichero: 'MS430DS0', trabajo: 'STEUERN_E_LUEFTER' })).texto, /prepare_actuator_test/);
  for (const trabajo of ['ISN_LESEN', 'SPEICHER_LESEN', 'FS_LOESCHEN', 'C_FG_AUFTRAG', 'NO_EXISTE'])
    for (const h of ['run_ecu_read', 'prepare_actuator_test'])
      assert.equal((await usar(h, { modulo: 'motor', fichero: 'MS430DS0', trabajo })).error, true, h + ' ' + trabajo);
  assert.match((await usar('prepare_actuator_test', { modulo: 'airbag', fichero: 'MRS3', trabajo: 'STEUERN_DIGITAL' })).texto, /solo lee|no existe/);
  const p = await bien('prepare_actuator_test', { modulo: 'motor', fichero: 'MS430DS0', trabajo: 'STEUERN_E_LUEFTER', argumentos: '30' });
  assert.equal(p.autorizacion.estado, 'pendiente');
  assert.equal(trabajosPedidos.length, antes, 'nada se mueve sin permiso');
  const cookie = (await centro('entrar', { pin: '4829' })).headers.get('set-cookie').split(';')[0];
  const ok = await (await centro('autorizaciones/resolver', { id: p.autorizacion.id, huella: p.autorizacion.huella, aprobar: true, pin: '4829' }, cookie)).json();
  assert.equal(ok.estado, 'ejecutada', ok.error);
  assert.deepEqual(trabajosPedidos.at(-1), { modulo: 'motor', sgbd: 'MS430DS0', trabajo: 'STEUERN_E_LUEFTER', argumentos: '30' });
  const lista = await bien('list_component_tests', { modulo: 'motor', fichero: 'MS420DS0' });
  assert.ok(lista.pruebas.some((x) => x.id === 'gong') === false && lista.pruebas.some((x) => x.id === 'cilindro-3'));
  const n = trabajosPedidos.length;
  const g = await bien('prepare_component_test', { modulo: 'confort', fichero: 'ZKE5', prueba: 'maletero' });
  assert.equal(trabajosPedidos.length, n, 'nada se mueve sin permiso');
  const abierto = await (await centro('autorizaciones/resolver', { id: g.autorizacion.id, huella: g.autorizacion.huella, aprobar: true, pin: '4829' }, cookie)).json();
  assert.equal(abierto.estado, 'ejecutada', abierto.error);
  assert.deepEqual(trabajosPedidos.slice(n).map((x) => x.trabajo + ' ' + x.argumentos), ['STEUERN_DIGITAL MERHK;1', 'DIAGNOSE_ENDE ']);
  assert.ok((await bien('list_ecu_components', { modulo: 'confort', fichero: 'ZKE5' })).tablas.some((x) => x.nombre === 'BITS' && x.filas.length === 95));
});
test('mapas y codificación del coche: sin una lectura buena no se guarda ni se prepara nada', async () => {
  assert.equal((await bien('read_car_map', { familia: 'MS43' })).enMarcha, true);
  let p;
  for (let i = 0; i < 50 && (p = await bien('get_map_reading')).activa !== false; i++) await new Promise((o) => setTimeout(o, 20));
  assert.match(p.error, /no son sus mapas/);
  const s = await bien('list_map_sessions');
  assert.deepEqual(s.sesiones, []);
  assert.equal(s.drive.estado, 'sin-drive');
  assert.match((await usar('open_map_file', { archivo: (await bien('import_file', { ruta: 'otro.bin' })).id })).texto, /No reconozco/);
  assert.match((await usar('propose_map', { sesion: '..', pedido: { rendimiento: ['medios'] } })).texto, /Sesión no válida/);
  assert.equal((await usar('propose_map', { sesion: 'x', pedido: { quitarInmovilizador: true } })).error, true);
  assert.match((await usar('suggest_ms4x_improvements', { sesion: '..' })).texto, /Sesión no válida/);
  assert.equal((await usar('propose_map', { sesion: 'x', pedido: { mejoras: ['quitar-catalizador'] } })).error, true);
  // Sin internet el repositorio se explica igual, y dice que no hay conexión.
  const repo = await bien('get_ms4x_repository');
  assert.equal(repo.conexion, false);
  assert.ok(repo.repositorios.some((x) => x.nombre === 'ms43' && x.uso === 'dentro'));
  assert.match((await usar('read_car_coding', { modulo: 'luces' })).texto, /cable|datos de BMW/);
  assert.match((await usar('prepare_car_coding', { modulo: 'luces', cambios: [{ nombre: 'X', valor: '1' }] })).texto, /Lee otra vez/);
});
test('stdio: un cliente MCP externo usa el motor sin interfaz gráfica', async () => {
  const cliente = new Client({ name: 'prueba-stdio', version: '1' });
  await cliente.connect(
    new StdioClientTransport({ command: process.execPath, args: [path.join(__dirname, '..', 'stdio.cjs')], env: { ...env, TITAN_TOKEN: token } }),
  );
  try {
    const { tools } = await cliente.listTools();
    assert.ok(tools.length >= 55);
    // El puente pasa por una ruta con el nombre: todos tienen que caber, también los que llevan números.
    assert.ok(tools.every((x) => /^[a-z0-9_]+$/.test(x.name)));
    const repo = await cliente.callTool({ name: 'get_ms4x_repository', arguments: {} });
    assert.ok(!repo.isError, JSON.stringify(repo.content));
    assert.equal((await bien('identify_vehicle', { modo: 'simulacion' }, cliente)).origen, 'SIMULADO');
    assert.equal((await cliente.listResources()).resources.length, 3);
  } finally {
    await cliente.close();
  }
});

test('ningún trabajo llegó al cable salvo la sonda de tensión', () => {
  assert.ok(llamadasReales <= 2, 'llamadas reales: ' + llamadasReales);
});

test('motor: dice por qué no hay lectura y espera a que se libere el cable', async () => {
  const { crearMotor } = require('../src/motor.cjs');
  const leer = (respuestas) => {
    const motor = crearMotor({ env, runCatalog: async () => (respuestas.length > 1 ? respuestas.shift() : respuestas[0]) });
    return motor.accion({ modulo: 'motor', accion: 'identificar', modo: 'real' });
  };
  await assert.rejects(leer([{ exit: 6, error: 19 }]), /no responde/);
  await assert.rejects(leer([{ exit: 2 }]), /No se detecta el cable/);
  await assert.rejects(leer([{ exit: 3 }, { exit: 6, error: 19 }]), /no responde/);
});
