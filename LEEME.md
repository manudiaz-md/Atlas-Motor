# Atlas Motor · 0.4.0

Abre **Atlas Motor.html** con un navegador moderno y pulsa **Simular conversión a manual** o **Simular caso cuadro Bosch M3**. No requiere instalar nada para la demo; no abre una conexión al coche ni sale a Internet. Es una interfaz portátil, no un instalador Windows nativo. Los archivos permanecen en el equipo, en memoria mientras se usa la pestaña; conserva los originales como historial.

## Nuevo en 0.4.0

- Acceso directo a cada módulo desde el menú. Interfaz en español.
- **Copias BIN/EEPROM** en la interfaz: longitud, SHA-256, igualdad byte a byte y primeros rangos distintos. No edita, no calcula el checksum BMW y no identifica por sí solo el firmware.
- **Calculadora HEX:** entrada hexadecimal o decimal, salida en hexadecimal, decimal con/sin signo y binario (8, 16 o 32 bits). Sirve para interpretar el formato; no asigna automáticamente una definición de codificación.
- [Instalación](Instalacion.html): qué instalar en un Windows limpio, en qué orden y de dónde obtenerlo. No incluye instaladores de terceros ni firmware.

## Qué está operativo

- Comparar dos sesiones JSON locales del mismo vehículo: códigos nuevos, persistentes y no vueltos a registrar, diferenciando los módulos que no se leyeron.
- Mostrar gráfica y procedencia por señal, sin mezclar unidades o atribuir una muestra a un módulo sin lectura.
- Lista de verificaciones deterministas de embrague, crucero, EGS, autorización de arranque y discrepancia de RPM en el Bosch M3.
- Analizador anterior de BIN/EEPROM, separado: `python herramientas/motor.py comparar lectura1.bin lectura2.bin`. No valida checksum del fabricante ni compatibilidad para escribir.

## También incluido

- **Simular trazas:** muestra diferencias de opciones FSW/PSW. Para archivos reales admite texto UTF-8 con una línea de nombre de parámetro y otra sangrada con su valor. Exige que indiques la familia e índice que devuelve cada lectura. No los deduce de la pegatina, ni convierte el resultado en una codificación. No interpreta NETTODAT, EEPROM ni valores sin evidencia. Los archivos TRAZA en ejemplos contienen opciones inventadas.
- **Simular registro de motor:** compara medianas antes y después en grupos de 500 rpm y 10 puntos de carga. Las capturas reales deben provenir de la misma fuente; confirma condiciones comparables: temperatura estabilizada, combustible, marcha, método y condiciones de medición. Requiere RPM, CARGA (%) y la señal del módulo DME con la misma unidad y marcas de tiempo coincidentes dentro de cada captura; no interpola. Exige tres muestras por grupo en cada sesión. Una diferencia no demuestra ganancia de potencia, eficiencia ni causalidad.
- **Revisión previa a programación:** lista las comprobaciones que declaras hechas. Aunque marques todas, la app pide revisión humana y no puede escribir.

[Guía de fuentes y vídeos](docs/FUENTES-MS43.md). Los enlaces son referencias manuales: la aplicación no carga vídeos ni usa Internet.

## Qué no hace

No interpreta archivos nativos de ISTA, BMW Scanner o Klemme15. El importador admite solo el formato de los JSON de ejemplo. No diagnostica automáticamente todo el coche, no corrige codificación, no calibra, no flashea, no conecta USB, no extrae VIN y no integra todavía un servicio de IA. Los códigos de demo no son fallos BMW; no deben interpretarse como tales.

## Próxima prueba con el coche

1. **Stock 330Ci y conversión a manual.** Mantener el cuadro original. Con la batería en buen estado, lectura de identificación y averías sin borrarlas. Apuntar fecha de fabricación y mercado; verificar cómo identifica el vehículo su herramienta (ZCS o FA/VO), HW/SW y ZUSB de DME, DSC y estado de EGS. Anotar valores observables de embrague, cancelación de crucero y autorización de arranque. No deducir código de producto, software o cableado por año aproximado.
2. **Bosch M3 después.** El usuario confirma que RPM, aceite y LED funcionaban antes de grabar opciones del 330Ci. Referencias de etiqueta: BMW 62117833079; Bosch 0263620036; HW 3.0, SW 4.0, CODE 22H. Se carece de respaldo anterior. Capturar identificación electrónica y traza actual antes de considerar cambios. Preferir como referencia una traza SMG del mismo cuadro e índice verificables, porque es el estado que ya funcionaba. Verificar el indicador de cambio después, como modificación separada. No cargar un volcado entero de otro coche.
3. **Mapas, después del diagnóstico.** Identificar ambas MS43 y comprobar que las copias independientes sean idénticas antes de comparar. No asumir que una MS43 modificada equivale a MS43X. Conservar emisiones, antirrobo y protecciones térmicas/mecánicas. Antes de estudiar cambios de calibración, obtener evidencia comparable, resolver averías y no hacer ajustes en marcha. Los parámetros no disponibles se indican como tales.

## Formato y pruebas

Los ejemplos están en `ejemplos/`. Usar alias corto, no VIN ni matrícula. `leido:false` implica `fallos:[]`; no equivale a cero averías. Los estados de las comprobaciones son `sí`, `no` o `no consta`. Seleccionar un archivo anterior y otro posterior; no mezclar una simulación con una captura real. El límite es 1 MB por JSON. Las muestras son pares `[segundos, valor]` de tiempo creciente con su unidad, sin interpolación diagnóstica.

En la nube: `node --test pruebas/prueba.cjs` (23 pruebas, DOM y lienzo simulados); `PYTHONPATH=herramientas python3 -m unittest discover -s pruebas` (10 pruebas de archivos). No se ha verificado en Windows, con vehículos o con un navegador gráfico real. Revisiones y links: [auditoría inicial](docs/AUDITORIA.md).
