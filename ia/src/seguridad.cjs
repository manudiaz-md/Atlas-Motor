'use strict';
// Clientes autorizados, PIN del propietario y solicitudes de autorización de operaciones físicas.
// Ninguna herramienta MCP ni ruta de la API con token de cliente puede aprobar una solicitud.
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const { sha256, leerJson, escribirJson, asegurar, fallar } = require('./base.cjs');

const CADUCIDAD_MS = 10 * 60 * 1000;

function crearSeguridad(dirIa, { clock = Date.now, registro } = {}) {
  asegurar(dirIa);
  const fClientes = path.join(dirIa, 'clientes.json');
  const fPin = path.join(dirIa, 'propietario.json');
  const fLocal = path.join(dirIa, 'token-local');
  const solicitudes = new Map();
  let fallosPin = 0,
    bloqueos = 0,
    bloqueadoHasta = 0;

  const clientes = () => leerJson(fClientes, []);

  function crearCliente(nombre, { lecturaReal = true, preparar = true } = {}) {
    if (typeof nombre !== 'string' || !/^[\p{L}\d ._-]{1,60}$/u.test(nombre))
      fallar('Nombre de cliente no válido.');
    const token = randomBytes(32).toString('hex');
    const c = {
      id: randomUUID(),
      nombre,
      huella: sha256(token),
      creado: new Date(clock()).toISOString(),
      lecturaReal: lecturaReal === true,
      preparar: preparar === true,
    };
    escribirJson(fClientes, [...clientes(), c]);
    registro?.anotar({ tipo: 'cliente_creado', cliente: nombre });
    return { id: c.id, nombre, token };
  }

  /* Token para el puente stdio del mismo usuario de Windows. */
  function tokenLocal() {
    try {
      const t = fs.readFileSync(fLocal, 'utf8').trim();
      if (autenticar(t)) return t;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const { token } = crearCliente('Cliente local stdio');
    fs.writeFileSync(fLocal, token, { mode: 0o600 });
    return token;
  }

  function autenticar(token) {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
    const h = Buffer.from(sha256(token));
    return (
      clientes().find((c) => !c.revocado && timingSafeEqual(Buffer.from(c.huella), h)) ?? null
    );
  }

  function revocar(id) {
    const todos = clientes();
    const c = todos.find((x) => x.id === id);
    if (!c) fallar('Cliente desconocido.', 'no_encontrado', 404);
    c.revocado = new Date(clock()).toISOString();
    escribirJson(fClientes, todos);
    registro?.anotar({ tipo: 'cliente_revocado', cliente: c.nombre });
  }

  const listarClientes = () => clientes().map(({ huella, ...c }) => c);

  const tienePin = () => leerJson(fPin, null) !== null;

  function definirPin(pin) {
    if (tienePin()) fallar('El PIN ya está definido.', 'pin', 409);
    guardarPin(pin);
  }

  function guardarPin(pin) {
    if (typeof pin !== 'string' || !/^\d{4}$/.test(pin))
      fallar('El PIN debe tener 4 cifras.', 'pin');
    const sal = randomBytes(16);
    escribirJson(fPin, {
      sal: sal.toString('hex'),
      clave: scryptSync(pin, sal, 32).toString('hex'),
    });
    registro?.anotar({ tipo: 'pin_definido' });
  }

  function comprobarPin(pin) {
    const p = leerJson(fPin, null);
    if (!p) fallar('Define primero el PIN del propietario en el Centro de control IA.', 'pin', 409);
    if (clock() < bloqueadoHasta) fallar('Demasiados intentos. Espera unos minutos y vuelve a probar.', 'pin', 429);
    const ok =
      typeof pin === 'string' &&
      timingSafeEqual(
        scryptSync(pin, Buffer.from(p.sal, 'hex'), 32),
        Buffer.from(p.clave, 'hex'),
      );
    if (!ok) {
      if (++fallosPin >= 5) {
        // Con 4 cifras, cada bloqueo dura el doble que el anterior.
        bloqueadoHasta = clock() + 60000 * 2 ** Math.min(bloqueos++, 10);
        fallosPin = 0;
      }
      registro?.anotar({ tipo: 'pin_rechazado' });
      fallar('PIN incorrecto.', 'pin', 403);
    }
    fallosPin = bloqueos = 0;
  }

  function cambiarPin(actual, nuevo) {
    comprobarPin(actual);
    guardarPin(nuevo);
  }

  /* La autorización queda ligada a módulo, operación, destino y huella del contenido preparado. */
  function solicitar({ cliente, operacion, modulo, destino, modo, resumen, contenido, ejecutar }) {
    const s = {
      id: randomUUID(),
      cliente,
      operacion,
      modulo,
      destino,
      modo,
      resumen,
      huella: sha256(JSON.stringify({ operacion, modulo, destino, modo, contenido })),
      creada: clock(),
      estado: 'pendiente',
      ejecutar,
    };
    solicitudes.set(s.id, s);
    registro?.anotar({ tipo: 'autorizacion_solicitada', id: s.id, operacion, modulo, cliente });
    return publica(s);
  }

  function caducar(s) {
    if (s.estado === 'pendiente' && clock() - s.creada > CADUCIDAD_MS) s.estado = 'caducada';
    return s;
  }
  const publica = ({ ejecutar, ...s }) => ({
    origen: s.modo === 'aportado' ? 'APORTADO' : s.modo === 'real' ? 'REAL' : 'SIMULADO',
    ...s,
    creada: new Date(s.creada).toISOString(),
    caduca: new Date(s.creada + CADUCIDAD_MS).toISOString(),
  });
  const listarSolicitudes = () => [...solicitudes.values()].map(caducar).map(publica);
  function solicitud(id) {
    const s = solicitudes.get(id);
    return s ? publica(caducar(s)) : null;
  }

  async function resolver(id, { pin, aprobar, huella }) {
    const s = solicitudes.get(id);
    if (!s) fallar('Solicitud desconocida.', 'no_encontrado', 404);
    if (caducar(s).estado !== 'pendiente') fallar('La solicitud ya no está pendiente.', 'estado', 409);
    comprobarPin(pin);
    if (s.estado !== 'pendiente') fallar('La solicitud ya no está pendiente.', 'estado', 409);
    if (!aprobar) {
      s.estado = 'rechazada';
      registro?.anotar({ tipo: 'autorizacion_rechazada', id });
      return publica(s);
    }
    if (huella !== s.huella) fallar('La solicitud mostrada no coincide.', 'huella', 409);
    s.estado = 'ejecutando';
    registro?.anotar({ tipo: 'autorizacion_aprobada', id, huella });
    try {
      s.resultado = await s.ejecutar();
      s.estado = 'ejecutada';
    } catch (e) {
      s.estado = 'fallida';
      s.error = e.message;
    }
    registro?.anotar({ tipo: s.modo === 'aportado' ? 'verificacion_archivo' : 'operacion_fisica', id, estado: s.estado, error: s.error });
    return publica(s);
  }

  return {
    crearCliente,
    tokenLocal,
    autenticar,
    revocar,
    listarClientes,
    tienePin,
    definirPin,
    comprobarPin,
    cambiarPin,
    solicitar,
    solicitud,
    listarSolicitudes,
    resolver,
  };
}

module.exports = { crearSeguridad };
