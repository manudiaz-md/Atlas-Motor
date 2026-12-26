'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('NCS Dummy está declarado como programa opcional sin invalidar la configuración', () => {
  // Si config.cjs cargara con error, lanzaría al requerirse: su carga ya valida el formato.
  const config = require('../escritorio/config.cjs');
  const dummy = config.bmw.programas.ncsdummy;
  assert.equal(dummy.ruta, 'C:\\NCS Dummy\\NcsDummy.exe');
  assert.match(dummy.sha256, /^[0-9A-F]{64}$/);
  // Las herramientas obligatorias siguen presentes: NCS Dummy se suma, no las sustituye.
  for (const id of ['inpa', 'ncs', 'winkfp', 'tool32', 'apiNet32'])
    assert.ok(config.bmw.programas[id], id);
});

test('el lanzador genérico reconoce NCS Dummy y su ausencia solo lo marca no disponible', () => {
  // estado consulta ruta y huella sin abrir ningún programa.
  const estado = require('../escritorio/utilidades.cjs');
  return estado('estado').then((mapa) => {
    for (const id of ['ncs', 'winkfp', 'tool32', 'ncsdummy'])
      assert.equal(typeof mapa[id], 'boolean', id);
    // Que falte el ejecutable es «no disponible» (false), nunca un fallo que rompa el estado.
    assert.ok(mapa.ncsdummy === true || mapa.ncsdummy === false);
  });
});

test('NCS Dummy se lanza por la misma ruta opcional que las demás, aparte del cable', () => {
  const servidor = read('app/iniciar.cjs');
  // Se despacha con el resto de herramientas, a través del lanzador que devuelve «no disponible» si falta.
  assert.match(servidor, /\['\/ncs', '\/winkfp', '\/tool32', '\/ncsdummy'\]\.includes\(req\.url\)/);
  // No se añade a las guardas del cable: es un visor sin conexión OBD.
  assert.doesNotMatch(read('escritorio/bridge.cjs'), /NcsDummy/i);
  assert.doesNotMatch(read('escritorio/ediabas-rev6.cjs'), /NcsDummy/i);
});

test('el autodiagnóstico trata NCS Dummy como opcional, no como dependencia obligatoria', () => {
  const diag = read('ia/src/diagnostico.cjs');
  // Se separa del resto de programas para que su ausencia no cuente como «No están instalados».
  assert.match(diag, /const \{ ncsdummy, \.\.\.obligatorios \} = programas;/);
  assert.match(diag, /Object\.entries\(obligatorios\)\.map/);
  assert.match(diag, /herramientasOpcionales/);
  // Ya no se busca en la ruta equivocada C:\NCSDUMMY.
  assert.doesNotMatch(diag, /C:\\\\NCSDUMMY/);
});
