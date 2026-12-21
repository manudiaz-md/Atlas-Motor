# Paso 1. Consulta estática de MS43 y MS42

Windows detectó el K+DCAN FTDI 0403:6001 en COM1 con estado OK. Coincide con [OBD] Port=Com1 y Hardware=USB en C:\EDIABAS\BIN\OBD.INI.

En Tool32 4.0.3, al cargar cada archivo de C:\EDIABAS\ECU, Select Job mostró el SGBD y la lista quedó vacía. El panel Results mostró en ambos casos el mensaje EDIABAS Fehler 28 : IFH-0018: INITIALIZATION ERROR. No se ejecutaron trabajos. La causa no está determinada.

| Archivo | SHA-256 | IDENT | FS_LESEN |
|---|---|---|---|
| MS430DS0.prg | 8C4714D638DE8E9D765A86EEC9746495883366D21126A454AB2EF28279E3A523 | Sin listado | Sin listado |
| MS420DS0.prg | 9AF307A32A83667562B0244460160740A8AD42AD16F12AD1B6C56465FD0C258F | Sin listado | Sin listado |

En aquel intento quedaron sin verificar los nombres, tipos, comentarios y conjuntos de resultados de cada trabajo. No se deduce que falten en el archivo.

## Conjunto 0 general

La ayuda local C:\EDIABAS\Doku\English\EDIABAS-EN.chm, apartados 4.4.1 y 4.4.2.1–2, documenta VARIANTE, OBJECT, JOBNAME y JOBSTATUS como APITEXT[] y SAETZE como APIWORD. JOBSTATUS y JOB_STATUS son nombres distintos. No se observó ninguna respuesta de estas DME ni se comprobó la distribución de campos por conjunto.

## Paso 1 bis. Descripción estática de MS430DS0

Según la transcripción de seis fotos de Tool32, MS430DS0 aparece cargado sin IFH-0018 visible. ECU Info indica “MS 43.0 fuer M54 mit EWS 3”, BIP 5.7.0 y revisión 2.0. Estos datos describen el PRG. Las fotos no acreditan una respuesta del vehículo.

### IDENT

Job-Info muestra el comentario “Ident-Daten fuer DME”. Los 20 resultados se comprobaron directamente en Job-Info de la sesión abierta con MS430DS0, sin completar campos a partir de IPO ni DSC. Ninguna fila muestra el número de conjunto.

| Resultado | Tipo | Comentario |
|---|---|---|
| JOB_STATUS | string | Status der Kommunikation (z.B. ACK) |
| ID_BMW_NR | string | BMW-Teilenummer |
| ID_HW_NR | int | BMW-Hardwarenummer |
| ID_COD_INDEX | string | Codier-Index |
| ID_DIAG_INDEX | string | Diagnose-Index |
| ID_BUS_INDEX | string | Bus-Index |
| ID_DATUM_KW | string | Herstelldatum KW |
| ID_DATUM_JAHR | string | Herstelldatum Jahr |
| ID_LIEF_NR | string | Lieferanten-Nummer |
| ID_SW_NR | string | Softwarenummer |
| ID_AI_NR | string | Aenderungsindex |
| ID_PROD_NR | string | Produktionsnummer |
| ID_AIF_VORHANDEN | int | Ist ein AIF vorhanden (0 (nein)/ 1 (ja)) |
| ID_MOTOR | string | Parameter fuer MoTest Motorkennung |
| ID_LAMBDA_STEREO | int | Parameter fuer MoTest 0=Mono, 1=STEREO |
| ID_EML | int | Parameter fuer MoTest 0=Kein EML verb, 1=EML M70, 2=EML M73 |
| ID_LU_MESSUNG | int | Parameter fuer MoTest 1=Laufunruhemessung sonst 0 |
| ID_OBD2 | int | Parameter fuer MoTest 0=ECE, 1=OBD2-Fahrzeug |
| ID_SG_HERSTELLER | int | Parameter fuer MoTest 0=Bosch, 1=Siemens-Fahrzeug |
| ID_EWS_SS | int | Identifikation EWS-Schnittstelle |

El JOB_STATUS literal de IDENT es distinto del JOBSTATUS general del conjunto 0. ACK figura como ejemplo en el comentario. No se observó un valor devuelto, tampoco OKAY. La consulta fue estática, sin recargar el PRG.

### FS_LESEN

