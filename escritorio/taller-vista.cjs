'use strict';
const data = require('./taller-niveles.json');
const columns = ['Módulo', 'Función', 'Nivel máximo propuesto', 'Estado', 'Requisito para avanzar'];
const row = (r) => [
  r.modulo,
  r.funcion,
  r.nivel === null ? 'Sin asignar' : String(r.nivel),
  r.estado,
  r.requisito,
];
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const statusTone = Object.freeze({
  Bloqueado: 'blocked',
  Pendiente: 'pending',
  'Por confirmar': 'unconfirmed',
});
function tableCell(value, index) {
  const tone =
    index === 3 && Object.hasOwn(statusTone, value)
      ? statusTone[value]
      : index === 2 && value === '4'
        ? 'blocked'
        : null;
  return tone
    ? '<span class="level-badge level-badge--' + tone + '">' + esc(value) + '</span>'
    : esc(value);
}
function html() {
  const levels = data.niveles
    .map(
      (r) =>
        '<li><strong>' +
        esc(r.nivel + ' · ' + r.nombre) +
        '</strong><span>' +
        esc(r.detalle) +
        '</span></li>',
    )
    .join('');
  const rows = data.funciones
    .map(
      (r) =>
        '<tr role="row">' +
        row(r)
          .map(
            (value, i) =>
              '<td role="cell"><span class="mobile-label" aria-hidden="true">' +
              esc(columns[i]) +
              '</span>' +
              tableCell(value, i) +
              '</td>',
          )
          .join('') +
        '</tr>',
    )
    .join('');
  return (
    '<ol class="levels" aria-label="Definición de niveles">' +
    levels +
    '</ol>' +
    '<table class="inventory" role="table" aria-label="Funciones inventariadas del E46"><thead role="rowgroup"><tr role="row">' +
    columns.map((c) => '<th scope="col" role="columnheader">' + esc(c) + '</th>').join('') +
    '</tr></thead>' +
    '<tbody role="rowgroup">' +
    rows +
    '</tbody></table>'
  );
}
function markdown() {
  const levels = data.niveles.map((r) => '- **' + r.nivel + ' · ' + r.nombre + '**. ' + r.detalle);
  const cells = (r) => r.map((s) => s.replaceAll('|', '\\|')).join(' | ');
  return [
    '# Taller por niveles · E46',
    '',
    'Propuesta de solo lectura para revisión. El nivel indica el límite propuesto, no habilita ningún trabajo. Inventario de referencia: [funciones E46](inventario-e46-rev5.md).',
    'Fuente única: [taller-niveles.json](../escritorio/taller-niveles.json). La vista y esta tabla se generan con esos datos.',
    '',
    '## Niveles',
    '',
    ...levels,
    '',
    '## Inventario',
    '',
    '| ' + cells(columns) + ' |',
    '| --- | --- | --- | --- | --- |',
    ...data.funciones.map((r) => '| ' + cells(row(r)) + ' |'),
    '',
  ].join('\n');
}
module.exports = { html, markdown };
