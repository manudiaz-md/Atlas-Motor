# TITÁN Rev 6 · Taller de diagnóstico y reparación

TITÁN centraliza el trabajo de taller offline, en español, para el BMW 330Ci E46 de 2001 (M54B30, Siemens MS43, convertido a manual). Usa el Node 22 incluido y, para trabajos físicos, el EDIABAS de INPA en Windows. INPA, Tool32, NCS Expert y WinKFP son herramientas originales de respaldo, no el flujo habitual de TITÁN.

## Cuatro fases

1. **Diagnóstico y reparación por módulo.** Identificación, averías, datos en vivo, copia automática y, cuando estén confirmados y aprobados, borrado, servicio y adaptaciones. Panel en español; averías con texto original y traducción orientativa. El entorno de desarrollo y sus casos de prueba son simulados.
2. **Banco de pruebas.** Ahora solo se preparan el menú de protocolos, el directorio y un CSV reutilizable. La grabación automática, el análisis y las comparativas quedan descritos en [Banco de pruebas](banco-de-pruebas.md), no están implantados todavía.
3. **Codificación.** Interfaz en lenguaje claro sobre NCS Expert, con copia y confirmación; por ejemplo, adaptar el coche a la caja manual. Pendiente.
4. **Reprogramación y ajuste de la MS43.** Flujo sobre la copia y el firmware y mapas que procedan, con revisión de versión, comprobaciones de integridad, comparación, emulación y prueba en la DME de banco. Pendiente. El panel de diagnóstico no programa centralitas.

## Cómo usar y distinguir la evidencia

En Windows 10 Pro x64 de Boot Camp, abre `Abrir TITAN.cmd` desde la carpeta Rev 6. No hace falta internet en el garaje. Una respuesta o copia simulada no acredita que se haya leído o preparado para escritura el coche.

Parte del [inventario E46](inventario-e46-rev5.md) y de las [fichas de Tool32](tool32-ms43-ms42.md) de `IDENT` y `FS_LESEN` en MS430DS0. Las fichas no demuestran una respuesta física ni la compatibilidad de otro SGBD. Cuadro, DSC MK60 y climatización IHKA se tratan como módulos distintos. Los nombres, variantes y argumentos apuntados como candidatos no autorizan la ejecución. La primera sesión con cable alimentado sirve para contrastar fichas y respuestas; Manu revisará el catálogo antes de usar borrado, servicio o adaptaciones en el 330Ci.

### Criterio de entrada

El catálogo ejecutable solo contiene trabajos con ficha del propio PRG y argumentos definidos. Para MS430DS0, IDENT y FS_LESEN ya entran por las fichas Job-Info existentes: usan el SGBD fijo y no dependen de la resolución por grupo ni de marcar una aprobación en el panel. Se pueden usar por separado. Identificar guarda automáticamente la copia; la copia sigue siendo requisito para escribir, no para consultar averías.

Todo lo que no tiene ficha vive en [fichas-pendientes-e46.json](../escritorio/fichas-pendientes-e46.json), como nota sin botón. La demostración usa su propio guion ficticio y no alimenta el catálogo físico. OKAY es el criterio de respuesta válido de Rev 6; el ejemplo ACK de la ficha estática no se trata como una respuesta observada ni como éxito.

## Protecciones

