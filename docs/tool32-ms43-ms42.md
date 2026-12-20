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

Job-Info muestra el comentario “Ident-Daten fuer DME”. Transcripción parcial de la descripción del propio PRG en Tool32, sin completar campos a partir de IPO ni DSC. Ninguna fila muestra el número de conjunto.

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
| ID_AIF_VORHANDEN | No visible | No visible |

El JOB_STATUS literal de IDENT es distinto del JOBSTATUS general del conjunto 0. ACK figura como ejemplo en el comentario. No se observó un valor devuelto, tampoco OKAY. Falta el resto de la ficha.

### Tabla de referencia y límites

El PDF local de tres páginas muestra FORTTEXTE[6][170] con las columnas ORT, ORTTEXT, UW_1, UW_2, UW_3 y UW_4. La cabecera precisa el nombre de la tabla vista en las fotos. El PDF no identifica el SGBD ni el trabajo. No acredita averías registradas, tipos ni conjuntos de una respuesta. ORT y ORTTEXT no se asignan a resultados de FS_LESEN.

| SGBD | Trabajo | Pendiente de verificar |
|---|---|---|
| MS430DS0 | FS_LESEN | Ficha completa, incluido JOB_STATUS, contador, código por fallo, texto y conjuntos |
| MS420DS0 | IDENT | Ficha completa, incluido JOB_STATUS y conjuntos |
| MS420DS0 | FS_LESEN | Ficha completa, incluido JOB_STATUS, contador, código por fallo, texto y conjuntos |

No se ejecutó ningún trabajo para esta revisión.
