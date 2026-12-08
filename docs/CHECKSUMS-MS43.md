# Comprobación de integridad MS43 · perfil inicial

En Performance → Verificar checksums, selecciona una lectura completa de 512 KiB. El lector exige el identificador MS430069 en la calibración y el programa y compara los descriptores y punteros con los del [BIN de fábrica de referencia](https://github.com/ms4x-net/ms43/blob/main/firmware/Siemens_MS43_MS430069_E46_M54B30_EU4_LHD.bin). Si no coinciden, no calcula ni presupone compatibilidad. Los parciales quedan «no verificados» porque no incluyen el programa con los parámetros de verificación.

Implementación de solo lectura contrastada con [MS4X: documentación de checksums](https://www.ms4x.net/index.php?title=MS43#Checksums) y con el [análisis independiente de rudywolf del código de fábrica](https://github.com/therudywolf/MS4X/blob/main/tools/ms4x_core.py). Se comprueban dos CRC16 con su semilla y bloques y dos sumas de monitorización de palabras de 16 bits en intervalos específicos. Los cuatro cálculos se realizan sobre el archivo intacto; no se corrigen ni se sustituyen valores antes de comprobarlos.

- El polinomio reflejado no basta para definir un CRC: la semilla y los intervalos importan.
- Una coincidencia no demuestra origen ni cubre todos los bytes. La comprobación de arranque no está incluida.
- El informe JSON no contiene el BIN y no genera una calibración corregida. No autoriza escribir ni elimina protecciones. Compatibilidad con la centralita real y diagnóstico mecánico son comprobaciones separadas.
