# TITÁN 8.1 Integral · Manual de instalación

## Qué instala
- TITÁN, motor de diagnóstico, API local, servidor MCP, Node 22 (propio), Centro de control IA, autodiagnóstico y
  documentación.
- Controlador FTDI WHQL 2.12.36.20 para el cable K+DCAN, si falta.
- **En el paquete completo:** EDIABAS, INPA 5.0.6, Tool32, NCS Expert, WinKFP y los datos que los acompañan,
  tomados de la copia del propietario. Este paquete es solo para su equipo: no lo publiques ni lo compartas.

NCS Dummy no está incluido.

## Requisitos
Windows 10 (1809 o posterior) u 11 de 64 bits. No necesita Internet.

## Pasos
1. Ejecuta `TITAN 8.1 Integral MCP Setup.exe`. Windows puede avisar de que el editor es desconocido: el
   instalador no está firmado. Comprueba antes su SHA-256 contra `SHA256.txt`.
2. Deja marcada la opción de los programas BMW. Van a `C:\EDIABAS`, `C:\EC-APPS\INPA`, `C:\EC-APPS\NFS` y
   `C:\NCSEXPER`. No se sobrescribe ningún archivo que ya exista.
3. Deja marcado el controlador FTDI si aparece. Pide permiso de administrador.
4. TITÁN se instala en `%LOCALAPPDATA%\Programs\TITAN Integral`. Tu instalación anterior no se toca.
5. Al terminar, enchufa el cable K+DCAN al PC y deja marcado «Preparar el cable». TITÁN busca el puerto, lo
   apunta en EDIABAS y pone la latencia en 1 ms. Puedes repetirlo en TITÁN › Revisar conexión.
6. Ejecuta **Autodiagnóstico** desde el menú Inicio de Windows › TITAN Integral.

## Al desinstalar
Se quita TITÁN. Los programas BMW y sus datos se conservan, porque pueden contener codificaciones y trabajos tuyos.

## Huellas fijadas
TITÁN solo ejecuta los PRG, `apiNET32.dll` y programas BMW cuyo SHA-256 coincide con `escritorio\config.json`.
Con otra versión de las herramientas el autodiagnóstico lo indicará y la lectura real quedará bloqueada hasta
revisar esa versión y registrar sus huellas.

## Datos anteriores
Las copias e informes de `TITAN Rev 8 Pruebas` permanecen en su carpeta. Para conservarlos en la nueva
instalación, copia sus carpetas `copias`, `capturas`, `informes`, `Conocimiento` y `pruebas de banco`.

## Cómo moverte por TITÁN

El inicio tiene seis iconos. Arriba está siempre el menú con las mismas zonas.

| Zona | Para qué |
|---|---|
| Leer el coche | Identifica todos los módulos y lee sus averías |
| Averías y soluciones | Plan de reparación por orden |
| Codificar | Luces, cierre y opciones; probar componentes; llaves; copias |
| Mapas y rendimiento | Leer, ver y preparar mapas MS42 y MS43 |
| Asistente IA | Conectar tu IA |
| Más | Programas BMW, ayuda, ajustes y práctica sin coche |

Lee también `Novedades y mejoras.pdf`: se abre al terminar la instalación.
