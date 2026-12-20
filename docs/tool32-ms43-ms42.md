# Paso 1. Consulta estática de MS43 y MS42

Windows detectó el K+DCAN FTDI 0403:6001 en COM1 con estado OK. Coincide con [OBD] Port=Com1 y Hardware=USB en C:\EDIABAS\BIN\OBD.INI.

En Tool32 4.0.3, al cargar cada archivo de C:\EDIABAS\ECU, Select Job mostró el SGBD y la lista quedó vacía. El panel Results mostró en ambos casos el mensaje EDIABAS Fehler 28 : IFH-0018: INITIALIZATION ERROR. No se ejecutaron trabajos. La causa no está determinada.

| Archivo | SHA-256 | IDENT | FS_LESEN |
|---|---|---|---|
| MS430DS0.prg | 8C4714D638DE8E9D765A86EEC9746495883366D21126A454AB2EF28279E3A523 | Sin listado | Sin listado |
| MS420DS0.prg | 9AF307A32A83667562B0244460160740A8AD42AD16F12AD1B6C56465FD0C258F | Sin listado | Sin listado |

Quedan sin verificar los nombres, tipos, comentarios y conjuntos de resultados de cada trabajo. No se deduce que falten en el archivo.

## Conjunto 0 general

La ayuda local C:\EDIABAS\Doku\English\EDIABAS-EN.chm, apartados 4.4.1 y 4.4.2.1–2, documenta VARIANTE, OBJECT, JOBNAME y JOBSTATUS como APITEXT[] y SAETZE como APIWORD. JOBSTATUS y JOB_STATUS son nombres distintos. No se observó ninguna respuesta de estas DME ni se comprobó la distribución de campos por conjunto.
