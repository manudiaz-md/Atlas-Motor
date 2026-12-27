'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {
  crearServicioAprendizaje,
  rutasAprendizaje,
} = require('../escritorio/aprendizaje-servicio.cjs');
const { crearHerramientas } = require('../ia/src/herramientas.cjs');
function entorno(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-origen-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mapas = {
    abrirSesion: () => ({ familia: 'MS43', propuestas: [] }),
    archivo: () => Buffer.from('demo'),
  };
  const aprendizaje = crearServicioAprendizaje({
    root,
    mapas,
    runGrupo: async () => {
      throw Error('Sin cable');
    },
  });
  const { id: coche } = aprendizaje.memoria.crearCoche({
    nombre: 'Ensayo',
    motor: 'M54',
    familia: 'MS43',
    cambio: 'manual',
    gasolina: 98,
  });
  aprendizaje.memoria.marcarPuesto({ coche, sesion: '2026-01-02 030405 MS43 ABCDEF' });
  const { grabacion } = aprendizaje.registro.importar({
    nombre: 'prueba.csv',
    texto: 'Time (s),RPM\n0,900\n1,1000\n2,1100',
  });
  const motor = {
    aprendizaje,
    mapas,
    codificacion: { modulos: () => [] },
    sesionCompleta: {
      progreso: () => ({ activa: true, pasos: [{}] }),
      cancelar: () => ({ activa: false, pasos: [] }),
    },
  };
  const solicitudes = [];
  const herramientas = crearHerramientas({
    motor,
    seguridad: {
      solicitar(s) {
        solicitudes.push(s);
        return { estado: 'pendiente', origen: 'APORTADO' };
      },
    },
    operaciones: { crear: () => ({ cancelada: () => false, progreso() {}, terminar() {} }) },
  });
  motor.listarModulos = () => [{ id: 'motor' }];
  motor.accion = async () => {
    throw Error('Sin respuesta');
  };
  const tool = (nombre) => herramientas.find((x) => x.name === nombre);
  return {
    solicitudes,
    root,
    aprendizaje,
    tool,
    pedido: { coche, grabacion, condiciones: { marcha: 3 } },
  };
}
test('B0.2b: la API no puede certificar un CSV', (t) => {
  const { aprendizaje, pedido } = entorno(t);
  assert.throws(
    () => rutasAprendizaje['/aprendizaje/prueba'](aprendizaje, { ...pedido, confirmadoReal: true }),
    /confirmación independiente/,
  );
  assert.equal(aprendizaje.memoria.abrir(pedido).pruebas.length, 0);
});
test('B0.2b: MCP no asciende un archivo y conserva el origen en análisis y guardado', async (t) => {
  const { aprendizaje, pedido, tool } = entorno(t);
  const guardar = tool('save_learning_run');
  await assert.rejects(
    guardar.run({ ...pedido, confirmadoReal: true }, { preparar: true }),
    /confirmación independiente/,
  );
  assert.equal(guardar.inputSchema.properties.confirmadoReal, undefined);
  assert.equal((await tool('analyze_drive_recording').run(pedido)).origen, 'APORTADO');
  const r = await guardar.run({ ...pedido, origen: 'REAL' }, { preparar: true });
  assert.equal(r.origen, 'APORTADO');
  assert.equal(r.cuenta, false);
  assert.equal(aprendizaje.memoria.bancoDatos(pedido).pruebas.length, 0);
});
test('B0.2b: sesión iniciada o inactiva sin respuesta no es una medición', (t) => {
  const { tool } = entorno(t);
  for (const name of ['get_full_session', 'cancel_full_session'])
    assert.equal(tool(name).run().origen, undefined);
});
test('B0.2b: editar el JSON no certifica una captura', (t) => {
  const { root, aprendizaje, pedido } = entorno(t);
  const pendiente = aprendizaje.prepararVerificacion(pedido);
  const ruta = path.join(root, 'Grabaciones', pedido.grabacion + '.json');
  const datos = JSON.parse(fs.readFileSync(ruta));
  fs.writeFileSync(
    ruta,
    JSON.stringify({ ...datos, origen: 'REAL', fuente: 'coche', familia: 'MS43' }),
  );
  assert.throws(() => pendiente.ejecutar(), /modificada|integridad/);
  assert.throws(() => aprendizaje.guardarPrueba(pedido), /modificada|integridad/);
});

test('B0.2b: solicitud pendiente y aprobación ajena al cliente conservan APORTADO', async (t) => {
  const { tool, pedido, solicitudes, aprendizaje } = entorno(t);
  const r = await tool('save_learning_run').run(
    { ...pedido, solicitarVerificacion: true },
    { preparar: true },
  );
  assert.equal(r.estado, 'pendiente');
  assert.equal(aprendizaje.memoria.abrir(pedido).pruebas.length, 0);
  const p = await solicitudes[0].ejecutar();
  assert.equal(p.origen, 'APORTADO');
  assert.equal(p.cuenta, false);
  assert.match(p.motivo, /verificado por el propietario/);
  assert.equal(p.captura.validacion.sha256, p.captura.sha256);
  assert.equal((await tool('scan_modules').run({}, {})).origen, undefined);
});
