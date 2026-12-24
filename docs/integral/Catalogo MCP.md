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
| `scan_modules` | modo, destino | Recorre todos los módulos: identificación y averías de los que tienen lectura disponible. Úsala para leer todas las averías de una vez. Los demás se informan como pendientes. |
| `identify_module` | **modulo**, modo, destino | Identifica un módulo y guarda su copia automática. |
| `read_faults` | **modulo**, modo, destino | Lee las averías de un módulo, con texto original y traducción orientativa. |
| `read_live_data` | **modulo**, modo, destino | Lee una muestra de parámetros en directo. |
| `list_available_jobs` | **modulo** | Trabajos EDIABAS que TITÁN puede ejecutar (solo los contrastados con su ficha). |
| `start_recording` | modulo, modo, destino, intervaloSegundos, duracionMaximaSegundos, notas | Empieza a grabar identificación, averías y datos en directo, en segundo plano. Sin «modulo» graba el motor. Acaba sola al llegar a la duración máxima (600 s por defecto) o con stop_recording. |
| `stop_recording` | sesion | Detiene la grabación en curso. |
| `get_recording` | **sesion**, desde, cuantas, originales | Devuelve una sesión grabada por tramos. |
| `analyze_session` | **sesion** | Estadísticas por canal y averías de una sesión. |
| `export_recording` | **sesion**, formato | Exporta una sesión a CSV o JSON. |
| `compare_diagnostics` | **sesionA**, **sesionB** | Compara dos sesiones (antes y después). |
| `generate_diagnostic_report` | **sesion**, observaciones | Genera un informe en Markdown de una sesión grabada. |
| `prepare_clear_faults` | **modulo**, modo, destino | Guarda las averías y PIDE autorización al propietario para borrarlas. No borra nada por sí misma. |
| `prepare_actuator_test` | — | NO DISPONIBLE: No hay trabajos de actuador contrastados con la ficha de un PRG en el catálogo. |

## copias

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `backup_module` | **modulo**, modo, destino | Lee identificación y averías y guarda una copia de diagnóstico (no es copia de codificación ni de firmware). Para conservar la codificación: exporta la traza FSW_PSW con NCS Expert e impórtala con import_file. |
| `read_coding` | **archivo**, **modulo** | Lee una traza de codificación FSW_PSW ya exportada por NCS Expert e importada en la biblioteca. |
| `read_firmware` | — | NO DISPONIBLE: TITÁN no lee memoria de centralitas: no hay un procedimiento verificado. |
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
| `decode_coding` | — | NO DISPONIBLE: Decodificar bytes de codificación requiere los SP-Daten E46, que no están instalados. |
| `compare_coding` | **a**, **b**, **modulo** | Compara dos trazas FSW_PSW del mismo módulo. |
| `get_factory_coding_reference` | — | NO DISPONIBLE: No hay referencia de fábrica sin SP-Daten y la orden de vehículo. Importa una traza original para comparar. |
| `interpret_hex_values` | **hex** | Convierte hexadecimal a números, binario y ASCII de forma determinista. |
| `prepare_coding` | **archivo**, **modulo**, **cambios** | Prepara cambios sobre una traza original y los muestra. No escribe en el vehículo. |
| `generate_man_file` | **archivo**, **modulo**, **cambios** | Genera un FSW_PSW.MAN para revisarlo en NCS Expert. |
| `validate_coding` | **archivo**, **modulo**, **cambios** | Comprueba que los cambios existen en la traza original. No valida contra SP-Daten. |
| `simulate_coding` | **archivo**, **modulo**, **cambios** | Muestra todas las opciones de la traza antes y después de los cambios, sin tocar el vehículo. |
| `simulate_temperature_curve` | **original**, **propuesta**, equivalencias | Prepara y simula una curva de la aguja de temperatura frente a la original. No se guarda ni se aplica al cuadro. Solo da hexadecimal si aportas equivalencias contrastadas con los SP-Daten; TITÁN no las tiene. |

## firmware

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `analyze_bin` | **archivo** | Tamaño, huella e identificación de un BIN. |
| `compare_bin` | **a**, **b** | Compara dos BIN por regiones. |
| `identify_firmware` | **archivo** | Familia y versión base MS42/MS43. |
| `list_known_maps` | — | NO DISPONIBLE: TITÁN no incluye definiciones XDF. Ábrelas en la sección de mapas de la aplicación. |
| `calculate_checksum` | **archivo** | Calcula los checksums verificados (solo DME MS430069 completa). No incluye el de arranque. |
| `verify_checksum` | **archivo** | Comprueba los checksums verificados (solo DME MS430069 completa). |
| `correct_checksum` | **archivo** | Crea una copia con esos cuatro checksums corregidos. El original no cambia. No la hace apta para programar. |
| `validate_calibration` | **archivo** | Comprueba estructura e integridad. No valida rangos de mapas ni seguridad de la calibración. |
| `prepare_flash` | — | NO DISPONIBLE: TITÁN no programa centralitas: no hay un procedimiento verificado. |
| `simulate_flash` | — | NO DISPONIBLE: No hay simulador de programación fiable. |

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
