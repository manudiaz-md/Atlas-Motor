'use strict';
const modulos = ['motor', 'cuadro', 'dsc', 'clima', 'luces', 'confort', 'airbag', 'ews'];
const accion = {
  type: 'string',
  enum: ['borrado-averias', 'servicio', 'adaptacion', 'codificacion', 'actuador', 'vuelta-atras'],
};
const modulo = { type: 'string', enum: modulos };
const id = { type: 'string', pattern: '^[a-zA-Z0-9-]{8,80}$' };
const sha = { type: 'string', pattern: '^[A-Fa-f0-9]{64}$' };
const schema = (properties = {}, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const t = (name, description, inputSchema = schema(), propuesta = false) => ({
  name,
  description,
  inputSchema,
  annotations: { readOnlyHint: !propuesta, destructiveHint: false, openWorldHint: false },
});
const tools = [
  t(
    'comprobar-instalacion',
    'Resumen local de instalación, sin instalar, arrancar herramientas ni leer el coche.',
  ),
  t(
    'informe-vehiculo',
    'Resumen del vehículo simulado o de evidencia ya aportada; no ejecuta diagnósticos físicos.',
  ),
  t('estado-conexion', 'Estado local del agente. En esta fase las lecturas son simuladas.'),
  t('identificar-modulo', 'Identificación simulada y copia de la sesión.', schema({ modulo })),
  t('leer-averias', 'Lee averías simuladas; nunca borra.', schema({ modulo })),
  t('datos-en-vivo', 'Una muestra simulada, sin iniciar ningún registro.', schema({ modulo })),
  t(
    'listar-copias',
    'Lista huellas e identificadores de copias de la sesión, no sus datos brutos.',
  ),
  t(
    'comparar-copias',
    'Compara metadatos de dos copias de la sesión.',
    schema({ primera: id, segunda: id }),
  ),
  t(
    'analizar-prueba-banco',
    'Analiza CSV de telemetría y devuelve métricas, sin muestras crudas.',
    schema({
      csv: { type: 'string', minLength: 2, maxLength: 48000 },
      protocolo: {
        type: 'string',
        enum: ['ralenti', 'crucero90', 'crucero120', 'aceleracion', 'frio'],
      },
    }),
  ),
  t('historial-coche', 'Resumen de esta sesión simulada, sin bastidor.'),
  t(
    'explicar-averia',
    'Explicación orientativa de un término incluido en el glosario.',
    schema({ termino: { type: 'string', minLength: 1, maxLength: 100 } }),
  ),
  t(
    'leer-mapa',
    'Consulta una tabla ficticia; nunca abre un BIN físico.',
    schema({
      tabla: {
        type: 'string',
        enum: ['avance-demo', 'mezcla-demo', 'regimen-demo', 'temperatura-demo', 'picado-demo'],
      },
    }),
  ),
  t(
    'comparar-bin',
    'Compara solo dos huellas SHA-256 aportadas; no abre imágenes BIN.',
    schema({ primera: sha, segunda: sha }),
  ),
  ...['borrado-averias', 'servicio', 'adaptacion', 'codificacion'].map((x) =>
    t(
      'preparar-' + x,
      'Crea una propuesta simulada para revisar riesgos en TITÁN.',
      schema({ modulo }),
      true,
    ),
  ),
  t(
    'preparar-bin',
    'Valida únicamente valores sintéticos; no produce un BIN grabable ni ejecuta firmware.',
    schema({
      tabla: {
        type: 'string',
        enum: ['avance-demo', 'mezcla-demo', 'regimen-demo', 'temperatura-demo', 'picado-demo'],
      },
      valores: { type: 'array', minItems: 1, maxItems: 64, items: { type: 'number' } },
    }),
    true,
  ),
  t(
    'preparar-plan',
    'Crea pasos simulados y ordenados pendientes de revisión local.',
    schema({
      pasos: {
        type: 'array',
        minItems: 1,
        maxItems: 8,
        items: schema({ tipo: accion, modulo, version: id }, ['tipo', 'modulo']),
      },
    }),
    true,
  ),
  t(
    'simular-plan-guardado',
    'Revisa una propuesta contra la captura simulada ya cargada, sin ejecutar ni aprobar.',
    schema({ id }),
  ),
  t(
    'estado-operacion',
    'Consulta el estado de una propuesta. No aprueba ni ejecuta.',
    schema({ id }),
  ),
];
const resources = [
  ['catalogo', 'Catálogo E46 vigente'],
  ['fichas', 'Fichas publicadas y pendientes'],
  ['glosario', 'Glosario técnico en español'],
  ['expediente', 'Ficha sin matrícula ni bastidor'],
  ['copias', 'Huellas de copias de sesión'],
  ['bin', 'Estado de evidencia de firmware, sin bytes'],
  ['banco', 'Último resumen de banco de sesión'],
].map(([id, name]) => ({ name, uri: 'titan://' + id, mimeType: 'application/json' }));
const chatTools = ['estado-conexion', 'leer-averias', 'explicar-averia'];
const chatResources = ['titan://catalogo', 'titan://glosario'];
const instructions =
  'TITÁN es el asistente de taller local para un BMW 330Ci E46 2001 con motor M54B30 y DME Siemens MS43, convertido a manual. Las respuestas de esta fase son simuladas. Explica en español el trabajo, sus riesgos, la vuelta atrás y la evidencia. No afirmes que una simulación se probó en coche. Claude puede proponer, pero solo el usuario puede aprobar localmente en TITÁN con PIN. Nunca pidas ni recibas el PIN, ni accedas al cable o a un BIN real. No ordenes escrituras ni inventes parámetros.';

const toolsABC = [
  t(
    'salud-motor',
    'Tendencias agregadas entre capturas de reproducción; canales ausentes se indican.',
  ),
  t('versiones', 'Referencias y huellas de variantes de la sesión, sin archivos BIN.'),
  t(
    'anotar-expediente',
    'Guarda una observación IA en el expediente local, nunca en el vehículo.',
    schema({ modulo, nota: { type: 'string', minLength: 1, maxLength: 320 } }),
    true,
  ),
  t(
    'proponer-prueba',
    'Crea una petición de diagnóstico para revisar en TITÁN. Actuadores requieren un plan con PIN.',
    schema({
      modulo,
      tipo: { type: 'string', enum: ['valor-vivo', 'comprobacion', 'actuador'] },
      pregunta: { type: 'string', minLength: 1, maxLength: 320 },
    }),
    true,
  ),
  t(
    'registrar-resultado',
    'Registra la interpretación IA de una respuesta humana ya recibida. No suplanta al técnico.',
    schema({
      id,
      evaluacion: { type: 'string', enum: ['confirmado', 'descartado', 'inconcluso'] },
    }),
    true,
  ),
  t(
    'preparar-actuador',
    'Crea una propuesta de actuador ficticia y pendiente.',
    schema({ modulo }),
    true,
  ),
  t(
    'preparar-vuelta-atras',
    'Propone la vuelta a una versión simulada mostrada por versiones.',
    schema({ modulo, version: id }),
    true,
  ),
];
tools.push(...toolsABC);
resources.push(
  ...[
    ['virtual', 'Estado y procedencia del coche virtual'],
    ['versiones', 'Versiones y huellas, sin datos de firmware'],
  ].map(([id, name]) => ({ name, uri: 'titan://' + id, mimeType: 'application/json' })),
);
const prompts = [
  {
    name: 'diagnosticar-averia',
    title: 'Diagnosticar una avería',
    description: 'Revisar evidencia y pedir una comprobación antes de concluir.',
    arguments: [],
    texto:
      'Trabaja en simulación. Lee averías y señales disponibles; separa observaciones, hipótesis y datos que faltan. Propón una comprobación acotada con el riesgo y espera la respuesta de la persona en TITÁN. Si implica un actuador, espera aprobación con PIN en TITÁN. No solicites el PIN ni atribuyas a la persona una respuesta que no haya dado.',
  },
];

prompts.push(
  ...[
    {
      name: 'plan-conversion-manual',
      title: 'Plan de conversión a manual',
      description:
        'Contrasta la configuración original y la conversión para proponer una revisión reversible, solo simulada.',
      arguments: [],
      texto:
        'Trabaja en simulación o reproducción local, sin acceso físico al coche. Sigue este orden: lee la evidencia, comprueba los datos, propone el siguiente paso y explica el riesgo y la vuelta atrás o por qué no está demostrada.\n\n1. Lee el expediente disponible, averías, identificaciones, versiones, catálogo y fichas. Distingue la orden de fabricación original, la conversión declarada y lo efectivamente observado. Si falta la orden FA/ZCS o su procedencia comprobada, déjala pendiente; no la reconstruyas por inferencia.\n\n2. Compara antes y después en motor, DSC, cuadro y otros módulos solo si hay evidencia. Separa un ajuste de codificación de una posible diferencia de software; no afirmes que la DME es de automático o de manual sin referencia verificable. No des instrucciones de flasheo, no intervengas en el inmovilizador EWS y no solicites datos de llaves.\n\n3. Devuelve una tabla con evidencia, cambios simulados que se proponen, comprobaciones previas y posteriores y datos pendientes. Si la comprobación de codificación original no concuerda o no hay copia verificada de la sesión, marca el intento como bloqueado y explica por qué.\n\nDeja cualquier cambio como propuesta, sin ejecutarlo. Si requiere aprobación, detente y espera la decisión humana en el panel local de TITÁN con PIN; no pidas ni recibas el PIN por conversación. No afirmes que una simulación verifica un coche real.',
    },
    {
      name: 'codificar-gm5-y-luces',
      title: 'Codificar GM5 y luces',
      description:
        'Compara las variantes de los módulos cambiados y prepara un plan de codificación revisable, sin escribir.',
      arguments: [],
      texto:
        'Trabaja en simulación o reproducción local, sin acceso físico al coche. Sigue este orden: lee la evidencia, comprueba los datos, propone el siguiente paso y explica el riesgo y la vuelta atrás o por qué no está demostrada.\n\n1. Lee el expediente, el catálogo, las identificaciones y las copias ya disponibles. Comprueba qué GM5/ZKE5 y qué módulo de luces LSZ/ALSZ constan y su procedencia. No trates LCM, LSZ y ALSZ como intercambiables ni supongas variantes por su etiqueta comercial.\n\n2. Contrasta la orden FA/ZCS verificada del coche, fichas de variante y codificación original que se pueda comparar sin escritura. Muestra las diferencias funcionales observables y los datos que faltan; no copies la configuración del vehículo donante ni inventes parámetros.\n\n3. Prepara, solo cuando haya evidencia, una propuesta simulada separada por módulo. Sin identificación exacta, coincidencia de referencia y copia verificada de la sesión, indica «bloqueado». Conserva intactos inmovilizador, sistemas de seguridad y datos del coche.\n\nDeja cualquier cambio como propuesta, sin ejecutarlo. Si requiere aprobación, detente y espera la decisión humana en el panel local de TITÁN con PIN; no pidas ni recibas el PIN por conversación. No afirmes que una simulación verifica un coche real.',
    },
    {
      name: 'mejorar-consumo',
      title: 'Mejorar consumo',
      description:
        'Compara evidencia de consumo y propone comprobaciones de mantenimiento, no cambios de mapas.',
      arguments: [],
      texto:
        'Trabaja en simulación o reproducción local, sin acceso físico al coche. Sigue este orden: lee la evidencia, comprueba los datos, propone el siguiente paso y explica el riesgo y la vuelta atrás o por qué no está demostrada.\n\n1. Lee averías, salud de motor, historial y resultados ya guardados. Separa observaciones de hipótesis. Revisa si constan temperatura, correcciones de mezcla, condiciones de grabación, mantenimiento y combustible; marca cualquier dato ausente.\n\n2. Compara únicamente registros del mismo protocolo con condiciones equivalentes de combustible, entorno y temperatura, y di si faltan muestras o evidencia del consumo real. Analiza registros existentes o simulados; no indiques pruebas dinámicas en vía pública. Si hace falta carga elevada, solo en circuito o banco de rodillos y por personal competente.\n\n3. Prioriza comprobaciones de mantenimiento y causas plausibles con una forma de confirmar o descartar cada hipótesis. No prometas ahorros ni propongas parámetros de mapas, cambios de emisiones o desactivación de protecciones.\n\nDeja cualquier cambio como propuesta, sin ejecutarlo. Si requiere aprobación, detente y espera la decisión humana en el panel local de TITÁN con PIN; no pidas ni recibas el PIN por conversación. No afirmes que una simulación verifica un coche real.',
    },
    {
      name: 'preparar-circuito',
      title: 'Preparar circuito',
      description:
        'Prepara una lista de seguridad y una revisión offline de telemetría para circuito cerrado.',
      arguments: [],
      texto:
        'Trabaja en simulación o reproducción local, sin acceso físico al coche. Sigue este orden: lee la evidencia, comprueba los datos, propone el siguiente paso y explica el riesgo y la vuelta atrás o por qué no está demostrada.\n\n1. Lee el expediente y resultados existentes, y separa una comprobación documental de una inspección física que aún debe hacer la persona. Lista estado de neumáticos, frenos, refrigeración, fugas, testigos y material que debe confirmar en persona un profesional competente.\n\n2. Ordena los hallazgos por condiciones de parada, verificación previa y evidencias que faltan. Si existe una captura del banco de pruebas, revisa su validez, la procedencia y la estabilidad de temperatura y tensión. No declares el coche apto a partir de una simulación.\n\n3. Cualquier protocolo dinámico de carga elevada se limita a circuito cerrado o banco de rodillos, nunca a vía pública; no ordenes ejecutarlo desde el agente. No sugieras anular ABS, DSC, airbag, límites ni otras protecciones.\n\nDeja cualquier cambio como propuesta, sin ejecutarlo. Si requiere aprobación, detente y espera la decisión humana en el panel local de TITÁN con PIN; no pidas ni recibas el PIN por conversación. No afirmes que una simulación verifica un coche real.',
    },
    {
      name: 'revision-antes-itv',
      title: 'Revisión antes de la ITV',
      description:
        'Ordena avisos, evidencias y puntos de comprobación para una revisión previa sin eludir la inspección.',
      arguments: [],
      texto:
        'Trabaja en simulación o reproducción local, sin acceso físico al coche. Sigue este orden: lee la evidencia, comprueba los datos, propone el siguiente paso y explica el riesgo y la vuelta atrás o por qué no está demostrada.\n\n1. Lee expediente, averías y señales registradas. Marca qué hallazgos tienen evidencia, cuáles requieren una comprobación física y cuáles no se pueden evaluar. Revisa de forma orientativa testigos, luces, neumáticos, frenos, fugas y documentación de la conversión, sin dar ninguno por inspeccionado.\n\n2. Si hay un aviso de emisiones o monitor OBD, explícalo como dato pendiente de diagnóstico. No borres averías, no ocultes testigos, no alteres monitores ni sugieras eludir la inspección. No inventes umbrales de emisiones, requisitos legales ni pronósticos de aprobación.\n\n3. Devuelve una lista priorizada de comprobaciones y documentos a verificar con un taller o estación ITV competente. No recomiendes pruebas en vía pública ni diagnostiques ni des por superada la ITV con resultados de simulación.\n\nDeja cualquier cambio como propuesta, sin ejecutarlo. Si requiere aprobación, detente y espera la decisión humana en el panel local de TITÁN con PIN; no pidas ni recibas el PIN por conversación. No afirmes que una simulación verifica un coche real.',
    },
  ],
);

prompts.push(
  ...[
    [
      'puesta-en-marcha',
      'Puesta en marcha',
      'Revisa en solo lectura qué partes de TITÁN están disponibles y qué falta.',
      'Consulta comprobar-instalacion sin argumentos. Resume qué está comprobado, qué queda pendiente y qué puede revisar la persona en TITÁN. No instales nada, no ejecutes herramientas BMW ni conectes con un vehículo. La IA externa necesita internet. Si no está disponible, abre la guía sin conexión de TITÁN y sigue sus comprobaciones locales en orden. No pidas credenciales ni un PIN.',
    ],
    [
      'informe-diagnostico-vehiculo',
      'Informe y diagnóstico del vehículo',
      'Resume la evidencia que ya está disponible y prioriza las siguientes comprobaciones.',
      'Consulta informe-vehiculo sin argumentos. Separa observaciones registradas, hipótesis y datos que faltan. Indica si el origen es simulación o captura aportada; no confundas ninguno con una lectura nueva del coche. No borres averías ni pidas escritura, PIN o bastidor. La IA externa necesita internet. Sin conexión, abre la guía sin conexión de TITÁN y usa el resumen local o la captura disponible; deja lo que no se pueda verificar como pendiente.',
    ],
  ].map(([name, title, description, texto]) => ({
    name,
    title,
    description,
    arguments: [],
    texto,
  })),
);

function valid(s, v) {
  if (!s) return false;
  if (s.type === 'object') {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    return (
      Object.keys(v).every((k) => Object.hasOwn(s.properties, k) && valid(s.properties[k], v[k])) &&
      s.required.every((k) => Object.hasOwn(v, k))
    );
  }
  if (s.type === 'array')
    return (
      Array.isArray(v) &&
      v.length >= s.minItems &&
      v.length <= s.maxItems &&
      v.every((x) => valid(s.items, x))
    );
  if (s.type === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (s.type === 'string')
    return (
      typeof v === 'string' &&
      v.length <= (s.maxLength ?? 128) &&
      v.length >= (s.minLength ?? 1) &&
      (!s.enum || s.enum.includes(v)) &&
      (!s.pattern || new RegExp(s.pattern).test(v))
    );
  return false;
}
prompts.push(
  ...[
    [
      'diagnostico-completo',
      'Diagnóstico completo',
      'Revisa solo el expediente y las lecturas guardadas. Separa módulos identificados, averías leídas y módulos sin datos. Distingue evidencia aportada de simulación. No inicies lecturas ni informes nuevos.',
    ],
    [
      'revisar-averias-modulo',
      'Revisar averías de un módulo',
      'Pide el módulo si no consta. Lee la evidencia guardada de ese módulo. Separa ausencia de lectura de cero averías, y hallazgos de hipótesis. No borres averías.',
    ],
    [
      'preparar-codificacion-modulo',
      'Preparar codificación de un módulo',
      'Describe una propuesta de configuración ordinaria de un solo módulo. Exige referencia exacta y copia comprobada o marca datos pendientes. Excluye seguridad e inmovilizador. Solo simula contra una captura guardada; no ejecutes cambios.',
    ],
    [
      'comparar-informe-anterior',
      'Comparar con el informe anterior',
      'Compara solo dos informes ya disponibles de procedencia, módulo y alcance equivalentes. Si falta uno, pide que la persona lo aporte sin datos identificativos. No vuelvas a leer el coche para completar la comparación.',
    ],
  ].map(([name, title, description]) => ({
    name,
    title,
    description,
    arguments: [],
    texto:
      description +
      ' No apruebes ni ejecutes operaciones. La aprobación corresponde exclusivamente a la persona en el panel local; nunca solicites el PIN.',
  })),
);
module.exports = { tools, resources, instructions, chatTools, chatResources, prompts, valid };
