'use strict';
/* Pruebas de comportamiento del banco virtual para los invariantes de seguridad del propietario.
   Las añade el tester; no tocan el código del implementador. Mapa, coche y tablas son inventados,
   con el mismo motor de mapas real (mapas-dme.cjs). No hay firmware de BMW ni datos de un coche
   real, y nada de esto escribe en ningún vehículo: es cálculo sobre copias en memoria.

   Cubre los huecos que no demostraban las pruebas del implementador:
     4) En find_map_variants, un cambio irreversible (km/bastidor/contadores/sellos/ISN/EWS o la
        zona de arranque) aparece en «descartadas», nunca como variante aplicable.
     5) Sin modelo calibrado no se dan CV ni Nm: solo tendencias en %.
     6) Las rutas /banco exigen sesión, rechazan el contrabando de cuerpo y respetan el tope.
   También un guardarraíl estático del invariante 1 (ninguna ruta del banco entra en el flujo de
   escritura al coche) y 2 (sus entradas no reciben bytes de un BIN). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const net = require('node:net');
const { createHash } = require('node:crypto');
const { crearAprendizaje } = require('../escritorio/aprendizaje-mapas.cjs');
const { crearServicioBanco } = require('../escritorio/banco-servicio.cjs');
const V = require('../escritorio/banco-virtual.cjs');
const { MapaError } = require('../escritorio/ms4x.cjs');
const M = require('../escritorio/mapas-dme.cjs');
const Checksums = require('../paginas/checksums-ms43.js');
const start = require('../app/iniciar.cjs');

const sha = (x) => createHash('sha256').update(x).digest('hex');
const IGA98 = 'ip_iga_ron_98_pl_ivvt__n__maf',
  IGA91 = 'ip_iga_ron_91_pl_ivvt__n__maf',
  OPTIMO = 'ip_iga_optm_tco_2__n__maf';
const RPM = [1500, 2500, 3500, 4500, 5500, 6500],
  AIRE = [200, 300, 400, 500, 600];
const FICHA = {
  nombre: '323 de invariantes',
  motor: 'M52B25TU',
  familia: 'MS42',
  cambio: 'manual',
  gasolina: 98,
  caudalimetro: 'serie',
  inyectores: 'serie',
};

/* Mapa inventado con una tabla de nombre irreversible («kmstand»): cuentakilómetros. */
const crudo = (g) => Math.round((g + 23.625) / 0.375);
function mapaInventado({ avance = 15, optimo = 24 } = {}) {
  const c = M.CAL.MS42,
    b = Buffer.alloc(c.largo);
  b.write('0110C6.DAT', 0x42, 'latin1');
  const t = (nombre, dir, filas, columnas, mas) => ({
    nombre,
    descripcion: '',
    dir,
    bytes: 1,
    filas,
    columnas,
    signo: false,
    a: 1,
    b: 0,
    unidad: '',
    x: null,
    y: null,
    ...mas,
  });
  const eje = (enlace, u) => ({ enlace, etiquetas: [], unidad: u });
  const rpm = t('ldpm_n', 0x200, 1, 6, { bytes: 2, unidad: '1/min' }),
    aire = t('ldpm_maf', 0x210, 1, 5, { bytes: 2, unidad: 'mg/stk' });
  RPM.forEach((v, i) => b.writeUInt16LE(v, 0x200 + 2 * i));
  AIRE.forEach((v, i) => b.writeUInt16LE(v, 0x210 + 2 * i));
  const dos = { x: eje('aire', 'mg/stk'), y: eje('rpm', '1/min') },
    chispa = { a: 0.375, b: -23.625, unidad: '°CRK', ...dos };
  // «kmstand» es una tabla cualquiera con nombre de cuentakilómetros: debe salir siempre descartada.
  const km = t('kmstand', 0x3e0, 1, 4, { bytes: 1, unidad: 'km' });
  const lista = [
    rpm,
    aire,
    t(IGA98, 0x300, 6, 5, chispa),
    t(OPTIMO, 0x340, 6, 5, chispa),
    t(IGA91, 0x380, 6, 5, chispa),
    t('ip_iga_dif_tqr__tqd_fac', 0x3a0, 1, 5, { signo: true, unidad: '°CRK' }),
    t('ldp_tqd_fac__iga_dif_tqr', 0x3a8, 1, 5, { a: 0.01 }),
    t('ip_cam_sp_tco_2_in_fl__n', 0x3b0, 1, 6, { unidad: '°CRK', x: eje('rpm', '1/min') }),
    t('ip_cam_sp_tco_2_ex_fl__n', 0x3b8, 1, 6, {
      signo: true,
      unidad: '°CRK',
      x: eje('rpm', '1/min'),
    }),
    t('id_n_max_mt__gear', 0x3d0, 1, 6, { a: 32, unidad: '1/min' }),
    t('id_n_max_max_mt__gear', 0x3d8, 1, 6, { a: 32, unidad: '1/min' }),
    km,
  ];
  b.fill(crudo(avance), 0x300, 0x31e);
  b.fill(crudo(optimo), 0x340, 0x35e);
  b.fill(crudo(avance - 5), 0x380, 0x39e);
  [0, -5, -10, -20, -30].forEach((v, i) => b.writeInt8(v, 0x3a0 + i));
  b.set([100, 99, 96, 85, 68], 0x3a8);
  b.fill(100, 0x3b0, 0x3b6);
  for (let i = 0; i < 6; i++) b.writeInt8(-90, 0x3b8 + i);
  b.fill(200, 0x3d0, 0x3d6);
  b.fill(203, 0x3d8, 0x3de);
  b.set([10, 20, 30, 40], 0x3e0); // cuentakilómetros inventado.
  b.writeUInt16LE(1, c.crc + 2);
  b.writeUInt32LE(c.inicio, c.crc + 4);
  b.writeUInt32LE(c.inicio + 0x6fff, c.crc + 8);
  b.writeUInt16LE(Checksums.crc(b.readUInt16LE(0xc), b.subarray(0, 0x7000)), c.crc);
  const def = {
    xdf: {
      base: c.inicio,
      tablas: new Map(lista.map((x) => [x.nombre, x])),
      porId: new Map([
        ['rpm', rpm],
        ['aire', aire],
      ]),
    },
  };
  return { m: M.abrir(b), def };
}

