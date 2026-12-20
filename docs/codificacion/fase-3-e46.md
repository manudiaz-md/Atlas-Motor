# Fase 3: codificación del E46, preparación de solo lectura

Primeros objetivos: consolidar un orden de fabricación de un módulo original; comparar GM5 y luces donantes con la referencia OEM de la variante exacta; después estudiar la conversión a manual. Esta entrega no codifica ni graba.

## Evidencia local y distinciones

- El [inventario DATEN del E46](inventario-daten-e46.json) guarda nombres, evidencia de tablas en texto y huellas SHA-256 sin modificar NCS ni redistribuir sus archivos. Un fichero de variante presente no prueba qué módulo está instalado.
- BMW documenta el cambio de ZCS a FA en E46 en septiembre de 2001 en el [manual de codificación y programación ST406](https://bmwtechinfo.bmwgroup.com/tech_training_manual/ST406%20Coding%20%26%20Programming.pdf#page=74). El año de matriculación no identifica el formato de este coche. Obtén la lectura original y conserva por separado cualquier dato leído de un módulo donante, en especial de luces.
- FSW_PSW.TRC es una vista de opciones, no una copia binaria completa. La traza histórica de WORK en este Windows no acredita coche, módulo, variante ni sesión de hoy: no se usa como referencia. Las comparaciones de texto son únicamente informativas.
- Sin identificaciones actuales y sin una correspondencia oficial verificable en WinKFP no se decide si la DME lleva software de automático o de manual. Si corresponde cambiar software, va a fase 4; no se sustituye por un cambio de opciones.

## Paso siguiente con el K+DCAN y el coche disponibles

1. Usar la función de lectura autorizada de la herramienta BMW para obtener el pedido de fabricación de origen. Aportar un JSON normalizado sin bastidor: formato (FA o ZCS), modelo, caja y opciones. No reconstituir una orden original a partir de módulos donantes.
2. Leer y documentar, por módulo original y donante, la variante exacta, la ficha, el estado observado y su traza de texto. Separar GM5 y luces. Conservar evidencia local privada. EWS queda limitado al diagnóstico autorizado; no extraer datos de seguridad ni emparejar módulos desde TITÁN.
3. Obtener una referencia del fabricante para la misma variante y versión. Antes de plantear escritura hace falta una captura binaria completa procedente de una vía autorizada para **cada** módulo original en el conjunto comparado y una referencia OEM independiente que permita comparar byte a byte. Si un módulo, versión o byte difiere, detener y consignar por qué. No usar la coincidencia del texto como certificado binario.
4. Contrastar la orden de fabricación observada con la configuración que corresponde a un manual y mostrar solo las diferencias documentadas. No afirmar que DME, DSC, cuadro, luces u otro módulo precisa cambio hasta comprobarlo; preservar los originales y no deducir software de manual por el año.
5. Solo después de comprobar y revisar esas diferencias se puede valorar codificar GM5 y luces. Para cualquier trabajo real futuro: consentimiento posterior a la comparación, copia íntegra de esa sesión, 13,0 V o más con cargador y lectura posterior cotejada; banco primero cuando haya pieza. Esta entrega no habilita esta operación.

## Qué se puede probar ahora

- La vista de codificación estudia dos exportaciones FSW_PSW y la orden normalizada, preserva el alemán y muestra traducciones orientativas. No conserva datos en el navegador ni toca el coche. La demostración no es una traza de un BMW.
- Las pruebas de comparación binaria, variante a medida, copia previa y restauración emplean únicamente el formato artificial TITAN-LAB-1 en memoria. No produce un archivo grabable en un vehículo. El resultado demuestra la lógica de control, no las tablas ni un motor real de codificación BMW.
