'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { evaluarConexion } = require('../escritorio/primeros-pasos.cjs');
const find = (e, id) => evaluarConexion(e).pasos.find((x) => x.id === id);
test('el asistente separa cable ausente, puerto alternativo y controlador con error', () => {
  assert.match(find({ ftdi: [] }, 'cable').detalle, /No se detecta/);
  const other = find({ ftdi: [{ puerto: 'COM3', codigo: 0 }] }, 'cable');
  assert.match(other.detalle, /COM3/);
  assert.match(other.solucion, /Configurar cable/);
  assert.match(
    find({ ftdi: [{ puerto: 'COM1', codigo: 28 }] }, 'cable').solucion,
    /controlador FTDI/,
  );
});
test('contacto y respuesta sin datos no se anuncian como confirmados', () => {
  assert.equal(find({}, 'contacto').estado, 'pendiente');
  assert.match(find({ contacto: false }, 'contacto').solucion, /sin arrancar/);
  assert.match(find({ dme: 'sin-respuesta' }, 'dme').solucion, /tapa/);
  assert.equal(find({ dme: 'respuesta' }, 'dme').estado, 'ok');
  assert.match(find({ ediabasOK: false }, 'ediabas').detalle, /no está comprobado/);
  assert.match(find({ programasBmwAbiertos: true }, 'ediabas').solucion, /Cierra INPA/);
});
test('el asistente distingue DME y manual sin cambiar el límite de lectura', () => {
  for (const [origen, nombre] of [
    ['dme', 'DME'],
    ['manual', 'manual'],
  ]) {
    const baja = { tension: { valor: 12.1, origen } };
    const exacta = { tension: { valor: 12.2, origen } };
    assert.equal(evaluarConexion(baja).puedeLeer, false);
    assert.equal(evaluarConexion(exacta).puedeLeer, true);
    assert.match(find(exacta, 'tension').detalle, new RegExp('12,2 V · ' + nombre));
    assert.equal(find(baja, 'tension').solucion, '');
  }
  assert.equal(
    evaluarConexion({ tension: { valor: 13.8, origen: 'desconocida' } }).puedeLeer,
    false,
  );
});

test('la guía en pantalla y en el repositorio explica qué confirma el contacto', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['Primeros pasos.html', 'docs/primeros-pasos.md']) {
    const guide = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.ok(
      guide.includes(
        'Si la DME responde, el contacto está puesto. Si no responde, revisa la llave y el conector.',
      ),
    );
  }
});
