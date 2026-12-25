# Catálogo de herramientas MCP

Generado desde el registro de TITÁN. Esquemas completos en `/openapi.json`.

## sistema

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `get_titan_status` | — | Estado del servicio, modo, puerto, grabaciones y autorizaciones pendientes. |
| `get_capabilities` | — | Herramientas disponibles y no disponibles, con el motivo. |
| `run_self_diagnostics` | — | Autodiagnóstico completo con causas y soluciones en español. |
| `get_dependencies` | — | Programas BMW, PRG/GRP y SP-Daten presentes, con huellas. |
| `get_connection_status` | — | Etapas reales de la conexión: controlador, cable, puerto, EDIABAS, vehículo, centralita. |
| `list_modules` | — | Módulos E46 del catálogo. |
| `get_module_capabilities` | **modulo** | Trabajos EDIABAS verificados y pendientes de un módulo. |
| `list_sessions` | — | Sesiones grabadas. |
| `get_operation_status` | **id** | Estado de una tarea larga o de una solicitud de autorización. |
| `cancel_operation` | **id** | Cancela una tarea larga en curso. |

## diagnostico

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `identify_vehicle` | modo, destino | Identifica el vehículo a través de la DME (módulo motor). No devuelve el bastidor. |
| `scan_modules` | modo, destino | Lee el coche entero: identificación y averías de todos los módulos. Los que no contestan se devuelven con su motivo. |
| `start_full_session` | mapa, coche | Sesión completa del coche en una sola orden: identifica los módulos, lee averías, copia la codificación, lee el mapa de la DME y lo guarda todo con su informe. Solo lee. Tarda minutos: sigue sola; consulta get_full_session. |
| `get_full_session` | — | Cómo va la sesión completa: pasos, avisos, error y, al acabar, módulos leídos, informe, mapa y carpeta. |
| `cancel_full_session` | — | Cancela la sesión completa. Lo que ya se ha leído se guarda. |
| `propose_repair_plan` | modulo, modo, destino | Lee las averías (de todo el coche, o de un módulo) y devuelve un plan de reparación ordenado: qué comprobar, qué pieza sospechar y qué pasos piden permiso. Es una interpretación de las averías, no una medida. |
| `identify_module` | **modulo**, modo, destino | Identifica un módulo y guarda su copia automática. |
| `read_faults` | **modulo**, modo, destino | Lee las averías de un módulo, con texto original y traducción orientativa. |
| `read_live_data` | **modulo**, modo, destino | Lee una muestra de parámetros en directo. |
| `list_available_jobs` | **modulo** | Trabajos con herramienta propia (identificar, averías, datos, borrados). La lista completa del módulo está en list_ecu_jobs. |
| `start_recording` | modulo, modo, destino, intervaloSegundos, duracionMaximaSegundos, notas | Empieza a grabar identificación, averías y datos en directo, en segundo plano. Sin «modulo» graba el motor. Acaba sola al llegar a la duración máxima (600 s por defecto) o con stop_recording. |
| `stop_recording` | sesion | Detiene la grabación en curso. |
| `get_recording` | **sesion**, desde, cuantas, originales | Devuelve una sesión grabada por tramos. |
| `analyze_session` | **sesion** | Estadísticas por canal y averías de una sesión. |
| `export_recording` | **sesion**, formato | Exporta una sesión a CSV o JSON. |
| `compare_diagnostics` | **sesionA**, **sesionB** | Compara dos sesiones (antes y después). |
| `generate_diagnostic_report` | **sesion**, observaciones | Genera un informe en Markdown de una sesión grabada. |
| `prepare_clear_faults` | **modulo**, modo, destino | Guarda las averías y PIDE permiso al propietario para borrarlas. No borra nada por sí misma. |
| `prepare_clear_adaptations` | **adaptacion**, modo, destino | PIDE permiso al propietario para borrar valores aprendidos por la DME. La MS42 (323Ci) solo admite «todas». No borra nada por sí misma. |
| `list_ecu_jobs` | **modulo**, fichero, buscar, clase, detalle | Todo lo que se puede leer, probar o ajustar en un módulo, sacado de su fichero de BMW (no necesita el coche). Clases: lectura (libre), actuador y ajuste (piden permiso), graba (tiene su propia herramienta) y protegido (TITÁN no lo hace). Los textos son los originales de BMW, en alemán: tradúcelos al usuario. |
| `list_ecu_components` | **modulo**, fichero | Nombres de componentes, entradas y salidas que admite un módulo como argumento (por ejemplo «ORT» en STEUERN_DIGITAL). No necesita el coche. |
| `run_ecu_read` | **modulo**, **trabajo**, argumentos, fichero, destino | Ejecuta en el coche cualquier trabajo de clase «lectura» de un módulo y devuelve sus resultados. No pide permiso: solo lee. |
| `prepare_actuator_test` | **modulo**, **trabajo**, argumentos, fichero, destino | PIDE permiso al propietario para mover un actuador (ventilador, inyector, ventanilla, luz, aguja…) o hacer un ajuste de taller (poner a cero el servicio, calibrar sensores del DSC). No ejecuta nada por sí misma. Sigue activo hasta pedir DIAGNOSE_ENDE: si la prueba está en list_component_tests, usa prepare_component_test, que se para sola. |
| `list_component_tests` | **modulo**, fichero | Pruebas de componentes ya preparadas en castellano: luces, ventanillas, cierre, agujas, clima, ventilador, bomba, inyectores, cortar cilindros, poner a cero el servicio y calibrar sensores. Si no indicas el fichero, identifica el módulo del coche. |
| `prepare_component_test` | **modulo**, **prueba**, opcion, fichero | PIDE permiso al propietario para una prueba de list_component_tests. Al aprobarla se mueve unos segundos y se para sola. Prefiérela a prepare_actuator_test. |

