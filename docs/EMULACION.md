# Probar sin grabar · TITÁN 0.6.5

1. En **Performance → Probar sin grabar**, carga dos BIN de 512 KiB: la lectura original de esa centralita y la propuesta preparada con una herramienta aparte. TITÁN no crea ni modifica calibraciones. Conserva el original intacto.
2. En un PC Windows x64 con Node.js y `tar` disponibles, descarga el [ZIP oficial de MS43 Emulator v0.2.0](https://github.com/raph559/MS43_EMULATOR/releases/tag/v0.2.0). No lo descomprimas. Desde la carpeta de TITÁN ejecuta:

   ```text
   node herramientas/emular.cjs "original.bin" "propuesta.bin" "MS43Emulator-v0.2.0-win-x64.zip" "evidencia.json"
   ```

   Linux x64 usa el ZIP Linux y requiere `unzip`. El comando comprueba el SHA-256 del paquete y los cuatro checksums soportados de cada archivo antes de emular. Compara los bytes originales en modo `raw`, sin la corrección interna por defecto del emulador. Por defecto ejecuta la batería de siete escenarios del emulador (incluye arranques, ralentí, carga parcial y plena carga). Añade `--arranque` solo para una comprobación preliminar en caliente. Ninguna de las dos mide rendimiento real. Antes de emular, crea automáticamente una carpeta de respaldo junto al JSON, con copias del original y del candidato, sus huellas, la auditoría y el informe o la incidencia. En `diagnostico` se conservan también los informes por escenario y los motivos del emulador. No sobrescribe respaldos anteriores. Si no puede guardar el respaldo, no emula. Borra únicamente sus archivos temporales. Nada se sube a Internet. No conectes el coche: no se necesita ninguna centralita.
3. En la misma pantalla de TITÁN, importa `evidencia.json`. Se cotejan las huellas SHA-256 con los dos BIN abiertos. Cambiar cualquiera invalida la evidencia. La evidencia es local, no firmada y no es una autorización. El detalle se conserva dentro del JSON. El arranque preliminar no equivale a la batería completa.

## Qué permite concluir

La fase distingue fallo, cobertura incompleta y comparación completada sin fallos detectados. Un resultado incompleto no pasa. Un resultado sin fallos no demuestra que dos calibraciones sean equivalentes ni que una mejore potencia, consumo o seguridad. El propio emulador puede dar cobertura incompleta con firmware de serie.

TITÁN solo acepta el perfil MS430069 que reconoce su verificador. No comprueba el checksum de arranque, no acepta parciales y **no permite escribir**, independientemente del resultado. El emulador y los BIN no se incluyen en el paquete. [Referencia de v0.2.0](https://raw.githubusercontent.com/raph559/MS43_EMULATOR/v0.2.0/docs/reference.md).
