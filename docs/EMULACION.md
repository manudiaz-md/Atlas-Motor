# Probar sin grabar · TITÁN 0.6.5

## Desde TITÁN en Windows

1. Abre **TITAN** desde el acceso directo del escritorio. Aunque la interfaz se muestre en el navegador, el motor local se encarga de ejecutar el emulador.
2. En **Performance → Probar sin grabar**, carga dos BIN completos de 512 KiB: la lectura original de esa centralita y la propuesta preparada previamente. TITÁN no crea ni modifica calibraciones. Conserva el original intacto.
3. Pulsa **Ejecutar emulación local**. Si aún no tiene el emulador, TITÁN descarga la versión oficial 0.2.0 y verifica su SHA-256 antes de ejecutarla. Solo necesitas Internet para obtener el emulador la primera vez. Los BIN se procesan en tu ordenador y no se suben a Internet.
4. Consulta el resultado en la misma pantalla. Usa **Descargar informe** si quieres una copia del JSON. El motor conserva el informe y el respaldo en la carpeta de la sesión, dentro de `%LOCALAPPDATA%\TITAN\Sesiones`. Si cambias un BIN, la evidencia anterior ya no corresponde al par abierto.

No tienes que abrir una terminal, descargar el emulador manualmente ni volver a importar el informe. Para emular no conectes el K+DCAN ni el coche: se trabaja únicamente con archivos.

## Qué se comprueba y qué no

TITÁN solo acepta el perfil MS430069 que reconoce su verificador. No admite lecturas parciales ni comprueba el checksum de arranque. Antes de emular, verifica los cuatro checksums soportados de cada BIN y crea copias de respaldo. Si no puede guardar el respaldo, no emula. La batería completa compara los bytes en modo `raw`, sin la corrección interna del emulador, en siete escenarios que incluyen arranques, ralentí, carga parcial y plena carga.

El resultado distingue fallo, cobertura incompleta y comparación completada sin fallos detectados. Un resultado incompleto no pasa; el propio emulador puede dar cobertura incompleta con firmware de serie. Incluso sin fallos detectados, la prueba no demuestra mejoras de potencia, consumo o seguridad, no valida la comunicación con la centralita y **no habilita la escritura**.

## Terminal (opcional, para desarrollo)

Si no usas el motor local, puedes ejecutar la misma comprobación desde la carpeta de TITÁN. En Windows x64 necesitas Node.js, `tar` y el [ZIP oficial de MS43 Emulator v0.2.0](https://github.com/raph559/MS43_EMULATOR/releases/tag/v0.2.0), sin descomprimir:

```text
node herramientas/emular.cjs "original.bin" "propuesta.bin" "MS43Emulator-v0.2.0-win-x64.zip" "evidencia.json"
```

En Linux x64 usa el ZIP Linux y `unzip`. El comando verifica la huella del emulador y deja una carpeta de respaldo junto al JSON, con las huellas, la auditoría y los informes por escenario. No sobrescribe respaldos anteriores. Puedes usar **Importar evidencia** en la interfaz para contrastar ese JSON con los dos BIN abiertos. La evidencia es local, no firmada y no autoriza a grabar. La opción `--arranque` solo hace una comprobación preliminar en caliente; no equivale a la batería completa.

[Referencia técnica del emulador v0.2.0](https://raw.githubusercontent.com/raph559/MS43_EMULATOR/v0.2.0/docs/reference.md).