Job-Info muestra “Auslesen des Fehlerspeichers” y 48 resultados. F_ANZ_NR indica el número de fallos guardados, F_ORT_NR el código como índice y F_ORT_TEXT el texto. JOB_STATUS aparece con el comentario vacío. Se conservan literalmente los comentarios de F_UW1_TEXT y F_UW1_EINH.

| Resultado | Tipo | Comentario |
|---|---|---|
| JOB_STATUS | string |  |
| F_ANZ_NR | int | Anzahl der gespeicherten Fehler |
| F_ORT_NR | int | Fehlercode des SG als Index |
| F_ORT_TEXT | string | Fehlercode des SG als Text |
| F_HFK | int | Haeufigkeit des einzelnen Fehlers |
| F_LZ | int | Fehlerlogistikzaehler |
| F_ART_ANZ | int | Anzahl der Fehlerarten des SG |
| F_UW_ANZ | int | Anzahl der Umweltbedingungen des einzelnen Fehlers |
| F_ART1_NR | int | Fehlerart 1 Index |
| F_ART1_TEXT | string | Fehlerart 1 Text |
| F_ART2_NR | int | Fehlerart 2 Index |
| F_ART2_TEXT | string | Fehlerart 2 Text |
| F_ART3_NR | int | Fehlerart 3 Index |
| F_ART3_TEXT | string | Fehlerart 3 Text |
| F_ART4_NR | int | Fehlerart 4 Index |
| F_ART4_TEXT | string | Fehlerart 4 Text |
| F_ART5_NR | int | Fehlerart 5 Index |
| F_ART5_TEXT | string | Fehlerart 5 Text |
| F_ART6_NR | int | Fehlerart 6 Index |
| F_ART6_TEXT | string | Fehlerart 6 Text |
| F_ART7_NR | int | Fehlerart 7 Index |
| F_ART7_TEXT | string | Fehlerart 7 Text |
| F_ART8_NR | int | Fehlerart 8 Index |
| F_ART8_TEXT | string | Fehlerart 8 Text |
| F_VORHANDEN | int | Statusbit Fehler vorhanden |
| F_ART_BYTE | int | Fehlerartbyte als Rohwert ausgeben |
| F_UW1_NR | int | Umweltbedingung 1 Index |
| F_UW1_TEXT | string | Umweltbedingung 1 Einheit |
| F_UW1_EINH | string | Umweltbedingung 1 Text |
| F_UW1_WERT | real | Umweltbedingung 1 Wert |
| F_UW2_NR | int | Umweltbedingung 2 Index |
| F_UW2_TEXT | string | Umweltbedingung 2 Text |
| F_UW2_EINH | string | Umweltbedingung 2 Einheit |
| F_UW2_WERT | real | Umweltbedingung 2 Wert |
| F_UW3_NR | int | Umweltbedingung 3 Index |
| F_UW3_TEXT | string | Umweltbedingung 3 Text |
| F_UW3_EINH | string | Umweltbedingung 3 Einheit |
| F_UW3_WERT | real | Umweltbedingung 3 Wert |
| F_UW4_NR | int | Umweltbedingung 4 Index |
| F_UW4_TEXT | string | Umweltbedingung 4 Text |
| F_UW4_EINH | string | Umweltbedingung 4 EINH |
| F_UW4_WERT | real | Umweltbedingung 4 Wert |
| F_UW5_NR | int | Umweltbedingung 5 Index |
| F_UW5_TEXT | string | Umweltbedingung 5 Text |
| F_UW5_EINH | string | Umweltbedingung 5 EINH |
| F_UW5_WERT | real | Umweltbedingung 5 Wert |
| F_HEX_CODE | data | 5 Fehlerbyte |
| F_UW_SATZ | int | Anzahl der Umweltsaetze , Steuerung der Anzeige in der Applikation |

Ninguna ficha especifica los números de conjunto. F_UW_SATZ describe conjuntos de condiciones ambientales. No permite asignar índices de respuesta EDIABAS. No se ha observado el valor de JOB_STATUS ni la distribución de fallos en una lectura real.

### Tabla de referencia y límites

El PDF local de tres páginas muestra FORTTEXTE[6][170] con las columnas ORT, ORTTEXT, UW_1, UW_2, UW_3 y UW_4. La cabecera precisa el nombre de la tabla vista en las fotos. El PDF no identifica el SGBD ni el trabajo. No acredita averías registradas, tipos ni conjuntos de una respuesta. ORT y ORTTEXT no se asignan a resultados de FS_LESEN.