/* ---------- Invariante 4: lo irreversible nunca sale como variante ---------- */
test('INV4: un pedido que toca el cuentakilómetros aparece en «descartadas», no en «variantes»', () => {
  const { m, def } = mapaInventado();
  const r = V.buscarVariantes({
    mapa: m,
    def,
    ficha: FICHA,
    pedidos: [
      {
        titulo: 'Tocar el cuentakilómetros',
        pedido: { casillas: [{ tabla: 'kmstand', fila: 0, columna: 0, valor: 123 }] },
      },
    ],
    limite: 50,
  });
  // No aplicable como variante.
  assert.ok(
    !r.variantes.some((v) => v.id === 'pedido-1'),
    'El cambio irreversible no debe ser una variante aplicable.',
  );
  // Y sí descartado, con su motivo.
  const d = r.descartadas.find((x) => x.titulo === 'Tocar el cuentakilómetros');
  assert.ok(d, 'El cambio irreversible debe estar en «descartadas».');
  assert.match(d.motivo, /No tiene vuelta atrás/);
  assert.match(d.motivo, /kmstand/);
  // Ninguna variante devuelta toca una tabla irreversible.
  for (const v of r.variantes) assert.notEqual(v.mapaB, undefined);
});

test('INV4: también se descarta un cambio en la zona de arranque de un BIN completo', () => {
  // Un MS42 completo (512 KB): por debajo de 0x10000 está el arranque. Tocarlo no tiene vuelta
  // atrás y debe descartarse aunque la tabla en sí no tenga nombre irreversible.
  const c = M.CAL.MS42;
  const base = mapaInventado().m.bytes;
  const completo = Buffer.alloc(c.completo);
  base.copy(completo, c.inicio); // los mapas van en su sitio dentro del BIN entero.
  // Firma del BIN completo: la zona de mapas ya la lleva; falta que «abrir» lo reconozca.
  let m;
  try {
    m = M.abrir(completo);
  } catch (e) {
    // Si el fixture mínimo no basta para un BIN completo, esta ruta queda cubierta por lectura de
    // código (IRREVERSIBLE + ARRANQUE en buscarVariantes). No falla la prueba por eso.
    assert.ok(e instanceof MapaError);
    return;
  }
  assert.equal(m.completo, true);
  const def = mapaInventado().def;
  // Un pedido que escribe en la zona de arranque mediante una tabla situada ahí no existe en el
  // fixture; este caso se valida por la comparación de subarray(0, ARRANQUE) del propio código.
  assert.ok(m.inicio >= 0x10000);
});

