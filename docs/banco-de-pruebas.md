# TITÁN · Banco de pruebas (especificación de fase 2)

**Estado:** análisis local de CSV disponible. El resto de esta ficha describe el alcance previsto.

## Disponible ahora: análisis local con CSV

Desde **Banco de pruebas → Analizar y comparar CSV**, importa una captura de datos en vivo del taller, añade otra para comparar o prueba el ejemplo ficticio. La página mide la frecuencia a partir del tiempo del CSV y busca el tramo correspondiente al protocolo elegido. No inventa una señal que falte. La temperatura, la tensión, el combustible y las condiciones declaradas se usan para advertir cuándo una comparación no es válida. La huella que se puede anotar aquí es declarada: no certifica que un BIN estuviera cargado en la DME.

La página funciona sin internet. No se conecta a ningún dispositivo, no modifica los CSV y no escribe en módulos. La descarga opcional guarda un resumen JSON local, con métricas y avisos pero sin las filas crudas del CSV. La detección del tramo ocurre sobre un archivo existente, no es inicio o fin de grabación en vivo. Quedan aparte el registrador DS2 físico, su comparación real con EDIABAS y la vinculación a una copia comprobada de la DME. Sin señales suficientes no se calculan consumo, potencia ni par.

**Objetivo:** grabar pruebas repetibles, analizarlas, proponer mejoras de consumo y prestaciones, validarlas en emulador y banco, y comparar el antes y el después. Cada prueba queda ligada a la versión exacta del BIN que llevaba el coche.

1. **Protocolos fijos**, con instrucciones en español en pantalla:
   - **Ralentí en caliente:** 2 minutos, refrigerante a 80 °C o más.
   - **Crucero a velocidad constante en 5.ª (consumo):** a 90 y a 120 km/h, en condiciones que lo permitan legalmente.
   - **Aceleración a fondo en 3.ª (prestaciones):** de 2000 a 6500 rpm. Solo en circuito o en banco de rodillos, nunca en vía pública.
   - **Arranque en frío.**

   Cada protocolo define qué datos graba y durante cuánto tiempo, y las condiciones para que la prueba sea válida: temperatura del motor, tensión y ausencia de averías activas.
2. **Grabación sin tocar el portátil al volante:** inicio y fin automáticos por condición (por ejemplo, mariposa por encima del 95 % para la aceleración o velocidad estable para el crucero) y aviso sonoro al empezar y al terminar.
3. **Datos por prueba**, a la mayor frecuencia que permita el canal, anotando la frecuencia real: rpm, carga, caudal de aire, tiempo de inyección, sonda lambda y correcciones de mezcla, avance y retardo por picado por cilindro, VANOS de admisión y escape (consigna y real), mariposa y pedal, temperaturas de aire y refrigerante, velocidad y tensión. Las mediciones decidirán si bastan los `STATUS_*` de EDIABAS o hace falta el protocolo directo de la MS43.
4. **Ficha de prueba:** `pruebas de banco/AAAA-MM-DD HHMM <protocolo>.json` y `.csv` con protocolo, condiciones, IDENT del módulo y huella SHA-256 del BIN cargado en la DME, tomada de la copia automática. Sin bastidor. Si no hay copia del BIN verificada, no se afirma qué BIN llevaba el coche.
5. **Análisis automático en español:** picado y retardo por cilindro; mezcla pobre o rica en carga; correcciones de mezcla fuera de rango; VANOS que no sigue su consigna; consumo estimado por tiempo de inyección en crucero; potencia y par estimados en la aceleración a partir de la masa del coche, relación de 3.ª, grupo final (ZF S5D 320Z, 2,93 o 3,38 según [Hardware](../paginas/hardware.html)) y diámetro de rueda. Estos datos serán editables y se declararán en la ficha; los resultados son estimaciones, no medidas certificadas.
6. **Comparación:** superponer gráficas de dos o más pruebas del mismo protocolo y mostrar tabla de diferencias. Avisar cuando las condiciones no sean comparables (temperatura, tensión, combustible distinto).
7. **Propuesta de mejora:** vincular cada cambio propuesto en mapas de la versión de DME al dato que lo motiva (módulos de mapas y firmware de Performance). El candidato pasará por comprobaciones de integridad y emulación. Nada se graba automáticamente: rigen la copia verificada de la sesión, 13 V o más con cargador y primera prueba en la DME de banco.
8. **Historial:** línea temporal por coche con cada BIN, cada prueba y su resultado para distinguir qué cambió y qué efecto produjo.
9. **Pruebas previstas:** protocolos con datos simulados; inicio y fin automáticos; ficha con huella de BIN; aviso de condiciones no comparables; potencia estimada con valores conocidos; ninguna propuesta llega a grabarse sin comprobaciones de integridad, emulador y regla de escritura.
