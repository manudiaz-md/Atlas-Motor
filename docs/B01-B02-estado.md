# Lectura BIN por OBD · B01 y B02

Base d492bb2. La opción sigue visible. Estado físico bloqueado para ambas familias y ambos alcances.

## Evidencia

- docs/HERRAMIENTAS.md, fila MS4X Flasher. El [README oficial](https://github.com/ms4x-net/ms4x_flasher/blob/142a717e7fa3dbff650107343688e13f2c76447b/README.md) menciona una corrección de fullflash MS42. No documenta en ese archivo una interfaz de automatización reproducible para las dos variantes ni concede allí derechos de redistribución.
- Los dos rechazos ERROR_ECU_PARAMETER comunicados no identifican por sí solos la causa. El puente de diagnóstico no acredita un lector flash. Ningún trabajo de vehículo debe iniciarse para consultar el estado.
- El panel devuelve 409 y el contrato MCP read_car_map devuelve enMarcha=false. Ambos usan bloqueoFlash. El historial de 32 intentos queda en memoria por instancia. El proceso no comparte un bloqueo de puerto con otros procesos. No hay backend físico ni salida REAL habilitados.
- Sesiones guarda BIN y metadatos locales. Las huellas comprueban consistencia, no autenticidad. Una imagen nominal de 512 KiB no demuestra qué regiones son legibles ni que pueda restaurarse. Un archivo histórico conserva la referencia de procedencia original, sin certificarla.

## Validación futura

Obtener contrato versionado de un proveedor autorizado para lectura OBD/K-Line MS42 y MS43, derechos de integración, formato de salida, regiones omitidas o rellenadas, errores y cancelación. Verificar identidad, versión y tensión con criterios del proveedor. Reservar el mismo transporte frente al diagnóstico, UI y MCP durante toda la sesión, comprobar contención y liberación tras fallo. En banco autorizado contrastar tres adquisiciones independientes por versión y alcance con referencia conocida, longitudes, regiones, sumas y SHA-256. Sin operaciones de escritura.

Pruebas locales en pruebas/sesiones-mapas.test.cjs con nombres que empiezan por BIN. Usan panel HTTP de bucle local, manejadores de herramientas MCP y datos inventados. La reserva ficticia y los tamaños de los archivos de prueba no definen el protocolo físico.