| SGBD | Trabajo | Pendiente de verificar |
|---|---|---|
| MS420DS0 | IDENT | Ficha completa, incluido JOB_STATUS y conjuntos |
| MS420DS0 | FS_LESEN | Ficha completa, incluido JOB_STATUS, contador, código por fallo, texto y conjuntos |

No se ejecutó ningún trabajo para esta revisión.

## Parámetros pendientes del paso 2

- `JOB_STATUS_OK = null`. Capturar el valor literal de `JOB_STATUS` para cada trabajo completado en el 330Ci. No confundirlo con `JOBSTATUS` del conjunto general de EDIABAS; si las respuestas de los dos trabajos difieren, no fijar un valor común sin revisarlo.
- `ESQUEMA_CONJUNTOS = null`. Exportar la ventana de resultados completa de ambos trabajos, incluido el conjunto 0. Anotar dónde aparecen `JOB_STATUS`, `ID_BMW_NR` y `F_ANZ_NR`; contrastar si el contador se repite y si cada `F_ORT_NR` y sus detalles llegan juntos en su propio conjunto. Las fichas estáticas confirman nombres, no esa distribución.
- `ID_BMW_NR`: el filtro provisional admite entre 7 y 11 caracteres decimales. Verificar el valor textual de la respuesta real, incluida longitud y ceros iniciales. `VARIANTE` solo es coherencia con el PRG cargado, no identifica el vehículo por sí sola.

`SIMULADO` y la estructura de las pruebas son datos ficticios. El panel no valida lecturas físicas ni habilita la lectura de fallos con estos parámetros pendientes.

### Reglas de conjuntos (sin valores confirmados)

ESQUEMA_CONJUNTOS sigue en null. Tras la captura, la forma esperada es:

| Trabajo | Reglas |
|---|---|
| IDENT | estado: 'ultimo', 'todos' o número de conjunto; ident: conjunto de ID_BMW_NR. |
| FS_LESEN | estado: la misma regla; contador: número de conjunto o 'en-cada-fallo'; fallos: objeto con desde (primer conjunto con código) y consecutivos: true. |

El estado debe estar exclusivamente en el conjunto indicado por número o por 'ultimo'. 'todos' valida cada JOB_STATUS presente. El puente informa del último conjunto recorrido incluso si no contiene campos admitidos. Cada código debe ocupar un conjunto consecutivo desde el indicado, sin huecos, y el total ha de coincidir con F_ANZ_NR. La regla 'en-cada-fallo' exige el mismo contador en todas las filas de fallo y en ninguna otra; para validar cero hace falta un conjunto que traiga el contador explícito, sin inferir un cero de su ausencia.

### Qué habría que cambiar para habilitar la lectura física tras el paso 2

1. Fijar JOB_STATUS_OK y ESQUEMA_CONJUNTOS en escritorio/ms43.cjs con los datos observados y revisados.
2. Revisar la respuesta 403 que hoy mantiene bloqueado /dme/ident en iniciar.cjs antes de conectar la ruta a la sesión. No habilitar fallos como parte de ese cambio sin revisión aparte.
3. Revisar el throw final de makeSession en escritorio/policy.cjs. La ventana de fallos solo se abre al entregar con éxito IDENT, nunca si el camino físico termina en ese throw.

Rellenar los dos parámetros por sí solo no habilita la lectura física. El panel de fallos sigue desactivado.


## Condiciones de la prueba

Revisión de Rev 5, 21 de diciembre de 2026. **No se abrió Tool32 en esta pasada.**

| Comprobación | Resultado |
| --- | --- |
| Cable al OBD del coche | No se conectó para esta revisión. |
| Contacto del coche | No comprobado; no se pidió poner el contacto. |
| TITÁN cerrado tras la prueba B5 | No comprobado: la validación B se detuvo porque `C:\Users\mds\Titan-Rev5` ya existía y no se sobrescribió. |
| C1: cargar MS430DS0 y ver la lista o IFH-0018 | No ejecutado: faltó B5. |
| C2: repetir con contacto y cable al coche | No ejecutado: no hubo resultado de C1. |
| C3: resultados de IDENT, FS_LESEN y JOB_STATUS | No verificados de nuevo. Las fichas anteriores conservan su procedencia y no sustituyen esta comprobación. |

No se ejecutó ningún trabajo ni se modificaron EDIABAS.INI, OBD.INI o el puerto.