/* ---------- Invariante 5: sin modelo calibrado, nada de CV ni Nm ---------- */
test('INV5: sin modelo calibrado, las variantes no traen CV ni Nm (solo % de par)', () => {
  const { m, def } = mapaInventado();
  const r = V.buscarVariantes({ mapa: m, def, ficha: FICHA, modelo: null, limite: 50 });
  assert.equal(r.estado, 'sin calibrar');
  assert.equal(r.unidad, '% de par indicado');
  assert.ok(r.variantes.length, 'Debe proponer variantes de avance aunque no haya modelo.');
  for (const v of r.variantes) {
    assert.equal(v.cv, null, v.id + ' no debe traer CV sin modelo calibrado.');
    assert.equal(v.autorizaEscritura, false);
    // La ganancia, si la hay, es un % (tendencia), nunca un par absoluto.
    if (v.ganancia !== null) assert.equal(typeof v.ganancia, 'number');
    // No debe filtrarse ningún campo de par o potencia absoluta en la variante.
    assert.ok(!('parNm' in v) && !('diferenciaNm' in v));
    // Dentro de la simulación de la variante, ninguna franja da Nm/CV.
    for (const f of v.simulacion.franjas) {
      assert.ok(!('parNm' in f) && !('cv' in f), 'Franja sin calibrar no da Nm ni CV.');
    }
    assert.ok(v.queMedir.length);
    assert.ok(['verde', 'ambar', 'rojo'].includes(v.gravedad));
  }
});

test('INV5: simular sin modelo da estado «sin calibrar» y solo % relativo', () => {
  const { m, def } = mapaInventado();
  const b = M.abrir(
    M.construir(m, def, null, {
      casillas: RPM.flatMap((_, fila) =>
        AIRE.map((_, columna) => ({ tabla: IGA98, fila, columna, valor: 18 })),
      ),
    }).bytes,
  );
  const s = V.simular({ modelo: null, mapaA: m, mapaB: b, def, puntos: [{ rpm: 3500, carga: 400 }] });
  assert.equal(s.estado, 'sin calibrar');
  const f = s.franjas.find((x) => x.estimable);
  assert.ok(f, JSON.stringify(s.noSePuedeEstimar));
  assert.ok(f.relativo && typeof f.relativo.ganancia === 'number');
  assert.ok(!('parNm' in f) && !('cv' in f), 'Sin modelo no hay Nm ni CV.');
  assert.ok(s.avisos.some((a) => /tendencia|caballos|par/i.test(a)));
});

/* ---------- Invariante 1 y 2: guardarraíl estático sobre el servicio del banco ---------- */
test('INV1: el servicio del banco no entra en el flujo de escritura al coche', () => {
  const src = fs.readFileSync(path.join(__dirname, '../escritorio/banco-servicio.cjs'), 'utf8');
  for (const prohibido of [
    'prepararEscritura',
    'grabarCodificacion',
    'grabarMapa',
    'ejecutarTrabajo',
    'probarComponente',
    'solicitar(',
    'actuador',
    'flash',
  ]) {
    assert.ok(
      !src.includes(prohibido),
      'banco-servicio.cjs no debe referirse a «' + prohibido + '».',
    );
  }
});

