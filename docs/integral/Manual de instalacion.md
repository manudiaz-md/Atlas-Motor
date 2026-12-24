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
5. Pon el cable K+DCAN en COM1 (Administrador de dispositivos › puerto › Configuración avanzada) y la latencia en
   1 ms. Si usas otro puerto:

   ```powershell
   & "$env:LOCALAPPDATA\Programs\TITAN Integral\asistente-bmw\asistente-bmw.ps1" -ConfigurarEdiabas -Puerto COM3
   ```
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

Las pestañas están arriba y las opciones de cada una, a la izquierda. Solo se ve una pantalla cada vez.

| Pestaña | Para qué |
|---|---|
| Inicio | Leer todo el coche, averías, batería y cable |
| Diagnóstico | Mapa del coche, cada módulo, datos en vivo e informes |
| Codificación | Funciones, trazas y copias de los módulos |
| Mapas | Comparar mapas, checksums y software de la DME |
| Banco de pruebas | Virtual Dyno y grabaciones CSV |
| IA | Agente y Centro de control IA |
| Ajustes | Conexión, simulación, programas BMW y actualizaciones |
