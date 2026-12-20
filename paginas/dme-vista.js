'use strict';
(() => {
  const $ = (x) => document.getElementById(x),
    api = globalThis.TitanDmeOEM,
    status = $('oem-estado');
  const fields = ['oem-hw', 'oem-zusb', 'oem-mercado', 'oem-json', 'oem-orden'];
  let demo = false;
  const mensajes = {
    manual:
      'La ficha aportada asocia el ZUSB leído a caja manual. No es autorización de escritura.',
    automatica:
      'La ficha aportada asocia el ZUSB leído a caja automática. Contrástalo con la orden FA/ZCS antes de decidir un cambio.',
    ambigua:
      'La ficha asocia los mismos datos a las dos cajas. No se puede determinar la variante.',
    'sin referencia': 'Falta una ficha BMW para hacer el contraste.',
    'sin coincidencia':
      'No coinciden a la vez hardware, ZUSB y mercado. No se puede determinar la variante.',
  };
  const check = () => {
    if (!api) return;
    try {
      const r = api.verificar(
        { hardware: $(fields[0]).value, zusb: $(fields[1]).value, mercado: $(fields[2]).value },
        $(fields[3]).value,
      );
      const raw = $(fields[4]).value.trim();
      const order = api.cruzarOrden(raw ? globalThis.TitanTrazasNCS.parsearOrden(raw) : null, r);
      const comparison = {
        coincide: 'La caja indicada en la orden coincide con la referencia aportada.',
        difiere:
          'La caja indicada en la orden difiere de la referencia aportada. No modifiques nada por este resultado.',
        indeterminada: 'No se puede determinar si ambas fuentes coinciden.',
      };
      const extra = order.formato
        ? ' Orden ' + order.formato + ': ' + comparison[order.estado]
        : ' Orden del coche no aportada.';
      status.textContent = (demo ? 'EJEMPLO FICTICIO. ' : '') + mensajes[r.estado] + extra;
    } catch (e) {
      status.textContent = (demo ? 'EJEMPLO FICTICIO. ' : '') + e.message;
    }
  };
  $('oem-leer').addEventListener('click', check);
  $('oem-ejemplo').addEventListener('click', () => {
    if (!api) return;
    demo = true;
    [
      $(fields[0]).value,
      $(fields[1]).value,
      $(fields[2]).value,
      $(fields[3]).value,
      $(fields[4]).value,
    ] = [
      '1000001',
      '1000011',
      'ZZ',
      api.ejemplo(),
      JSON.stringify(
        {
          formato: 'ZCS',
          modelo: 'E46 de ejemplo',
          caja: 'manual',
          opciones: { GETRIEBE: 'manuell' },
        },
        null,
        2,
      ),
    ];
    check();
  });
  $('oem-limpiar').addEventListener('click', () => {
    demo = false;
    for (const f of fields) $(f).value = '';
    status.textContent = 'Campos vacíos. No se guardaron datos.';
  });
  for (const f of fields)
    $(f).addEventListener('input', () => {
      status.textContent = demo
        ? 'Aún hay datos ficticios. Pulsa Limpiar antes de usar datos reales.'
        : 'Pulsa Contrastar referencias para actualizar.';
    });
  if (location.protocol === 'http:' && location.hostname === '127.0.0.1')
    $('oem-volver').hidden = false;
})();
