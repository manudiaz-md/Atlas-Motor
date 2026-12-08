# Identificar firmware en local

Abre TITÁN → Performance → Identificar firmware. Admite lecturas completas de 512 KiB y parciales de calibración de 64 KiB. Comprueba el campo de seis caracteres exacto donde lo sitúan las definiciones [MS4X de la MS43](https://github.com/ms4x-net/ms43/tree/main/definitions): 0x70042 en completo y 0x42 en parcial. No busca cadenas parecidas por todo el archivo.

Perfiles base reconocidos: MS430037, MS430055, MS430056, MS430064, MS430066 y MS430069. Indica el XDF de serie correspondiente al tamaño, sin descargarlo automáticamente. Extended Load, MS43X y otros parches pueden precisar otra definición; el identificador de seis caracteres no los distingue. El lector de tablas de TITÁN mantiene su restricción anterior a un programa MS430069 comprobado; este módulo amplía la identificación, no la interpretación de mapas.

«Guardar solo el resumen» descarga versiones, tamaños, enlaces oficiales y el resultado de comparación. No contiene archivos BIN, nombres de archivo, VIN ni datos de inmovilizador. No verifica el checksum de ECU ni autoriza flashear. Mismo número base no implica que ambas configuraciones o sus tablas sean intercambiables.

## Extensión MS42 0110C6

La [definición MS4X de MS42](https://github.com/ms4x-net/ms42#definition-files) usa una disposición distinta: 512 KiB completos o 32 KiB de calibración, con zona de calibración que comienza en 0x48000 en el BIN completo. No se aplica el desplazamiento de MS43. El lector identifica el perfil 0110C6 mediante campos de la cabecera que se comprobaron contra el [BIN público E46 M52TUB25 EU3 LHD](https://github.com/ms4x-net/ms42/blob/main/firmware/Siemens_MS42_0110C6_E46_M52TUB25_EU3_LHD.bin). Para el completo exige que el programa concuerde también; si aparecen indicios contradictorios, no asigna definición. Un parcial no puede acreditar el programa que lleva la ECU.

Esta extensión es solo para identificar la versión. No activa el lector de mapas de MS42, no interpreta MS45/MSS54, no lee el VIN y no calcula ni fija checksums.
