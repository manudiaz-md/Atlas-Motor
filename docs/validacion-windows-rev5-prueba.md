# Validación aislada en Windows: TITÁN Rev 5 prueba

Revisión de la instantánea de main 7951635, después de fusionar el PR #12.
Windows 10 Pro 22H2, compilación 19045. No se conectó el coche, no se
ejecutó ningún trabajo contra una unidad y no se tocaron otras instalaciones.

| Control | Resultado |
| --- | --- |
| B1. Instalación aislada | Se desplegó la instantánea exacta en C:\Users\mds\Titan-Rev5-prueba. Como el instalador normal requiere Windows 11, se usó la copia portátil: Node verificado por huella y lanzador nativo compilado. El acceso «TITÁN Rev 5 prueba» del Escritorio abrió la copia. |
| B2. Ejecución | En modo Simulación se identificaron Luces y Confort y se generó un informe local en HTML y PDF. |
| B3. Informe y pantalla | Los estados coinciden: cuatro módulos leídos, dos parciales y dos sin respuesta. Luces muestra «lectura no confirmada», no «sin averías». La etiqueta es «Copia guardada», el PDF acorta las huellas en el cuerpo y el anexo separa «Texto original de BMW» de «Datos de TITÁN». Cuadro, Frenos y Climatización muestran sus referencias de diagnóstico simuladas. El panel identifica Simulación y ofrece solo análisis en la pantalla de reprogramación. |
| B4. Repeticiones | Tras la identificación inicial de Luces se hicieron dos repeticiones en la misma sesión: no cambió la ruta ni la huella y quedó un solo JSON. |
| B5. Cierre | Se cerró la ventana de la prueba, se detuvieron solo el lanzador y el runtime de la carpeta aislada y se comprobó su ausencia por la lista de procesos de Windows. Tampoco aparecieron Tool32, EDIABAS ni IFHSRV32. La apertura gráfica del Administrador de tareas no se completó al expirar el permiso de control de escritorio. |
| C1–C4. Tool32 | No se abrió una nueva sesión gráfica tras el bloqueo anterior; no se ejecutó ningún trabajo. Se cotejaron las fichas estáticas ya documentadas de MS430DS0. IDENT y FS_LESEN listan JOB_STATUS de tipo string. En IDENT, ACK es solo un ejemplo del comentario; no hay valor devuelto observado en esta prueba. JOB_STATUS de cada trabajo no es el JOBSTATUS general del conjunto 0. |

El PDF de evidencia y sus cuatro páginas renderizadas permanecen en la
instalación aislada. El estado de la interfaz, el informe y el único respaldo
de Luces acreditan esta prueba en simulación, no compatibilidad con un módulo
físico ni una verificación gráfica nueva de Tool32.
