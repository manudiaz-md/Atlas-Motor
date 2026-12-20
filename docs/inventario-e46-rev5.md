# E46 · Inventario de funciones comparables a BMW Scanner 1.4

Contraste estático local de INPA, sin confirmar cobertura de PA Soft. Ningún trabajo ejecutado. Los nombres de la tabla son referencias en los IPO, no contratos del PRG. Los números indican posiciones decimales desde cero en C:\EC-APPS\INPA\SGDAT. El menú C:\EC-APPS\INPA\CFGDAT\E46.ENG asocia MS420 a M52 (43) y MS430 a M54 (45), los cuadros a KOMBI (76), DSC a ASCDSC46 o DSCMK60 (63–64) y clima a KLIMA_5B (75). Un PRG instalado no identifica el módulo del coche.

|Módulo y función|SGBD y referencias locales|Tipo|Reversión|Motor|
|---|---|---|---|---|
|DME identificación|MS420.IPO MS420DS0 @36990 IDENT @39286 y MS430.IPO MS430DS0 @40391 IDENT @44181|Lectura|No aplica|Ambas|
|DME fallos|FS_LESEN pendiente de validar en ambas. FS_LOESCHEN @37544 y @41016 respectivamente|Lectura / borrado es escritura|Sin restauración demostrada del historial|Ambas como referencia de borrado|
|DME datos vivos|STATUS_MOTORDREHZAHL @47554 y @52378|Lectura|No aplica|Ambas|
|DME adaptaciones|MS430.IPO ADAPT_DROSSELKLAPPE_LOESCHEN @42645 y ADAPT_LEERLAUF_LOESCHEN @42964|Escritura|Reaprendizaje no restaura el estado anterior|MS43, MS42 sin confirmar|
|Cuadro identificación y fallos|KOMBI.IPO KOMBI46 @129640 y KOMBI46R @129649. IDENT @135730 y FS_LOESCHEN @132294. Lectura de fallos exacta pendiente|Lectura / escritura|Borrado sin restauración probada|No aplica|
|Cuadro servicio|Mismo IPO. SIA_RESET @135832, OEL_RESET @135843, INSPEKTION_RESET @137016, STEUERN_SIA_RESET @138879. Sin asignar parámetros|Escritura|No demostrada|No aplica|
|Cuadro preferencias|ZEIT_EINHEIT @160820, TEMPERATUR_EINHEIT @160879, SPRACHE @222856. No acreditan trabajo editable|Consulta o cambio por confirmar|Requeriría copia y restauración verificadas|No aplica|
|DSC MK60 diagnóstico|DSCMK60.IPO DSC_MK60 @42389, IDENT @43460, FS_LESEN @42568, FS_LOESCHEN @44723, F_ORT_NR @49807 y F_ORT_TEXT @49820|Lectura / borrado es escritura|Sin restauración probada|No aplica|
|ASC/DSC alternativo|ASCDSC46.IPO DSC_E46 e IDENT @18392. Lectura y borrado de fallos pendientes|Identificación de lectura|No aplica|No aplica|
|Clima|KLIMA_5B.IPO IHKA46, IHKA46_2, IHKA46_3 @151814–151832. IDENT @171723 y FS_LOESCHEN @153624. Lectura de fallos pendiente|Lectura / escritura|Borrado sin restauración probada|No aplica|

## DME y resultados pendientes
C:\EDIABAS\ECU\d_0012.grp coincide con D_0012 @37000 en MS420.IPO y @40401 en MS430.IPO. Falta confirmar cómo resuelve variantes. SHA-256 locales

- d_0012.grp 1976D263FDCC459D5A9DF92E4F42068B9D9E4BA493F33D66BAD94B49B5824582
- MS420DS0.prg 9AF307A32A83667562B0244460160740A8AD42AD16F12AD1B6C56465FD0C258F
- MS430DS0.prg 8C4714D638DE8E9D765A86EEC9746495883366D21126A454AB2EF28279E3A523

MS420.IPO contiene JOB_STATUS @38252 y VARIANTE @42425. MS430.IPO contiene JOB_STATUS @76864 y VARIANTE @43315. No hay asignación demostrada al conjunto 0 o posteriores de IDENT o FS_LESEN. Antes de cambiar la lectura hay que confirmar conjuntos, nombres, contador, código y texto específicos de cada DME con metadatos de BMW y respuestas completas aisladas para cero, uno y varios fallos. No usar referencias del DSC como prueba para la DME.
