'use strict';
// Perfil MCP de solo lectura. La persona selecciona un directorio dedicado por coche.
const fs = require('node:fs');
const path = require('node:path');
const { createHash: crearHash } = require('node:crypto');
const { analizar, comparar } = require('../paginas/banco-analisis.js');
const { start } = require('./servidor-mcp.cjs');

const nombre =
  /^(T\d{4})-(C\d{3})-(ralenti|frio|crucero90|crucero120|aceleracion)-(95|98|100|E85|ND)-(circuito|rodillos|ND)-(demo|registro)\.csv$/;
const id = { type: 'string', pattern: '^T[0-9]{4}$', maxLength: 5 };
function tool(name, description, properties) {
  return {
    name,
    description,
    inputSchema: {
      type: 'object',
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  };
}
const contract = {
  instructions:
    'Lee registros seleccionados de un único vehículo. Separa simulaciones y observaciones. Una diferencia no demuestra causalidad. No modifiques el vehículo.',
  resources: [],
  tools: [
    tool('historial-tandas', 'Lista las tandas autorizadas de este vehículo por número.', {}),
    tool('resumen-tanda', 'Resume una tanda con métricas, ventana y avisos, sin muestras crudas.', {
      tanda: id,
    }),
    tool(
      'comparar-tandas',
      'Compara B menos A y explica qué revisar antes de repetir la medición.',
      { a: id, b: id },
    ),
  ],
};
function abrirBanco(dir) {
  if (!path.isAbsolute(dir) || !fs.lstatSync(dir).isDirectory())
    throw Error('Selecciona una carpeta local absoluta.');
  const raiz = fs.realpathSync(dir);
  function historial() {
    const lista = new Map();
    for (const e of fs.readdirSync(raiz, { withFileTypes: true })) {
      const m = nombre.exec(e.name);
      if (!m || !e.isFile()) continue;
      const [, tanda, configuracion, protocolo, combustible, entorno, origen] = m;
      if (lista.has(tanda)) throw Error('Número de tanda duplicado. Revisa el archivo local.');
      if (lista.size >= 300) throw Error('Separa el historial en carpetas de hasta 300 tandas.');
      lista.set(tanda, { tanda, configuracion, protocolo, combustible, entorno, origen });
    }
    return lista;
  }
  function leer(lista, clave) {
    const ficha = lista.get(clave);
    if (!ficha) throw Error('Tanda no disponible.');
    const { tanda, configuracion, protocolo, combustible, entorno, origen } = ficha;
    const file = path.join(
      raiz,
      [tanda, configuracion, protocolo, combustible, entorno, origen].join('-') + '.csv',
    );
    try {
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.nlink !== 1 || st.size > 1048576 || fs.realpathSync(file) !== file)
        throw Error();
      const csv = fs.readFileSync(file, 'utf8');
      const { serie, ...resumen } = analizar(csv, protocolo, {
        combustible: combustible === 'ND' ? null : combustible,
        entorno: entorno === 'ND' ? null : entorno,
      });
      const huella = crearHash('sha256').update(csv.replace(/\r\n/g, '\n').trim()).digest('hex');
      return { huella, datos: { tanda, configuracion, origen, ...resumen } };
    } catch {
      throw Error(
        'No se pudo analizar la tanda. Comprueba el formato de TITÁN, las unidades y el límite de 1 MiB.',
      );
    }
  }
  return async function invoke(method, { name, arguments: args }) {
    if (method !== 'tools/call') throw Error('Solo consultas.');
    const lista = historial();
    if (name === 'historial-tandas')
      return { tandas: [...lista.values()].sort((a, b) => a.tanda.localeCompare(b.tanda)) };
    if (name === 'resumen-tanda') return leer(lista, args.tanda).datos;
    if (name !== 'comparar-tandas') throw Error('Consulta desconocida.');
    const a = leer(lista, args.a),
      b = leer(lista, args.b);
    const resultado = comparar(a.datos, b.datos);
    const motivos = [];
    if (a.huella === b.huella) motivos.push('Se ha seleccionado el mismo registro dos veces.');
    if (a.datos.origen !== b.datos.origen) motivos.push('Se mezclan simulación y registro.');
    if (!a.datos.condiciones.entorno || !b.datos.condiciones.entorno)
      motivos.push('Falta declarar el entorno en ambas tandas o en una de ellas.');
    if (motivos.length || !resultado.comparables) {
      resultado.comparables = false;
      resultado.diferencias = {};
      resultado.avisos = [
        ...motivos,
        ...resultado.avisos.filter((x) => !x.startsWith('Las diferencias B')),
      ];
    }
    return {
      a: a.datos,
      b: b.datos,
      ...resultado,
      orden: 'B menos A',
      siguiente: resultado.comparables
        ? 'Repite el protocolo en condiciones equivalentes para comprobar la dispersión. Los códigos de configuración son declarados y no acreditan el BIN.'
        : 'Revisa los avisos y selecciona dos registros independientes con el mismo protocolo, entorno y combustible.',
    };
  };
}
if (require.main === module) {
  Promise.resolve()
    .then(() => start({ contract, invoke: abrirBanco(process.argv[2]) }))
    .catch(() => {
      process.stderr.write('No se pudo abrir TITÁN Tandas. Comprueba la carpeta del vehículo.\n');
      process.exitCode = 1;
    });
}
module.exports = { abrirBanco, contract };
