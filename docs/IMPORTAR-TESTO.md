# Importación inicial de TestO

Abre Performance → Importar TestO. Primera fila: encabezados. Segunda: unidades. Separador: punto y coma. Se admiten decimales con punto o coma, cabeceras entrecomilladas, BOM de UTF‑8 y saltos LF o CRLF. Límite: 1 MiB y 10.000 muestras. No se presume que todos los perfiles DS2 o TestO usen estos encabezados. No admite TunerPro RT, Excel, ADX ni captura directa.

El ejemplo reconstruye, como CSV, las 11 filas ficticias de «4_Muestra_Telemetria_TestO» del Excel MS43 v2. No es una captura del coche. El formato y el cálculo se han verificado con esa muestra.

El informe guarda las unidades, la procedencia declarada, los datos reconocidos y la diferencia entre valor real y consigna. Por árbol calcula el error absoluto medio, la **raíz del error cuadrático medio (RMSE)** y el punto con mayor error absoluto. Las muestras se emparejan por fila y solo cuando existen ambos valores en grados de cigüeñal. Si una señal no está o no hay pareja, no se inventa. No interpola discontinuidades. El aviso de pausa a partir de 0,5 s es una pista de calidad de registro, no una alarma mecánica ni un umbral de seguridad del motor.

«Engine load» se conserva como carga genérica; no se reemplazan con ella maf_ti, maf_iga ni maf_ivvt. Se distinguen esos tres nombres si se exportan como canales específicos. El integrador lambda de un banco se conserva como porcentaje, no como una medición de lambda o AFR. Correcciones de encendido y cifras orientativas del Excel no se convierten en reglas automáticas de calibración. Una diferencia de seguimiento no demuestra desgaste de retenes, ni autoriza a cambiar un mapa. El JSON todavía no se asocia automáticamente a los BIN.
