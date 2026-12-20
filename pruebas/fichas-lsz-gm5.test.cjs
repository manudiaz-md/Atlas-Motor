'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { sgbd } = require('../escritorio/config.cjs');
const inventario = require('../docs/fichas/inventario-ampliado.json');
const catalogo = require('../escritorio/catalogo-e46.json');

test('las cuatro fichas corresponden a sus huellas fijadas y solo documentan lecturas', () => {
  const instalador = fs.readFileSync(path.join(__dirname, '../instalador/TITAN.iss'), 'utf8');
  for (const [id, nombreGrupo, variantes] of [
    ['confort', 'd_zke_gm.grp', ['ZKE5', 'ZKE5_S12']],
    ['luces', 'd_00d0.grp', ['LSZ', 'LSZ_2']],
  ]) {
    assert.equal(catalogo.modulos[id].grupo.archivo, nombreGrupo);
    assert.match(sgbd.grupos[nombreGrupo], /^[A-F0-9]{64}$/);
    for (const variante of variantes) {
      const fichero = variante + '.json';
      const ficha = require('../docs/fichas/' + fichero);
      assert.equal(ficha.sgbd, variante);
      assert.equal(ficha.sha256, sgbd.variantes[variante]);
      assert.ok(inventario.fichasMetadatosVirtualesConfirmadas.includes(fichero));
      assert.ok(instalador.includes('\\docs\\fichas\\' + fichero + '"'));
      assert.deepEqual(
        ficha.trabajos.map((t) => t.nombre),
        ['IDENT', 'FS_LESEN'],
      );
      const [ident, averias] = ficha.trabajos;
      assert.deepEqual(ident.argumentos, []);
      assert.ok(ident.resultados.some((r) => r.nombre === 'ID_COD_INDEX'));
      if (id === 'confort') {
        assert.deepEqual(averias.argumentos, []);
        const varianteGm = ident.resultados.find((r) => r.nombre === 'ID_VARIANTE');
        for (const campo of ['ZKE5_LOW', 'ZKE5_HIGH', 'ZKE5_LOW_LIN', 'ZKE5_HIGH_LIN'])
          assert.match(varianteGm.comentario, new RegExp('\\b' + campo + '\\b'));
        for (const campo of ['F_LOESCHDATUM_KW', 'F_LOESCHDATUM_JAHR'])
          assert.ok(averias.resultados.some((r) => r.nombre === campo && r.tipo === 'int'));
      } else {
        assert.deepEqual(averias.argumentos, [
          { nombre: 'ALL_BLOCKS', tipo: 'string', comentario: '' },
        ]);
      }
    }
  }
});
