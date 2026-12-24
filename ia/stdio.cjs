'use strict';
// Entrada MCP por stdio: puente entre el cliente de IA y el servicio local de TITÁN.
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { crearServidorMcp } = require('./src/mcp.cjs');
const { asegurarServicio } = require('./src/cliente.cjs');

async function api(ruta, opciones = {}) {
  const { base, token } = await asegurarServicio();
  const r = await fetch(base + ruta, {
    ...opciones,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  });
  const datos = await r.json();
  if (!r.ok) throw Object.assign(Error(datos.error), { codigo: datos.codigo });
  return datos;
}

async function main() {
  const server = crearServidorMcp({
    listar: async () => (await api('/api/v1/tools')).tools,
    invocar: (nombre, args) =>
      api('/api/v1/tools/' + encodeURIComponent(nombre), {
        method: 'POST',
        body: JSON.stringify(args),
      }),
  });
  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  process.stderr.write('No se pudo iniciar el MCP de TITÁN: ' + e.message + '\n');
  process.exitCode = 1;
});
