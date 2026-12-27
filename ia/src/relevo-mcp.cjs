'use strict';
// Adaptador aislado. No registra herramientas en el servicio de taller.
function servidorRelevo(cola, clienteVigente, permisos) {
  const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
  const {
    ListToolsRequestSchema,
    CallToolRequestSchema,
  } = require('@modelcontextprotocol/sdk/types.js');
  const acl = new Map(structuredClone([...permisos]));
  if (new Set([...acl.values()].map((x) => x.alias)).size !== acl.size)
    throw Error('Identidades ambiguas.');
  const actor = () => {
    const c = clienteVigente();
    if (!c || c.revocado || typeof c.id !== 'string' || !c.id || !acl.has(c.id))
      throw Error('Sin autorización.');
    return { ...acl.get(c.id), sujeto: c.id };
  };
  const server = new Server(
    { name: 'atlas-relevos', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );
  const id = { type: 'string', pattern: '^[a-z][a-z0-9-]{2,63}$' };
  const entrega = {
    type: 'object',
    additionalProperties: false,
    required: ['propuesta', 'pruebas', 'relevo'],
    properties: {
      propuesta: { type: 'array', items: { type: 'object' }, maxItems: 512 },
      pruebas: { type: 'array', items: { type: 'object' }, maxItems: 20 },
      relevo: { type: 'string', maxLength: 240 },
    },
  };
  const tools = Object.entries({
    list_tasks: 'Lista tareas asignadas. Con id devuelve el criterio y entradas autorizadas.',
    claim_task: 'Reclama en exclusiva una tarea libre.',
    submit_proposal:
      'Entrega una propuesta estructurada, pruebas declaradas y relevo. Nunca se ejecuta.',
    get_review: 'Consulta el estado y la decisión local.',
  }).map(([name, description]) => ({
    name,
    description,
    annotations: {
      readOnlyHint: ['list_tasks', 'get_review'].includes(name),
      destructiveHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: name === 'submit_proposal' ? { id, entrega } : { id },
      required:
        name === 'list_tasks' ? [] : name === 'submit_proposal' ? ['id', 'entrega'] : ['id'],
    },
  }));
  server.setRequestHandler(ListToolsRequestSchema, () => {
    actor();
    return { tools };
  });
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    try {
      const r = cola.operar(params.name, params.arguments ?? {}, actor());
      return { content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r };
    } catch {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Solicitud no autorizada, no válida o en conflicto.' }],
      };
    }
  });
  return server;
}
module.exports = { servidorRelevo };
