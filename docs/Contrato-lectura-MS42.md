# Lectura de calibración MS42

La extracción sigue pendiente. Mantener visible la opción y el rechazo previo al transporte. Conservar la importación de archivos. No intentar la lectura con el perfil MS43.

La versión 027132a asignaba MS430DS0 a las dos familias. El registro de diagnóstico muestra respuesta de MS420DS0 a identificación y averías, pero no contiene el trabajo de memoria del intento rechazado. ERROR_ECU_PARAMETER no identifica qué argumento falló. El comentario histórico sobre truncado en el primer cero no constituye una especificación.

La referencia de docs/HERRAMIENTAS.md, ms4x-net/ms4x_flasher en 142a717e, documenta una corrección de fullflash MS42 en su historial. No se encontró allí un contrato de trabajo EDIABAS para esa variante. docs/IDENTIFICAR-MS43.md describe la estructura de archivos. El tamaño del archivo no define el protocolo, la integridad ni la restaurabilidad.

## Criterios de aceptación

1. Identificar la variante y versión de software compatibles y documentar la fuente autorizada de los parámetros, límites y formato de respuesta del perfil MS42.
2. Contrastar una traza de referencia saneada con un archivo conocido de la misma variante. Registrar fase, bloque, longitud solicitada y recibida, estado de transporte y del trabajo, sin identificadores privados ni contenido de memoria en el registro.
3. Ensayar sin vehículo respuesta correcta, ceros intermedios, truncado, variante distinta, rechazo, espera agotada y cancelación. Ningún fallo debe publicar una copia válida.
4. Verificar el alcance del archivo, su firma de variante, sumas aplicables, huella y reapertura. Distinguir calibración parcial, firmware y respaldo restaurable. No atribuir al BIN de 512 KiB carácter de copia completa sin evidencia.
5. Requerir validación física independiente y autorizada antes de certificar lectura. La escritura queda fuera de este bloque.