## copias

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `backup_module` | **modulo**, modo, destino | Lee identificación y averías y guarda una copia de diagnóstico (no es copia de codificación ni de firmware). Para la codificación usa read_car_coding y para los mapas read_car_map: cada una guarda su copia. |
| `read_coding` | **archivo**, **modulo** | Lee una traza de codificación FSW_PSW ya exportada por NCS Expert e importada en la biblioteca. |
| `read_eeprom` | — | NO DISPONIBLE: TITÁN no lee EEPROM: no hay un procedimiento verificado. |
| `list_backups` | — | Copias guardadas por TITÁN y archivos de la biblioteca. |
| `verify_backup` | **copia** | Comprueba la huella de una copia o de un archivo de la biblioteca. |
| `compare_backups` | **a**, **b** | Compara dos copias (JSON campo a campo; binarios por regiones). |
| `prepare_restore` | copia, original, actual, modulo | Prepara una restauración sin escribirla. Codificación: indica original, actual y modulo (trazas de la biblioteca) y genera el FSW_PSW.MAN que devuelve los valores originales. Copia de TITÁN: indica copia (ruta de list_backups). |

## archivos

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `import_file` | **ruta** | Importa un BIN, TRC u otro archivo de trabajo desde una carpeta permitida. El original queda protegido. |

## codificacion

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `get_coding_parameters` | **archivo**, **modulo** | Opciones presentes en una traza, con traducción orientativa. |
| `read_car_coding` | **modulo**, buscar, todas | Lee del coche la codificación de un módulo, la guarda como copia y la explica en español: cada opción con su valor y las alternativas posibles. Sustituye a NCS Expert. |
| `prepare_car_coding` | **modulo**, **cambios** | Prepara cambios de codificación sobre la última lectura de read_car_coding y PIDE permiso al propietario. Al aprobarse, TITÁN graba, vuelve a leer y comprueba. |
| `prepare_coding_restore` | **modulo**, **copia** | PIDE permiso para dejar un módulo como estaba en una copia de codificación anterior («copias» de read_car_coding). Lee antes el módulo. |
| `compare_coding` | **a**, **b**, **modulo** | Compara dos trazas FSW_PSW del mismo módulo. |
| `get_factory_coding_reference` | — | NO DISPONIBLE: Falta la orden de fabricación del vehículo para saber cómo salió de fábrica. Compara con una copia anterior. |
| `interpret_hex_values` | **hex** | Convierte hexadecimal a números, binario y ASCII de forma determinista. |
| `prepare_coding` | **archivo**, **modulo**, **cambios** | Prepara cambios sobre una traza de archivo y los muestra. Para el coche usa prepare_car_coding. |
| `generate_man_file` | **archivo**, **modulo**, **cambios** | Genera un FSW_PSW.MAN desde una traza de archivo, para quien siga usando NCS Expert. Para el coche usa prepare_car_coding. |
| `validate_coding` | **archivo**, **modulo**, **cambios** | Comprueba que los cambios existen en la traza original. No valida contra SP-Daten. |
| `simulate_coding` | **archivo**, **modulo**, **cambios** | Muestra todas las opciones de la traza antes y después de los cambios, sin tocar el vehículo. |
| `simulate_temperature_curve` | **original**, **propuesta**, equivalencias | Prepara y simula una curva de la aguja de temperatura frente a la original. No se guarda ni se aplica al cuadro. Solo da hexadecimal si aportas equivalencias contrastadas. |

