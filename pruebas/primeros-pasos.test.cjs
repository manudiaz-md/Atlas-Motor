'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { evaluarConexion, textoTension } = require('../escritorio/primeros-pasos.cjs');
const find = (e, id) => evaluarConexion(e).pasos.find((x) => x.id === id);
test('el asistente separa cable ausente, puerto alternativo y controlador con error', () => {
  assert.match(find({ ftdi: [] }, 'cable').detalle, /No se detecta/);
  const other = find({ ftdi: [{ puerto: 'COM3', codigo: 0 }] }, 'cable');
  assert.match(other.detalle, /COM3/);
  assert.match(other.solucion, /Preparar el cable/);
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
test('la tensión se muestra con su origen, pero no es un paso ni un requisito', () => {
  for (const [origen, nombre] of [
    ['dme', 'DME'],
    ['manual', 'manual'],
  ]) {
    const dato = { valor: 12.2, origen };
    assert.equal(textoTension(dato), '12,2 V · ' + nombre);
    assert.equal(find({ tension: dato }, 'tension'), undefined);
  }
  assert.equal(textoTension({ valor: 13.8, origen: 'desconocida' }), '');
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
