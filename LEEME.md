> **Rev 6 · Taller de diagnóstico por módulos.** Abre `Abrir TITAN.cmd` desde la copia de Rev 6 en Windows. Funciona localmente, sin internet. Consulta el [taller, el catálogo y las protecciones](docs/taller-rev6.md). El [banco de pruebas](docs/banco-de-pruebas.md) queda preparado en solo lectura: aún no se graban ensayos ni se habilita codificación o reprogramación. Ningún ejemplo simulado valida una lectura, una copia de banco o una escritura en el vehículo.

> **0.6.6 · Buscar checksum sin terminal.** Performance → Buscar perfil de checksum reconstruye el perfil de otra versión MS43 (antes solo por terminal, `node herramientas/buscar-checksum.cjs`) con la misma lógica y las mismas garantías: un solo BIN nunca pasa de «sin contrastar», y un candidato ambiguo no se elige solo. El CLI se mantiene para scripting, ahora reutilizando esa misma lógica (`buscar-checksum.js`) en vez de duplicarla. El analizador de BIN/EEPROM por terminal (`motor.py`) queda como herramienta interna de pruebas: la misma comparación (SHA-256, longitud, rangos de diferencias) ya estaba integrada en TITÁN → Copias BIN y EEPROM desde la 0.4.0.

> **0.6.5 · Compatibilidad con el paquete oficial.** Usa la carpeta de escenarios estándar junto al ejecutable, sin confundirla con las pruebas adicionales.

> **0.6.4 · Emulación local.** Performance → Probar sin grabar admite evidencias del comparador externo. [Cómo ejecutar y comprobar el alcance](docs/EMULACION.md). No escribe ni modifica ningún BIN.

> **0.6.3 · Probar sin grabar.** Audita el par original/candidato en Performance. La emulación comparativa y la verificación de todos los checksums aplicables son obligatorias antes de escribir; siguen pendientes de integración y la versión no permite escribir.

> **0.6.2 · Verificar checksums.** Comprueba cuatro valores de calibración y programa en un BIN completo MS430069 con descriptores contrastados. Solo lectura; no incluye arranque ni genera un BIN corregido.

> **0.6.1 · Identificación MS42 0110C6.** Distingue MS42 de MS43 cuando se verifican sus campos internos. Reconoce lecturas MS42 completas de 512 KiB y parciales de 32 KiB. No interpreta mapas MS42 ni escribe o verifica checksums.

> **0.6.0 · Taller E46.** Expediente portátil por vehículo, flujo de diagnóstico y validación, referencias JSON de los módulos y perfil propio 330Ci con ficha de potenciación. Los perfiles no amplían por sí solos la compatibilidad de lectura o calibración. [Guía del taller](docs/TALLER-E46.md).

> **0.5.2 · Performance → Identificar firmware.** Reconoce la versión base declarada de seis MS43 en BIN completo o parcial y enlaza su XDF base. El BIN no sale del ordenador.

> **0.5.1 · Performance → Importar TestO.** Analiza el CSV local y compara consigna y posición real de los dos árboles VANOS. Incluye la muestra simulada de la hoja de telemetría v2.

> **0.5.0 · Preparación ITV.** Ficha para distinguir cambios montados y previstos; plan de corrección y comprobación posterior. Guardado y reapertura locales. No certifica el vehículo ni modifica la ECU.

> **0.4.9 · Performance → Leer BIN.** Lector local de seis tablas para un perfil MS430069 verificado. Exporta tablas para cruzarlas con registros; no escribe. [Compatibilidad](docs/LECTURA-BIN.md).

> **0.4.8 · Performance → Evaluar mapas.** Compara tabla de serie y candidata con registros normalizados y exporta el veredicto por mapa. Permite guardar y reabrir el par de registros de una sesión. Incluye ejemplo ficticio. [Método y formato](docs/EVALUACION-MAPAS.md).

> **0.4.6 · Hardware y Performance.** Inventario provisional, pasos de integración, registro de referencia y validación de una posible repro. No conecta ni escribe en la centralita. En esa versión todavía no se había incorporado el Máster BMW.

> **0.4.5.** TITÁN es el nombre de la aplicación; Performance identifica el comparador de registros en el menú.

