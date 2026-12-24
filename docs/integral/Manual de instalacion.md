# TITÁN 8.1 Integral · Manual de instalación

## Qué instala
TITÁN, motor de diagnóstico, API local, servidor MCP, Node 22 (propio), controlador FTDI WHQL 2.12.36.20,
asistente de herramientas BMW, autodiagnóstico, Centro de control IA y documentación.

**No incluye** BMW Standard Tools, EDIABAS, INPA, Tool32, NCS Expert, WinKFP, NCS Dummy ni SP-Daten: no se ha
encontrado una fuente autorizada para descargarlos ni hay permiso para redistribuirlos.

## Requisitos
Windows 10 (1809 o posterior) u 11 de 64 bits. No necesita Internet.

## Pasos
1. Ejecuta `TITAN 8.1 Integral MCP Setup.exe`. Windows puede avisar de que el editor es desconocido: el
   instalador no está firmado. Comprueba antes su SHA-256 contra `SHA256.txt`.
2. Deja marcada la instalación del controlador FTDI si aparece. Pide permiso de administrador.
3. Se instala en `%LOCALAPPDATA%\Programs\TITAN Integral`. Tu instalación anterior no se toca.
4. Si tienes un soporte legítimo de las herramientas BMW, abre Inicio › TITAN Integral ›
   **Asistente de herramientas BMW**. En esa ventana:

   ```powershell
   & "$env:LOCALAPPDATA\Programs\TITAN Integral\asistente-bmw\asistente-bmw.ps1" -Carpeta "D:\mis instaladores BMW"
   ```
   ```powershell
   & "$env:LOCALAPPDATA\Programs\TITAN Integral\asistente-bmw\asistente-bmw.ps1" -ConfigurarEdiabas -Puerto COM1
   ```
5. Pon el cable K+DCAN en COM1 (Administrador de dispositivos › puerto › Configuración avanzada) y la latencia en 1 ms.
6. Ejecuta **Autodiagnóstico**.

## Huellas fijadas
TITÁN solo ejecuta los PRG, `apiNET32.dll` y programas BMW cuyo SHA-256 coincide con `escritorio\config.json`.
Con otra versión de las herramientas el autodiagnóstico lo indicará y la lectura real quedará bloqueada hasta
revisar esa versión y registrar sus huellas.

## Datos anteriores
Las copias e informes de `TITAN Rev 8 Pruebas` permanecen en su carpeta. Para conservarlos en la nueva
instalación, copia sus carpetas `copias`, `capturas`, `informes`, `Conocimiento` y `pruebas de banco`.
