# Registro de conducción · Bloque 6

Desde **Banco de pruebas → Registro de conducción**, compara los ejemplos o pulsa **Grabar simulación**. La grabación reproduce a velocidad acelerada puntos ficticios separados por 250 ms. **Detener** guarda lo reproducido en memoria de la página. Al recargar se pierde; exporta antes si quieres conservar un tramo. Los registros A y B tienen tramos independientes. Las gráficas comienzan en 0 segundos para cada selección, sin estirar las duraciones. La tabla resume el canal seleccionado para ambos.

La pantalla no conecta el coche, no llama a rutas de ejecución y no envía datos. La grabación de DME real queda pendiente de fichas de señales y validación aparte. Los ejemplos no son mediciones ni tienen utilidad para calibrar un coche.

## CSV

La descarga es UTF-8 sin BOM, de una sola cabecera (nombres y unidades), coma separadora, punto decimal y tiempo relativo entero en milisegundos desde el inicio del tramo. Es el formato plano de la variante de coma de RomRaider; no se necesita configuración regional de España para separarlo. Los nombres de canal son semánticos: no representan definiciones de ECU de RomRaider. No se ha comprobado la importación con una instalación real de RomRaider.

Fuentes primarias, revisión fija:
- [FileLoggerImpl](https://github.com/RomRaider/RomRaider/blob/275f5ef0e15236b062f9c0732350aedbb00746f4/src/main/java/com/romraider/logger/ecu/ui/handler/file/FileLoggerImpl.java): cabecera `Time (msec)` y diferencia de tiempo desde la primera muestra.
- [FileUpdateHandlerImpl](https://github.com/RomRaider/RomRaider/blob/275f5ef0e15236b062f9c0732350aedbb00746f4/src/main/java/com/romraider/logger/ecu/ui/handler/file/FileUpdateHandlerImpl.java): separador regional y cabeceras `Nombre (unidad)`.