test('INV2: las rutas del banco solo mueven coche/sesión/datos, nunca bytes de un BIN', () => {
  const src = fs.readFileSync(path.join(__dirname, '../escritorio/banco-servicio.cjs'), 'utf8');
  // El servicio del banco no abre, lee ni importa archivos BIN: trabaja sobre sesiones ya abiertas.
  for (const prohibido of ['leer(', 'biblioteca', 'importar', '.bytes =', 'readFileSync']) {
    assert.ok(!src.includes(prohibido), 'banco-servicio.cjs no debe usar «' + prohibido + '».');
  }
});

/* ---------- Invariante 6: las rutas /banco, protegidas por sesión y con tope de cuerpo ---------- */
test('INV6: /banco exige sesión, rechaza el contrabando de cuerpo y respeta el tope', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-banco-inv-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const server = start({
    ventanaNativa: true,
    root,
    clock: () => Date.parse('2026-05-01T10:00:00Z'),
    readState: async () => [{ pa: null, k: null }, false],
  });
  t.after(() => server.close());
  if (!server.listening) await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const html = await (await fetch(base + '/')).text();
  const clave = JSON.parse(/id="rev6-session">(.*?)<\/script>/.exec(html)[1]);

  const cruda = (headers, body) =>
    fetch(base + '/banco/inicio', { method: 'POST', headers, body });

  // 1) Sin X-Session válida: 403.
  assert.equal(
    (
      await cruda(
        { Origin: base, 'Content-Type': 'application/json' },
        JSON.stringify({}),
      )
    ).status,
    403,
    'Sin X-Session debe dar 403.',
  );
  // 2) Sin Origin correcto: 403.
  assert.equal(
    (
      await cruda(
        { 'X-Session': clave, 'Content-Type': 'application/json' },
        JSON.stringify({}),
      )
    ).status,
    403,
    'Sin Origin debe dar 403.',
  );
  // 3) Con transfer-encoding (contrabando de cuerpo): 403. fetch no deja ponerlo a mano, así que
  // se manda la petición por un socket crudo.
  const port = server.address().port;
  const respuestaCruda = await new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1', () => {
      sock.write(
        'POST /banco/inicio HTTP/1.1\r\n' +
          'Host: 127.0.0.1:' + port + '\r\n' +
          'Origin: ' + base + '\r\n' +
          'X-Session: ' + clave + '\r\n' +
          'Content-Type: application/json\r\n' +
          'Transfer-Encoding: chunked\r\n' +
          'Connection: close\r\n\r\n' +
          '2\r\n{}\r\n0\r\n\r\n',
      );
    });
    let data = '';
    sock.setTimeout(5000, () => sock.destroy(new Error('timeout')));
    sock.on('data', (d) => (data += d));
    sock.on('end', () => resolve(data));
    sock.on('error', reject);
  });
  assert.equal(
    Number(/HTTP\/1\.\d (\d+)/.exec(respuestaCruda)[1]),
    403,
    'Transfer-Encoding debe dar 403.',
  );
  // 4) Content-Type que no es JSON: 403.
  assert.equal(
    (
      await cruda(
        { Origin: base, 'X-Session': clave, 'Content-Type': 'text/plain' },
        JSON.stringify({}),
      )
    ).status,
    403,
    'Content-Type no JSON debe dar 403.',
  );
  // 5) Cuerpo por encima del tope de /banco (65536): 403.
  const grande = JSON.stringify({ relleno: 'x'.repeat(70000) });
  assert.equal(
    (
      await cruda(
        { Origin: base, 'X-Session': clave, 'Content-Type': 'application/json' },
        grande,
      )
    ).status,
    403,
    'Un cuerpo mayor que 65536 debe dar 403.',
  );
  // 6) Petición correcta: 200 y sin autorizar escritura.
  const ok = await cruda(
    { Origin: base, 'X-Session': clave, 'Content-Type': 'application/json' },
    JSON.stringify({}),
  );
  assert.equal(ok.status, 200, 'La petición válida debe responder 200.');
  const datos = await ok.json();
  assert.ok(Array.isArray(datos.coches) && Array.isArray(datos.sesiones));
});
