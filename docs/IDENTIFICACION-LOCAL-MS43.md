# Identificación local MS43 en Windows (para revisión)
 
El HTML normal conserva el modo sin conexión. El instalador per-user abre la variante de escritorio: el navegador usa el motor local, ligado únicamente a 127.0.0.1, con token de sesión, validación de origen y sin CORS. El único endpoint que toca la interfaz del vehículo es POST /api/identificar. Acepta exclusivamente un COM ya enumerado por Windows. Su comando nativo fijo es IDENT por STD:OBD con el fichero MS430DS0.PRG de una instalación BMW autorizada en C:\EDIABAS\ECU. No hay API de comandos arbitrarios.
 
- No pide averías, no las borra, no cambia codificación ni escribe en la ECU. No usa datos de identificación para autorizar otras operaciones, ni para rellenar la regla de 13 V.
- La primera consulta descarga [EdiabasLib binaries_20260607](https://github.com/uholeschak/ediabaslib/releases/tag/binaries_20260607) solo si la definición BMW ya está presente. Tamaño esperado: 90104957 bytes. SHA-256: `79800aa79c172933f74eda7b618d6e63fb6768238ab6e31437aab372aba278f4`. La copia en caché también se comprueba, y solo se extrae su carpeta EdiabasTest. No se distribuye el ejecutable ni el PRG.
- Solo se confirma una identificación si el proceso termina correctamente y la respuesta tiene exactamente una sección IDENT, JOB_STATUS OKAY y algún identificador útil. Respuestas vacías, parciales, contradictorias y puertos ocupados o ausentes no confirman comunicación. Ni el VIN ni la salida bruta se devuelven a la interfaz; el temporal se limpia.
- Pruebas automáticas con respuestas ficticias. Falta validar en Windows x64 con .NET Framework 4.8 y con K+DCAN conectado a una MS43. No usar para la primera prueba física hasta revisar el código y confirmar el archivo de diagnóstico correcto.
 
La emulación es una función separada y trabaja en copias de archivos, sin conexión al coche. La descarga de sus dependencias se verifica por huella y no recibe datos del vehículo.

## Instalador y distribución

`python herramientas/preparar-zip.py TITAN-Windows.zip` empaqueta solo el manifiesto de distribución, sin `.git`, `node_modules`, perfiles de diagnóstico BMW ni ejecutables externos. El instalador solo copia archivos del manifiesto y no requiere elevación. Tanto el instalador como el acceso directo usan `ExecutionPolicy Bypass` **solo para su proceso PowerShell**, sin cambiar la política permanente de Windows: el script continúa sin firma, por lo que debe proceder de esta distribución revisada.

El workflow Windows prueba instalación y arranque con usuario estándar temporal, sin cable ni centralita. Que pase no demuestra comunicación física: documentar el modelo, tipo de consulta y resultado en el PR tras la primera lectura. No publicar la respuesta bruta, VIN ni números de serie.


## Huella del ZIP de CI

El workflow genera un ZIP reproducible y usa ese mismo archivo, sin volver a empaquetarlo, para la prueba de instalación. Solo si la instalación pasa, publica el ZIP y `SHA256.txt` como artefacto `TITAN-Windows-IDENT`. La huella que publica es la del ZIP interior `TITAN-Windows.zip`, no la del archivo exterior que descarga GitHub Actions. En PowerShell se puede contrastar con `Get-FileHash .\TITAN-Windows.zip -Algorithm SHA256`. El resumen del run indica el commit probado.
