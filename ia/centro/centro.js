'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, texto, clase) => {
  const e = document.createElement(tag);
  if (texto !== undefined) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
};
async function api(ruta, datos = {}) {
  const r = await fetch('/centro/api/' + ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos),
  });
  const j = await r.json();
  if (!r.ok) {
    if (r.status === 401) acceso();
    throw Error(j.error);
  }
  return j;
}
const intentar = (fn) => async (ev) => {
  ev?.preventDefault();
  $('error').textContent = '';
  try {
    await fn(ev);
  } catch (e) {
    $('error').textContent = e.message;
  }
};
function tabla(filas, columnas) {
  if (!filas.length) return el('p', 'Sin datos.', 'nota');
  const t = el('table');
  const cab = t.insertRow();
  for (const [titulo] of columnas) cab.appendChild(el('th', titulo));
  for (const f of filas) {
    const tr = t.insertRow();
    for (const [, valor] of columnas) {
      const v = valor(f);
      const td = tr.insertCell();
      if (v instanceof Node) td.appendChild(v);
      else td.textContent = v ?? '';
    }
  }
  return t;
}
const pintadas = new Map();
// Pestañas arriba, opciones a la izquierda y una sola sección visible.
const secciones = [...document.querySelectorAll('#contenido > section')];
const ultima = new Map();
let abierta = secciones[0];
const avisos = new Map();
function boton(texto, activo, aviso, abrir) {
  const b = el('button', texto);
  b.type = 'button';
  if (activo) b.setAttribute('aria-current', 'true');
  if (aviso) b.append(el('span', aviso, 'contador'));
  b.onclick = abrir;
  return b;
}
function abrirSeccion(s) {
  abierta = s;
  ultima.set(s.dataset.tab, s);
  for (const x of secciones) x.hidden = x !== s;
  const tabs = [...new Set(secciones.map((x) => x.dataset.tab))];
  const suma = (lista) => lista.reduce((n, x) => n + (avisos.get(x.dataset.opcion) ?? 0), 0);
  $('pestanas').replaceChildren(
    ...tabs.map((t) => {
      const suyas = secciones.filter((x) => x.dataset.tab === t);
      return boton(t, t === s.dataset.tab, suma(suyas), () => abrirSeccion(ultima.get(t) ?? suyas[0]));
    }),
  );
  $('opciones').replaceChildren(
    ...secciones
      .filter((x) => x.dataset.tab === s.dataset.tab)
      .map((x) => boton(x.dataset.opcion, x === s, suma([x]), () => abrirSeccion(x))),
  );
}
function avisar(opcion, n) {
  if ((avisos.get(opcion) ?? 0) === n) return;
  avisos.set(opcion, n);
  abrirSeccion(abierta);
}
function pintarRemoto(r) {
  $('remotoEstado').textContent = r.direccion
    ? 'Activo. En la IA usa: ' + r.direccion + '/mcp · El túnel debe apuntar a http://127.0.0.1:' + r.puerto
    : 'Desactivado: TITÁN solo es accesible desde este equipo. Puerto para el túnel: ' + r.puerto;
  const clave = JSON.stringify(r.pendientes);
  if (pintadas.get('r') === clave) return;
  pintadas.set('r', clave);
  $('conexiones').replaceChildren(
    ...r.pendientes.map((p) => {
      const d = el('div', undefined, 'solicitud');
      d.append(el('strong', '«' + p.nombre + '» quiere conectarse'), el('div', 'Volverá a: ' + p.destino));
      const campo = (tipo, texto) => {
        const i = el('input');
        i.type = tipo;
        i.placeholder = texto;
        return i;
      };
      const casilla = (texto) => {
        const l = el('label'),
          i = campo('checkbox', '');
        l.append(i, ' ' + texto);
        return [l, i];
      };
      const codigo = campo('text', 'Código que muestra la IA'),
        pin = campo('password', 'PIN');
      const [l1, leer] = casilla('Puede leer el coche'),
        [l2, preparar] = casilla('Puede preparar cambios');
      const si = el('button', 'Conectar'),
        no = el('button', 'Rechazar', 'gris');
      const resolver = (aprobar) =>
        intentar(async () => {
          await api('remoto/resolver', { id: p.id, aprobar, clave: codigo.value, pin: pin.value, lecturaReal: leer.checked, preparar: preparar.checked });
          await refrescar();
        });
      si.onclick = resolver(true);
      no.onclick = resolver(false);
      d.append(codigo, pin, l1, l2, si, no);
      return d;
    }),
  );
}
function pintarSolicitudes(lista) {
  const caja = $('solicitudes');
  const clave = JSON.stringify(lista.map((s) => [s.id, s.estado]));
  if (pintadas.get('s') === clave) return;
  pintadas.set('s', clave);
  caja.replaceChildren();
  if (!lista.length) caja.appendChild(el('p', 'No hay solicitudes.', 'nota'));
  for (const s of lista.slice(0, 10)) {
    const d = el('div', undefined, 'solicitud');
    d.appendChild(el('strong', s.resumen + ' · ' + (s.modo === 'real' ? 'VEHÍCULO REAL' : 'SIMULACIÓN')));
    d.appendChild(el('div', 'Cliente: ' + s.cliente + ' · Destino: ' + s.destino + ' · ' + s.estado + (s.error ? ' · ' + s.error : '')));
    d.appendChild(el('div', 'Huella: ' + s.huella, 'nota'));
    if (s.estado === 'pendiente') {
      const pin = el('input');
      pin.type = 'password';
      pin.placeholder = 'PIN';
      const cargador = el('input');
      cargador.type = 'checkbox';
      const et = el('label');
      et.append(cargador, ' Hay cargador o fuente estabilizada conectada ');
      const si = el('button', 'Autorizar y ejecutar', 'peligro');
      const no = el('button', 'Rechazar', 'gris');
      const resolver = (aprobar) =>
        intentar(async () => {
          await api('autorizaciones/resolver', { id: s.id, huella: s.huella, aprobar, pin: pin.value, cargador: cargador.checked });
          await refrescar();
        });
      si.onclick = resolver(true);
      no.onclick = resolver(false);
      d.append(et, pin, si, no);
    }
    caja.appendChild(d);
  }
}
async function refrescar() {
  const e = await api('estado');
  pintarSolicitudes(e.solicitudes);
  avisar('Solicitudes', e.solicitudes.filter((s) => s.estado === 'pendiente').length);
  avisar('Desde Internet', e.remoto.pendientes.length);
  pintarRemoto(e.remoto);
  const dl = $('estado');
  dl.replaceChildren();
  for (const [k, v] of [
    ['API REST', e.api],
    ['MCP (HTTP)', e.mcpHttp + ' · ' + e.sesionesMcp + ' sesión(es)'],
    ['Dirección', e.direccion],
    ['Clientes vistos', e.conexiones.map((c) => c.nombre).join(', ') || 'ninguno'],
  ])
    dl.append(el('dt', k), el('dd', v));
  const real = e.operaciones.some((o) => o.estado === 'en_curso' && o.datos.modo === 'real');
  $('modo').textContent = real ? 'MODO REAL en curso' : 'Sin operaciones reales';
  $('modo').className = real ? 'mal' : 'ok';
  $('conexion').textContent =
    'stdio (Claude Desktop, Claude Code y compatibles):\n' +
    JSON.stringify({ mcpServers: { titan: { command: e.rutas.node, args: [e.rutas.stdio] } } }, null, 2) +
    '\n\nStreamable HTTP:\n' + e.direccion + '/mcp\nCabecera: Authorization: Bearer <token>';
  $('clientes').replaceChildren(
    tabla(e.clientes, [
      ['Nombre', (c) => c.nombre],
      ['Lee coche', (c) => (c.lecturaReal ? 'sí' : 'no')],
      ['Prepara', (c) => (c.preparar ? 'sí' : 'no')],
      ['Estado', (c) => {
        if (c.revocado) return 'revocado';
        const b = el('button', 'Revocar', 'gris');
        b.onclick = intentar(async () => {
          await api('clientes/revocar', { id: c.id });
          await refrescar();
        });
        return b;
      }],
    ]),
  );
  $('carpetas').replaceChildren(...e.carpetas.map((c) => el('li', c)));
  $('operaciones').replaceChildren(
    tabla(e.operaciones, [
      ['Tipo', (o) => o.tipo],
      ['Estado', (o) => o.estado],
      ['Inicio', (o) => new Date(o.inicio).toLocaleString('es-ES')],
      ['', (o) => {
        if (o.estado !== 'en_curso') return '';
        const b = el('button', 'Cancelar', 'gris');
        b.onclick = intentar(async () => api('operaciones/cancelar', { id: o.id }));
        return b;
      }],
    ]),
  );
  $('herramientas').replaceChildren(
    ...e.herramientas.map((h) => {
      const s = el('span', h.nombre, 'chip' + (h.disponible ? '' : ' no'));
      if (h.motivo) s.title = 'No disponible: ' + h.motivo;
      return s;
    }),
  );
  $('historial').replaceChildren(
    tabla(e.historial, [
      ['Fecha', (h) => new Date(h.fecha).toLocaleString('es-ES')],
      ['Evento', (h) => h.tipo + (h.nombre ? ': ' + h.nombre : '')],
      ['Cliente', (h) => h.cliente],
      ['Detalle', (h) => h.error ?? h.estado ?? ''],
    ]),
  );
}
let reloj;
async function acceso() {
  clearInterval(reloj);
  const a = await (await fetch('/centro/api/acceso')).json();
  $('acceso').hidden = a.sesion;
  $('panel').hidden = !a.sesion;
  $('pestanas').hidden = !a.sesion;
  $('accesoTexto').textContent = a.tienePin
    ? 'Introduce tu PIN para ver el centro de control.'
    : 'Primera vez: elige un PIN de 6 a 12 cifras. Se pedirá para autorizar cualquier cambio en el vehículo. No se lo des a la IA.';
  if (a.sesion) {
    await refrescar();
    reloj = setInterval(intentar(refrescar), 3000);
  }
}
$('formAcceso').onsubmit = intentar(async () => {
  await api('entrar', { pin: $('pin').value });
  $('pin').value = '';
  await acceso();
});
$('formCliente').onsubmit = intentar(async () => {
  const c = await api('clientes/crear', { nombre: $('nombre').value, lecturaReal: $('lecturaReal').checked, preparar: $('preparar').checked });
  $('token').hidden = false;
  $('token').textContent = 'Token de ' + c.nombre + ' (solo se muestra ahora):\n' + c.token;
  await refrescar();
});
$('formRemoto').onsubmit = intentar(async () => {
  await api('remoto', { url: $('remotoUrl').value.trim(), pin: $('remotoPin').value });
  $('remotoPin').value = '';
  await refrescar();
});
$('formTension').onsubmit = intentar(async () => {
  $('avisoTension').textContent = '';
  const valor = Number($('voltios').value);
  await api('tension', { valor });
  const hasta = new Date(Date.now() + 10 * 60 * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  $('avisoTension').textContent = 'Guardado: ' + String(valor).replace('.', ',') + ' V, válido hasta las ' + hasta + '. La IA ya puede leer.';
});
$('formCarpeta').onsubmit = intentar(async () => {
  await api('carpetas', { ruta: $('carpeta').value });
  await refrescar();
});
$('formPuerto').onsubmit = intentar(async () => {
  const r = await api('puerto', { puerto: $('puerto').value.toUpperCase().trim() });
  $('avisoPuerto').textContent = r.aviso;
});
$('comprobar').onclick = intentar(async () => {
  $('diagnostico').textContent = 'Comprobando…';
  const d = await api('diagnostico');
  const nombres = {
    controladorInstalado: 'Controlador instalado', cableDetectado: 'Cable detectado', puertoDisponible: 'Puerto disponible',
    ediabasOperativo: 'EDIABAS operativo', vehiculoConectado: 'Vehículo conectado', centralitaIdentificada: 'Centralita identificada',
    comunicacionRealValidada: 'Comunicación real validada',
  };
  $('diagnostico').replaceChildren(
    ...Object.entries(d.etapas).map(([k, v]) => el('div', (v ? '✔ ' : '✘ ') + nombres[k], v ? 'ok' : 'aviso')),
    ...d.problemas.map((p) => el('p', p.area + ': ' + p.causa + ' ' + p.solucion, p.gravedad === 'error' ? 'mal' : 'aviso')),
  );
});
$('detener').onclick = intentar(async () => {
  await api('detener');
  clearInterval(reloj);
  $('panel').hidden = true;
  $('pestanas').hidden = true;
  $('error').textContent = 'Servicio detenido.';
});
abrirSeccion(abierta);
intentar(acceso)();
