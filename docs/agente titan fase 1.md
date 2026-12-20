# TITÁN · Agente local, fase 1

Este perfil abre el mismo núcleo de la Rev 6 con un modo de agente **solo de simulación**. No conecta EDIABAS, Tool32 ni el coche. El lanzador `Abrir TITAN Agente.cmd` pide un PIN nuevo para la sesión y utiliza el Node incluido y verificado. Desde el panel, **Planes del agente** muestra pasos, riesgos, vuelta atrás y protecciones. Para demostrar la copia de sesión, primero identifica el módulo simulado.

## Dos canales separados

- Claude Desktop: transporte [MCP stdio 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), sin dependencias externas. El MCP permite lecturas simuladas y crea propuestas; no anuncia ni acepta aprobación. Consulta [instalación opcional](agente%20instalacion.md).
- ChatGPT de escritorio: modo local de consulta con herramienta, recursos, ruta y token distintos. No expone planes, copias, conexión física, datos en vivo ni BIN. La instalación no se realiza durante las pruebas; depende de la disponibilidad de complementos locales en el cliente. No hay app para iPhone/web ni túnel. [Formato de OpenAI](https://developers.openai.com/plugins/deploy/desktop-only).
- El servidor solo escucha en 127.0.0.1. El archivo temporal de sesión `%LOCALAPPDATA%\\TITAN\\agente.token` solo se publica después de comprobar su ACL en Windows; los secretos no aparecen en los manifiestos o en la página de aprobación. El PIN se pide en la consola y no se devuelve al agente. El registro `registro-local.jsonl` incorpora herramienta, forma resumida de parámetros, resultado y actos de aprobación, sin CSV crudo, PIN ni bastidor.

## Qué hace la simulación

Las solicitudes se validan por lista cerrada. La cuenta antes y después del borrado se prueba con diagnósticos **ficticios**. Para otros pasos, el ejecutor solo modifica un estado sintético de prueba. Un plan pendiente caduca a los diez minutos. La autorización comprueba el PIN, estado parado y protecciones antes de cada paso; una lectura posterior distinta, un error o una protección incumplida detienen el plan. El PIN no autoriza a Claude a operar directamente.

La ficha del coche no incluye bastidor. Se sirven metadatos de copias y firmware, no copias crudas ni BIN. El análisis del banco es el comparador local de CSV. Los límites de mapas de esta fase son **solo para datos ficticios**; sirven para probar que un caso fuera de rango se rechaza antes del emulador. No son valores recomendados para un coche, no se genera un BIN candidato, no se ejecuta emulador físico y no se cambia el inmovilizador. Queda fuera de esta entrega la activación del sistema local Ollama.

## Paquete portable para otro Windows x64

Desde una copia limpia del commit, con el Node oficial ya presente y verificado, ejecuta:

```powershell
& .\runtime\node.exe '.\herramientas\empaquetar-agente.cjs'
```

El ZIP de salida se construye con el árbol del commit, más Node y su licencia. No incluye permisos, PIN, copias, capturas, registro ni configuraciones de los clientes. Expande en una carpeta privada del mini PC y usa el mismo lanzador. No hay un TITAN.exe/MSI en este proyecto: la entrada portable es Abrir TITAN Agente.cmd.