## firmware

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `analyze_bin` | **archivo** | Tamaño, huella e identificación de un BIN. |
| `compare_bin` | **a**, **b** | Compara dos BIN por regiones. |
| `identify_firmware` | **archivo** | Familia y versión base MS42/MS43. |
| `calculate_checksum` | **archivo** | Calcula los checksums verificados (solo DME MS430069 completa). No incluye el de arranque. |
| `verify_checksum` | **archivo** | Comprueba los checksums verificados (solo DME MS430069 completa). |
| `correct_checksum` | **archivo** | Crea una copia con esos cuatro checksums corregidos. El original no cambia. No la hace apta para programar. |
| `validate_calibration` | **archivo** | Comprueba estructura e integridad. No valida rangos de mapas ni seguridad de la calibración. |
| `prepare_flash` | — | NO DISPONIBLE: TITÁN prepara el archivo del mapa, pero no lo graba en la DME: se graba con MS4X Flasher. |
| `simulate_flash` | — | NO DISPONIBLE: No hay simulador de programación fiable. |

## mapas

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `read_car_map` | **familia**, completo, coche | Lee del coche los mapas de la DME y los guarda como sesión nueva. Tarda varios minutos: empieza y sigue sola; consulta get_map_reading. MS42 = 323Ci y M52TU; MS43 = 330Ci y M54. |
| `get_map_reading` | — | Cómo va la lectura de mapas: porcentaje, segundos que quedan, error o sesión creada. |
| `cancel_map_reading` | — | Para la lectura de mapas en marcha. |
| `list_map_sessions` | — | Sesiones de mapas guardadas, cada una con su original y sus propuestas, y estado de la copia en Drive. |
| `get_map_session` | **sesion** | Datos de una sesión y sus propuestas guardadas. |
| `open_map_file` | **archivo**, coche | Abre como sesión nueva un BIN de MS42 o MS43 que ya está en la biblioteca (ver import_file). |
| `list_maps` | **sesion**, buscar, todas | Tablas del mapa con su nombre y explicación en español. Sin «buscar» ni «todas» da las importantes. |
| `get_map` | **sesion**, **tabla**, propuesta | Valores de una tabla con sus ejes y unidades; con «propuesta» devuelve también los valores propuestos. |
| `get_map_options` | **sesion** | Qué se puede pedir para este mapa: objetivos de rendimiento, niveles de petardeo, salida lanzada y opciones de MS4X, con el motivo de lo que no está disponible. |
| `preview_map_changes` | **sesion**, **pedido**, tabla | Calcula un pedido sin guardar nada: qué tablas cambian, por qué, avisos y una tabla comparada. |
| `propose_map` | **sesion**, **pedido**, notas | Guarda el pedido como propuesta numerada, con su BIN nuevo junto al original. No graba nada en el coche. |
| `suggest_ms4x_improvements` | **sesion** | Mira el mapa de una sesión y propone las mejoras de MS4X que le sirven: recomendadas, opcionales, las que ya lleva y las que no son para ese motor, con el porqué, la página de origen y el «pedir» exacto para preview_map_changes o propose_map. No cambia nada. |
| `get_ms4x_repository` | renovar | Qué publica MS4X en su repositorio (definiciones, MS43X, MS4X Flasher…), cuándo lo actualizó, para qué sirve, qué usa TITÁN y sus guías. |
| `check_ms4x_updates` | — | Mira en internet si MS4X ha publicado definiciones u opciones nuevas. |
| `update_ms4x` | — | Trae las definiciones y opciones nuevas de MS4X y las usa desde ahora. No cambia los mapas guardados. |
| `sync_drive` | — | Copia ahora las sesiones en la carpeta de Google Drive del PC. |

## simulacion

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `load_recorded_session` | **sesion** | Carga una sesión para reproducirla. |
| `replay_session` | **sesion**, cuantas | Devuelve las siguientes muestras de una sesión cargada. |
| `create_simulated_module` | — | NO DISPONIBLE: Los módulos simulados son los del catálogo con «accionesSimuladas» en list_modules; no se crean otros todavía. |
| `simulate_diagnostic_job` | **modulo**, **trabajo**, destino | Ejecuta un trabajo contra los módulos simulados de TITÁN. |
| `compare_simulation_results` | **sesionA**, **sesionB** | Compara dos sesiones simuladas. |

## documentacion

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `search_technical_documentation` | **consulta** | Busca en la documentación local de TITÁN. |
| `get_module_documentation` | **modulo** | Ficha del módulo y menciones en la documentación. |
| `get_fault_information` | **codigo**, modulo | Apariciones de un código de avería en las sesiones guardadas, con su texto original. |
| `get_repair_procedure` | — | NO DISPONIBLE: TITÁN no dispone de procedimientos de reparación con licencia (TIS). |