> **0.4.4 · Nueva portada y nombre.** Menú funcional con iconos vectoriales originales y diseño adaptable. Mantiene el vídeo local, la evaluación, las fuentes y los módulos de diagnóstico.

> **0.4.3 · Plan y biblioteca.** La evaluación propone qué comprobar después, por orden de prioridad. Las referencias BMW están disponibles en la biblioteca local y se citan en las medidas. No hay asistente de IA conectado.

> **0.4.2 · Evaluación del motor.** Desde el menú abre «Evaluación del motor». Registra evidencias manuales de taller y conducción; no lee el coche ni autoriza circular. El resultado puede exportarse en JSON. Ver fuentes y alcance en `docs/EVALUACION.md`.

> **0.4.1 · Garaje.** La portada incorpora una animación local del 330Ci con reproducción manual. Mantén las carpetas `media` y `paginas` juntas en la raíz. No requiere internet. Los módulos de diagnóstico y simulación conservan el código de la 0.4.0.

# TITÁN · 0.6.6

Abre **paginas/titan.html** con un navegador moderno y pulsa **Simular conversión a manual** o **Simular caso cuadro Bosch M3**. No requiere instalar nada para la demo; no abre una conexión al coche ni sale a Internet. Es una interfaz portátil, no un instalador Windows nativo. Los archivos permanecen en el equipo, en memoria mientras se usa la pestaña; conserva los originales como historial.

## Nuevo en 0.4.0

- Acceso directo a cada módulo desde el menú. Interfaz en español.
- **Copias BIN/EEPROM** en la interfaz: longitud, SHA-256, igualdad byte a byte y primeros rangos distintos. No edita, no calcula el checksum BMW y no identifica por sí solo el firmware.
- **Calculadora HEX:** entrada hexadecimal o decimal, salida en hexadecimal, decimal con/sin signo y binario (8, 16 o 32 bits). Sirve para interpretar el formato; no asigna automáticamente una definición de codificación.
- [Instalación](paginas/instalacion.html): qué instalar en un Windows limpio, en qué orden y de dónde obtenerlo. No incluye instaladores de terceros ni firmware.

## Qué está operativo

- Comparar dos sesiones JSON locales del mismo vehículo: códigos nuevos, persistentes y no vueltos a registrar, diferenciando los módulos que no se leyeron.
- Mostrar gráfica y procedencia por señal, sin mezclar unidades o atribuir una muestra a un módulo sin lectura.
- Lista de verificaciones deterministas de embrague, crucero, EGS, autorización de arranque y discrepancia de RPM en el Bosch M3.
- Buscar perfil de checksum de otra versión MS43 (semilla y límites de bloque), ya en Performance → Buscar perfil de checksum. [Guía](docs/BUSCAR-CHECKSUM.md). No decide un perfil por sí solo; cada resultado hay que contrastarlo aparte. El equivalente por terminal (`node herramientas/buscar-checksum.cjs`) se mantiene para scripting, con la misma lógica.
- `herramientas/motor.py` es el analizador de BIN/EEPROM previo a la interfaz web; queda como herramienta interna de pruebas, no hace falta para usar TITÁN. La misma comparación (SHA-256, longitud, rangos de diferencias) está en TITÁN → Copias BIN y EEPROM.

## También incluido

- **Simular trazas:** muestra diferencias de opciones FSW/PSW. Para archivos reales admite texto UTF-8 con una línea de nombre de parámetro y otra sangrada con su valor. Exige que indiques la familia e índice que devuelve cada lectura. No los deduce de la pegatina, ni convierte el resultado en una codificación. No interpreta NETTODAT, EEPROM ni valores sin evidencia. Los archivos TRAZA en ejemplos contienen opciones inventadas.
- **Simular registro de motor:** compara medianas antes y después en grupos de 500 rpm y 10 puntos de carga. Las capturas reales deben provenir de la misma fuente; confirma condiciones comparables: temperatura estabilizada, combustible, marcha, método y condiciones de medición. Requiere RPM, CARGA (%) y la señal del módulo DME con la misma unidad y marcas de tiempo coincidentes dentro de cada captura; no interpola. Exige tres muestras por grupo en cada sesión. Una diferencia no demuestra ganancia de potencia, eficiencia ni causalidad.
- **Revisión previa a programación:** lista las comprobaciones que declaras hechas. Aunque marques todas, la app pide revisión humana y no puede escribir.

