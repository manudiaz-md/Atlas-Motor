'use strict';
// OAuth 2.1 (código + PKCE S256, registro dinámico) para IA remotas: ChatGPT, Claude y otras.
// El PIN nunca viaja por Internet: la conexión se aprueba en el Centro de control de este equipo.
const path = require('node:path');
const { randomBytes, randomInt, createHash } = require('node:crypto');
const { sha256, leerJson, escribirJson, fallar, ErrorTitan } = require('./base.cjs');

const ESPERA_MS = 10 * 60 * 1000;
const CODIGO_MS = 60 * 1000;
const ACCESO_MS = 60 * 60 * 1000;
const REFRESCO_MS = 30 * 24 * 60 * 60 * 1000;
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const azar = () => randomBytes(32).toString('hex');
const html = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function esLocal(u) {
  return u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname);
}
function validarDireccion(texto) {
  let u;
  try {
    u = new URL(texto);
  } catch {
    fallar('Dirección no válida.');
  }
  if (u.protocol !== 'https:' && !esLocal(u)) fallar('La dirección pública debe empezar por https://');
  if (u.pathname !== '/' || u.search || u.hash || u.username) fallar('Escribe solo la dirección, sin ruta.');
  return u.origin;
}
function redireccionValida(texto) {
  try {
    const u = new URL(texto);
    return (u.protocol === 'https:' || esLocal(u)) && !u.hash && !u.username;
  } catch {
    return false;
  }
}

