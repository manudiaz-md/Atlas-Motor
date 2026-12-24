'use strict';
// Autodiagnóstico en consola. No sondea el vehículo.
const diagnostico = require('./src/diagnostico.cjs');

diagnostico
  .ejecutar()
  .then((d) => {
    console.log('TITÁN · Autodiagnóstico · ' + new Date(d.fecha).toLocaleString('es-ES'));
    console.log('Puerto configurado: ' + d.puerto + '\n');
    for (const [k, v] of Object.entries(d.etapas)) console.log((v ? '  [SI] ' : '  [NO] ') + k);
    console.log('\n' + d.notaEtapas + '\n');
    if (!d.problemas.length) console.log('No se han encontrado problemas.');
    for (const p of d.problemas)
      console.log('[' + p.gravedad.toUpperCase() + '] ' + p.area + ': ' + p.causa + '\n    Solución: ' + p.solucion);
    if (process.argv.includes('--json')) console.log(JSON.stringify(d, null, 2));
    process.exitCode = d.correcto ? 0 : 1;
  })
  .catch((e) => {
    console.error('No se pudo completar el autodiagnóstico: ' + e.message);
    process.exitCode = 2;
  });