[Guía de fuentes y vídeos](docs/FUENTES-MS43.md). Los enlaces son referencias manuales: la aplicación no carga vídeos ni usa Internet.

## Qué no hace

No interpreta archivos nativos de ISTA, BMW Scanner o Klemme15. El importador admite solo el formato de los JSON de ejemplo. No diagnostica automáticamente todo el coche, no corrige codificación, no calibra, no flashea, no conecta USB, no extrae VIN y no integra todavía un servicio de IA. Los códigos de demo no son fallos BMW; no deben interpretarse como tales.

Un único paso sigue exigiendo terminal aparte: la emulación comparativa de `Probar sin grabar` ([guía](docs/EMULACION.md)), porque ejecuta el binario oficial de un tercero (MS43 Emulator) para cada BIN. Un navegador no puede lanzar ni verificar ese ejecutable por motivos de seguridad del propio navegador, así que esta pieza no se puede traer a la interfaz sin empaquetar y redistribuir el emulador de otro proyecto, algo que esta versión no hace. Es la única herramienta externa que sigue siendo imprescindible; todo lo demás (BIN/EEPROM, checksums conocidos y ahora la búsqueda de perfiles nuevos) ya vive dentro de TITÁN.

## Próxima prueba con el coche

1. **Stock 330Ci y conversión a manual.** Mantener el cuadro original. Con la batería en buen estado, lectura de identificación y averías sin borrarlas. Apuntar fecha de fabricación y mercado; verificar cómo identifica el vehículo su herramienta (ZCS o FA/VO), HW/SW y ZUSB de DME, DSC y estado de EGS. Anotar valores observables de embrague, cancelación de crucero y autorización de arranque. No deducir código de producto, software o cableado por año aproximado.
2. **Bosch M3 después.** El usuario confirma que RPM, aceite y LED funcionaban antes de grabar opciones del 330Ci. Referencias de etiqueta: BMW 62117833079; Bosch 0263620036; HW 3.0, SW 4.0, CODE 22H. Se carece de respaldo anterior. Capturar identificación electrónica y traza actual antes de considerar cambios. Preferir como referencia una traza SMG del mismo cuadro e índice verificables, porque es el estado que ya funcionaba. Verificar el indicador de cambio después, como modificación separada. No cargar un volcado entero de otro coche.
3. **Mapas, después del diagnóstico.** Identificar ambas MS43 y comprobar que las copias independientes sean idénticas antes de comparar. No asumir que una MS43 modificada equivale a MS43X. Conservar emisiones, antirrobo y protecciones térmicas/mecánicas. Antes de estudiar cambios de calibración, obtener evidencia comparable, resolver averías y no hacer ajustes en marcha. Los parámetros no disponibles se indican como tales.

## Formato y pruebas

Los ejemplos están en `ejemplos/`. Usar alias corto, no VIN ni matrícula. `leido:false` implica `fallos:[]`; no equivale a cero averías. Los estados de las comprobaciones son `sí`, `no` o `no consta`. Seleccionar un archivo anterior y otro posterior; no mezclar una simulación con una captura real. El límite es 1 MB por JSON. Las muestras son pares `[segundos, valor]` de tiempo creciente con su unidad, sin interpolación diagnóstica.

En la nube: `node --test pruebas/prueba.cjs` (23 pruebas, DOM y lienzo simulados); `PYTHONPATH=herramientas python3 -m unittest discover -s pruebas` (10 pruebas de archivos). No se ha verificado en Windows, con vehículos o con un navegador gráfico real. Revisiones y links: [auditoría inicial](docs/AUDITORIA.md).

- [Ampliación de Rev 6 a ocho módulos E46](docs/ampliacion-e46-rev6.md): inventario, fichas pendientes y ensayos sin hardware.
- [Preparación de codificación E46](docs/codificacion/fase-3-e46.md): lectura de trazas, evidencia DATEN y comparación sin escritura.
