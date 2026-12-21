# TITÁN Mobile · Prompt de desarrollo para Android e iOS

Trabaja en Atlas-Motor como responsable de la aplicación móvil de TITÁN. Desarrolla por fases una app en español de España para grabar telemetría sin cobertura, analizar tandas y consultar el historial desde TITÁN Windows. Prioriza un flujo completo con datos de prueba antes de conectar hardware. Entrega código funcional, pruebas e instrucciones reproducibles. Indica qué has probado en simulación, en teléfono y en coche real.

## Punto de partida

- Inspecciona la rama actual y los cambios pendientes antes de editar. Localiza la ficha de Banco, el archivo de originales y el historial de casos por coche, unidad, familia y modo en la propuesta 19. Comprueba por separado la disponibilidad del comparador CSV y del agente MCP de la propuesta 20. Verifica sus formatos y límites antes de reutilizarlos. No des por hecho que están en el instalador.
- La aplicación móvil está por desarrollar. Primer vehículo de prueba, BMW 330Ci E46 de 2001, M54B30, MS43. Distingue las dos DME, la configuración de cuadro y la conversión de automático a manual. Prueba después el 323Ci de Iván cuando se confirme su DME. Mantén MS42 y MS43 separadas.
- Conserva siempre los originales intactos. Trabaja sobre copias. Limita la conexión móvil a lectura. Excluye escritura de centralitas, borrado de fallos, codificación y cambios en el inmovilizador.

## Primera entrega

1. Diseña un núcleo compartido para Android e iOS con interfaces de plataforma para Bluetooth, ubicación, almacenamiento y ciclo de vida. Justifica la tecnología según el repositorio. Usa un simulador reproducible. Separa visualmente simulaciones de registros físicos.
2. Prueba BLE en ambas plataformas. Contempla Bluetooth clásico en Android si el adaptador lo requiere. OBDLink CX es un candidato pendiente de validar. Comprueba por separado conexión al adaptador, respuesta de la DME y canales disponibles. Mide frecuencia efectiva por canal, latencia, pérdidas y reconexiones. Distingue OBD genérico de datos BMW específicos.
3. Permite elegir coche, unidad y configuración. Ofrece iniciar, detener y recuperar una sesión sin red. Guarda el original local por bloques, con identificador único, tiempo monotónico, referencia UTC, unidades, origen y calidad de cada señal. Señala huecos y desfases. No sustituyas muestras ausentes por ceros.
4. Empieza con RPM, velocidad y temperatura de refrigerante cuando estén disponibles. Añade admisión, carga, acelerador, correcciones y otros canales solo tras verificarlos. Incorpora GPS opcional con precisión y reloj propios. Mantén los controles simples para configurar antes de conducir.
5. Exporta una copia CSV compatible con Banco y metadatos separados. Prueba la importación real en Windows. Para sesiones largas respeta los límites del lector, informa de cualquier división y conserva la sesión completa sin recortes silenciosos.

## Seguimiento y competición

- Ofrece seguimiento diario, diagnosis de lectura, rendimiento y tandas en circuito. Incluye vueltas y sectores solo cuando la precisión y continuidad del GPS lo permitan. Anota pista, neumáticos, combustible, condiciones y cambios entre sesiones.
- Calcula métricas reproducibles antes de llamar a la IA. Compara tramos equivalentes, cita muestras y unidades, separa observaciones de hipótesis y explica cuándo faltan datos. Permite al técnico confirmar o descartar conclusiones y vincularlas a un caso sin mezclar coches ni DME.
- Diseña un conector independiente del proveedor. Prioriza análisis local y envío opcional al terminar, con consentimiento, vista previa y cola de reintentos sin duplicados. Excluye VIN, ubicación exacta e identificadores personales por defecto. No incluyas claves en la app ni subas registros reales al repositorio.

## Pruebas y entrega

- Comprueba permisos denegados, pantalla bloqueada, segundo plano, ahorro de batería, pérdida de BLE, falta de cobertura, cierre inesperado y espacio insuficiente en cada plataforma. Documenta las limitaciones reales.
- Valida primero con datos sintéticos, después con el coche parado y por último en circuito con la grabación preparada de antemano. Contrasta los canales con una referencia de taller. Entrega una tabla de compatibilidad por teléfono, adaptador, DME y canal.
- Demuestra una sesión recuperable sin cobertura, exportación e importación, comparación de dos sesiones y un informe con evidencias. No declares compatibilidad física sin resultados medidos.

## Estimación inicial para planificación

Una persona a jornada completa con apoyo de Codex, acceso a teléfonos, entorno de compilación, adaptador y coche. Para una sola plataforma calcula 2–3 semanas hasta la grabación y exportación y 6–10 semanas acumuladas para la beta con IA. Para ambas con núcleo compartido calcula 8–14 semanas acumuladas. Reestima tras probar la comunicación con la MS43. Quedan fuera la publicación en tiendas, protocolos BMW adicionales y validación extensa con otros vehículos.