- Solo se aceptan acciones del catálogo. No hay nombres de trabajo EDIABAS ni argumentos libres. El equipo usa K+DCAN FTDI en COM1, `EDIABAS.INI` y `OBD.INI` comprobados, huellas verificadas de PRG y `apiNET32`, y tiempo límite. No se trabaja en paralelo con programas BMW.
- En la respuesta EDIABAS, el literal `JOB_STATUS` de éxito es `OKAY`. Un estado distinto es un error y conserva su texto original. Un error del transporte, una respuesta incompleta o una variante sin confirmar tampoco son una lectura válida.
- Lectura y diagnóstico sin exigir tensión (decisión del propietario, 24/12/2026). Codificación y programación (fases futuras) con 13,0 V o más y cargador.
- La primera identificación válida de cada módulo por sesión debe generar su copia sin pedirla. Contiene IDENT y averías y, cuando haya trabajos de lectura documentados, codificación y memoria. Si no existen o no se han confirmado, no se presenta la copia de diagnóstico como copia restaurable de memoria o codificación. El contenido tiene huella SHA-256 y se compara con el anterior del mismo módulo y variante.
- Si se leen las averías sin identificar antes, TITÁN guarda igualmente una copia, una por sesión. Es solo de diagnóstico y no permite escribir.
- La codificación de motor, cuadro, frenos, climatización, luces, confort y airbag se copia desde NCS Expert. En «Copias de los módulos» se elige el módulo, se pulsa «Guardar la próxima lectura de NCS» y se lanza `CODIERDATEN_LESEN`. NCS sobrescribe `WORK\FSW_PSW.TRC` en cada lectura; TITÁN lo copia byte a byte cuando deja de cambiar y rechaza una traza vacía o idéntica a la de otro módulo. No abre NCS, no usa el cable y no modifica su carpeta.
- El ZCS del EWS y el del cuadro se escriben a mano, con su carácter de control, y se comparan. El EWS no tiene traza de codificación en TITÁN.
- Un módulo figura como «restaurable» solo con su codificación guardada en esta sesión; el cuadro necesita además el ZCS y el EWS solo el ZCS. Sin eso, codificar o programar queda bloqueado. La restauración desde estas copias aún no se ha probado en el coche.
- Ninguna escritura usa una copia de otra sesión, módulo o variante, una copia simulada en modo físico ni un archivo cuya huella no coincida. La confirmación específica en español distingue acción, efecto y siguiente paso. Un fallo al guardar o verificar una copia impide escribir.
- En un borrado de averías, la lectura anterior se guarda y verifica antes de pedir el borrado al módulo; después se vuelve a leer y se muestra el antes y el después. Conservar un informe previo no restaura el historial en el módulo.
- Si hay pieza de banco (DME de repuesto o cuadro M3), la primera escritura de cada tipo se prueba allí y deja constancia antes de plantearla en el coche. Una simulación no acredita una prueba de banco.
- Las capturas, copias, exportaciones y el registro local no incluyen bastidor. La excepción es la traza de NCS, que se guarda sin tocar para poder restaurarla: no la compartas ni la subas al repositorio. El valor alemán original se conserva y el texto en español se identifica como traducción orientativa, no como dictamen.

## Archivos locales

| Carpeta o archivo | Contenido |
| --- | --- |
| `capturas/` | Lecturas antes/después de averías y CSV de datos en vivo. Ejemplo: `2026-12-20 1630 Motor datos en vivo.csv`. |
| `copias/<módulo>/` | Copias por módulo y variante, con informe de huella y comparación. Ejemplo: `2026-12-20 1630 Motor MS430DS0.json`. |
| `copias/Codificación NCS/<módulo>/` | Traza original de NCS Expert. Ejemplo: `2026-12-23 1010 Cuadro.trc`. |
| `copias/Orden ZCS/` | ZCS del EWS y del cuadro, con el control separado del código. |
| `pruebas de banco/` | Directorio reservado para la fase 2; no se crean fichas físicas ni candidatos BIN en esta fase. |
| `registro-local.jsonl` | Fecha, módulo, variante, trabajo, resultado y archivo guardado cuando corresponde. |

Las exportaciones usan espacios en lugar de guiones bajos; los identificadores propios de BMW como `FS_LESEN` no cambian. Usa el CSV de datos en vivo para abrirlo en Performance y como formato de muestras de la fase 2: una fila por muestra, referencias temporales para calcular frecuencia efectiva, nombres y unidades de señal en español. No generes datos de sensores que no se hayan medido. Conserva los originales locales; los datos de taller no se suben al repositorio.

## Completar el catálogo con el cable alimentado

1. Identifica exactamente la pieza y el contexto (banco o coche). En banco no confundas la DME de repuesto o el cuadro Bosch M3 con la pieza instalada.
2. Usa Tool32 con el SGBD exacto para consultar **Job-Info**. Para inventariar, usa solo la función de enumeración `_JOBS` si la documentación del SGBD confirma su finalidad. Registra el archivo de grupo cuando exista, la variante que devuelve, SGBD, huella del PRG, trabajos, tipos, argumentos fijos y resultados por conjunto, incluido el 0.
3. Contrasta las lecturas con respuestas del entorno acordado: archivo correcto, tensión medida, herramientas BMW no concurrentes y trazas sin bastidor. Confirma los nombres de campo, sus unidades y la presencia de `JOB_STATUS`. No lo confundas con `JOBSTATUS` genérico.
4. Propón en `escritorio/catalogo-e46.json` solo trabajos respaldados por sus fichas. Si un argumento no consta, deja fuera la acción ejecutable y anota el motivo. Si no hay lectura de codificación, indícalo expresamente. No metas copias, firmware, datos reales o trazas con identificadores en el commit.
5. Presenta el catálogo y su evidencia para revisión antes de cualquier borrado, servicio o adaptación en el 330Ci. Cuando haya pieza de banco, prueba allí el tipo de escritura con su copia real y deja resultado y fecha antes de usarlo en coche.

El [lote de fichas de Tool32](fichas/LEEME.md) incorpora borrado de averías, ralentí y cinco lecturas en vivo del MS43. Sigue sin haber una prueba física del borrado: antes de usarlo en el coche, el banco tiene que demostrar una lectura inicial con averías y una lectura posterior sin ellas, con los dos archivos guardados.
