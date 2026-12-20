# Agente TITÁN · Primera revisión A, B y C

Esta rama continúa la base de `titan/rev6-taller` mediante el agente aprobado en simulación. No sustituye una autorización real para reparar o programar el vehículo. El perfil se inicia con **Abrir TITAN Agente.cmd**. No requiere conectar el coche.

## A. Puerta única y coche virtual

El cliente solo usa el proceso MCP stdio; no abre ni conoce EDIABAS o COM1. El agente de TITÁN sigue en 127.0.0.1 con permiso privado por proceso. El conector de consulta de ChatGPT conserva su credencial y lista reducida. MCP admite el ciclo de vida, herramientas, recursos y [prompts](https://modelcontextprotocol.io/specification/2025-11-25/server/prompts) por separado. El catálogo de recetas se ampliará cuando se revise esta base.

Desde el panel local se puede cargar una captura estructurada o reproducir uno de los casos ficticios (VANOS, toma de aire, termostato). No se abren rutas arbitrarias del equipo. Las capturas aportadas llevan la etiqueta de simulación y procedencia no verificada; los resúmenes no incluyen bastidor ni series brutas. Una captura cargada no cuenta como copia de seguridad de sesión ni habilita una acción real. Cada caso usa datos ficticios; no hubo prueba física.

## B. Herramientas, expediente y diagnóstico guiado

El expediente local separa notas IA, comprobaciones propuestas, respuestas introducidas por una persona en el panel y sus interpretaciones posteriores. El agente no puede crear una respuesta en nombre de la persona ni aprobar un actuador. La herramienta de resultado registra una interpretación solo después de la respuesta en TITÁN. El historial y los resúmenes evitan devolver el texto de la respuesta humana a la IA. La salud del motor distingue señales disponibles de las que faltan. La vista de versiones muestra huellas y cambios de los estados simulados, no archivos BIN.

## C. Aprobación y parada

El PIN se introduce en TITÁN, nunca por MCP. La propuesta pendiente dura 10 minutos. En la simulación se verifican contacto, velocidad, temperatura, ausencia de avería crítica, COM1, tensión, cargador, copia, banco, enchufe y suspensión antes y después de cada bloque. Si falla el chequeo o no coincide la lectura posterior, el siguiente paso queda pendiente. Esas señales son entradas de ensayo: no se mide el coche ni se cambia el estado de energía de Windows. La vuelta atrás solo admite una versión simulada conocida del mismo módulo. No se presume posible recuperar una avería borrada.

**Aplazado tras la revisión:** análisis avanzado de un BIN con registros, temporización de tensión real por segundo, SetThreadExecutionState real, recuperación DME en banco, creación de BIN grabable, catálogo completo de guías y actualización de instaladores. Ninguna de esas funciones está activada. La prueba visible usa un cliente MCP local de ensayo, no Claude Desktop.