function crearOauth(dirIa, { seguridad, registro, origenRelevos, clock = Date.now } = {}) {
  const fDatos = path.join(dirIa, 'oauth.json');
  const fPublico = path.join(dirIa, 'publico.json');
  const datos = () => leerJson(fDatos, { apps: {}, tokens: {} });
  const guardar = (d) => escribirJson(fDatos, d);
  const esperas = new Map();
  const codigos = new Map();
  const errorOauth = (codigo, texto, estado = 400) => {
    throw Object.assign(new ErrorTitan(texto, codigo, estado), { oauth: true });
  };

  const scope = origenRelevos ? 'relevos' : 'titan';
  const prefijo = origenRelevos ? '/relevos' : '';
  const direccion = origenRelevos ? () => origenRelevos() + prefijo : () => leerJson(fPublico, null)?.url ?? null;
  function definirDireccion(texto) {
    escribirJson(fPublico, { url: texto ? validarDireccion(texto) : null });
    registro?.anotar({ tipo: 'direccion_publica', estado: texto ? 'definida' : 'retirada' });
  }
  const recurso = () => direccion() + '/mcp';

  const metadatosRecurso = () => ({
    resource: recurso(),
    authorization_servers: [direccion()],
    scopes_supported: [scope],
    bearer_methods_supported: ['header'],
    resource_name: origenRelevos ? 'Relevos GM5' : 'TITÁN',
  });
  const metadatosServidor = () => ({
    issuer: direccion(),
    authorization_endpoint: direccion() + '/oauth/autorizar',
    token_endpoint: direccion() + '/oauth/token',
    registration_endpoint: direccion() + '/oauth/registrar',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [scope],
    authorization_response_iss_parameter_supported: true,
  });
  const reto = () =>
    'Bearer resource_metadata="' + (origenRelevos ? origenRelevos() : direccion()) + '/.well-known/oauth-protected-resource' + prefijo + '/mcp", scope="' + scope + '"';

  function registrar(b) {
    if (b?.scope != null && b.scope !== scope && b.scope !== '') errorOauth('invalid_scope', 'Ámbito no permitido.');
    const uris = b?.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || uris.length > 5 || !uris.every((u) => typeof u === 'string' && u.length < 500 && redireccionValida(u)))
      errorOauth('invalid_redirect_uri', 'Direcciones de retorno no válidas.');
    const d = datos();
    // Los registros que nadie aprobó caducan en un día.
    for (const [id, a] of Object.entries(d.apps)) if (!a.usada && clock() - a.creada > 864e5) delete d.apps[id];
    if (Object.keys(d.apps).length >= 100) errorOauth('temporarily_unavailable', 'Demasiados registros.', 429);
    const id = azar();
    const nombre = String(b.client_name ?? 'IA remota').replace(/[^\p{L}\d ._-]/gu, ' ').trim().slice(0, 50) || 'IA remota';
    d.apps[id] = { nombre, uris, creada: clock(), usada: false };
    guardar(d);
    return {
      client_id: id,
      client_id_issued_at: Math.floor(clock() / 1000),
      client_name: nombre,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope,
    };
  }

  function volver(e, extra) {
    const u = new URL(e.uri);
    for (const [k, v] of Object.entries({ ...extra, state: e.state, iss: direccion() })) if (v != null) u.searchParams.set(k, v);
    return u.href;
  }

  /* Devuelve { pagina } o { ir }. Sin cliente y retorno válidos nunca se redirige. */
  function autorizar(q) {
    if (q.getAll('scope').length > 1 || q.getAll('resource').length > 1 ||
        (q.get('scope') && q.get('scope') !== scope) ||
        (origenRelevos && (q.get('scope') !== scope || q.get('resource') !== recurso())))
      errorOauth('invalid_scope', 'Confirma el ámbito y el recurso exactos.');
    const app = datos().apps[q.get('client_id')];
    const uri = q.get('redirect_uri');
    if (!app || !app.uris.includes(uri)) errorOauth('invalid_request', 'Aplicación o dirección de retorno desconocida.');
    const e = { uri, state: q.get('state') };
    if (q.get('response_type') !== 'code') return { ir: volver(e, { error: 'unsupported_response_type' }) };
    if (q.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(q.get('code_challenge') ?? ''))
      return { ir: volver(e, { error: 'invalid_request', error_description: 'PKCE S256 obligatorio' }) };
    if (q.get('resource') && q.get('resource') !== recurso()) return { ir: volver(e, { error: 'invalid_target' }) };
    for (const [id, x] of esperas) if (clock() - x.creada > ESPERA_MS) esperas.delete(id);
    if (esperas.size >= 20) return { ir: volver(e, { error: 'temporarily_unavailable' }) };
    const id = azar();
    const clave = Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
    esperas.set(id, { ...e, id, clave, app: q.get('client_id'), nombre: app.nombre, reto: q.get('code_challenge'), creada: clock(), estado: 'pendiente' });
    registro?.anotar({ tipo: 'conexion_solicitada', cliente: app.nombre });
    return { ir: prefijo + '/oauth/espera?id=' + id };
  }

  function espera(id) {
    const e = esperas.get(id);
    if (!e || clock() - e.creada > ESPERA_MS) errorOauth('expired', 'La solicitud ha caducado. Vuelve a conectar desde la IA.', 410);
    if (e.estado === 'pendiente')
      return {
        pagina:
          '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="3"><title>Conectar con TITÁN</title>' +
          '<h1>Conectar «' + html(e.nombre) + '» con TITÁN</h1><p>En el PC de TITÁN, abre <b>Centro de control IA</b> y aprueba la conexión con este código:</p>' +
          (origenRelevos ? '<p>Solo autor de traducciones GM5.C05. Sin acceso al taller.</p>' : '') +
          '<h2>' + e.clave + '</h2><p>No escribas tu PIN en esta página ni en la IA. Esta ventana continuará sola.</p></html>',
      };
    esperas.delete(id);
    if (e.estado === 'rechazada') return { ir: volver(e, { error: 'access_denied' }) };
    const codigo = azar();
    codigos.set(sha256(codigo), { ...e, emitido: clock() });
    return { ir: volver(e, { code: codigo }) };
  }

  const pendientes = () =>
    [...esperas.values()]
      .filter((e) => e.estado === 'pendiente' && clock() - e.creada <= ESPERA_MS)
      .map((e) => ({ id: e.id, nombre: e.nombre, destino: new URL(e.uri).host, creada: new Date(e.creada).toISOString() }));

  /* Exige el PIN y el código que ve quien inició la conexión: evita aprobar la de otra persona. */
  function resolver({ id, aprobar, clave, pin, lecturaReal, preparar }) {
    const e = esperas.get(id);
    if (!e || e.estado !== 'pendiente' || clock() - e.creada > ESPERA_MS) fallar('La solicitud ya no está pendiente.', 'estado', 409);
    if (aprobar !== true) {
      e.estado = 'rechazada';
      return { ok: true };
    }
    seguridad.comprobarPin(pin);
    if (String(clave ?? '').toUpperCase().trim() !== e.clave) {
      e.estado = 'rechazada';
      fallar('El código no coincide. Conexión rechazada: empieza de nuevo desde la IA.', 'clave', 403);
    }
    const c = seguridad.crearCliente(e.nombre, { lecturaReal: lecturaReal === true, preparar: preparar === true });
    Object.assign(e, { estado: 'aprobada', cliente: c.id });
    const d = datos();
    if (d.apps[e.app]) d.apps[e.app].usada = true;
    guardar(d);
    return { ok: true };
  }

  function emitir(d, cliente, app) {
    const acceso = azar(),
      refresco = azar();
    d.tokens[sha256(acceso)] = { tipo: 'acceso', cliente, app, caduca: clock() + ACCESO_MS };
    d.tokens[sha256(refresco)] = { tipo: 'refresco', cliente, app, caduca: clock() + REFRESCO_MS };
    for (const [h, t] of Object.entries(d.tokens)) if (t.caduca < clock()) delete d.tokens[h];
    guardar(d);
    return { access_token: acceso, token_type: 'Bearer', expires_in: ACCESO_MS / 1000, refresh_token: refresco, scope };
  }
  const vigente = (id) => seguridad.listarClientes().find((c) => c.id === id && !c.revocado) ?? null;

  function token(p) {
    if (p.get('resource') && p.get('resource') !== recurso()) errorOauth('invalid_target', 'Recurso desconocido.');
    if (p.getAll('resource').length > 1 || p.getAll('scope').length > 1 ||
        (p.has('scope') && p.get('scope') !== scope)) errorOauth('invalid_scope', 'Ámbito no permitido.');
    const d = datos();
    if (p.get('grant_type') === 'authorization_code') {
      const h = sha256(p.get('code') ?? '');
      const c = codigos.get(h);
      if (!c) errorOauth('invalid_grant', 'Código no válido.');
      if (c.canjeado) {
        if (vigente(c.cliente)) seguridad.revocar(c.cliente);
        errorOauth('invalid_grant', 'Código ya utilizado. Conexión revocada.');
      }
      const prueba = createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url');
      if (clock() - c.emitido > CODIGO_MS || c.app !== p.get('client_id') || c.uri !== p.get('redirect_uri') || prueba !== c.reto || !vigente(c.cliente))
        errorOauth('invalid_grant', 'Código no válido.');
      c.canjeado = true;
      return emitir(d, c.cliente, c.app);
    }
    if (p.get('grant_type') === 'refresh_token') {
      const t = d.tokens[sha256(p.get('refresh_token') ?? '')];
      if (!t || t.tipo !== 'refresco' || t.caduca < clock() || t.app !== p.get('client_id') || !vigente(t.cliente))
        errorOauth('invalid_grant', 'Renovación no válida.');
      if (t.usado) {
        // Un token de renovación repetido indica una copia robada.
        seguridad.revocar(t.cliente);
        errorOauth('invalid_grant', 'Renovación repetida. Conexión revocada.');
      }
      t.usado = true;
      return emitir(d, t.cliente, t.app);
    }
    return errorOauth('unsupported_grant_type', 'Tipo de concesión no admitido.');
  }

  function autenticar(cabecera) {
    const valor = /^Bearer ([0-9a-f]{64})$/i.exec(cabecera ?? '')?.[1];
    const t = valor && datos().tokens[sha256(valor)];
    return t && t.tipo === 'acceso' && t.caduca >= clock() ? vigente(t.cliente) : null;
  }

  return { direccion, definirDireccion, metadatosRecurso, metadatosServidor, reto, registrar, autorizar, espera, pendientes, resolver, token, autenticar };
}

module.exports = { crearOauth };
