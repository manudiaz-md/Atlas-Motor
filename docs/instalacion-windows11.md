# Instalar TITÁN en otro portátil con Windows 11

TITÁN se instala con un ejecutable, como cualquier programa: «Instalar TITAN 6.0.exe». Lleva todo dentro y comprimido: TITÁN con su Node propio, EDIABAS con todos los SGBD, INPA, NCS Expert con los datos de codificación, WinKFP y el controlador del cable K+DCAN. No necesita internet para instalar.

Después de instalarlo, TITÁN se abre con TITAN.exe, desde el escritorio o el menú Inicio. Se abre en su propia ventana, sin consola ni pestañas del navegador, y deja un icono junto al reloj para volver a abrir la ventana, ir a las carpetas de capturas y copias o cerrar TITÁN.

## 1. Compilar el instalador en el portátil actual

Solo hace falta la primera vez y cada vez que cambie TITÁN.

1. Instala Inno Setup 6 una vez en este portátil. Es gratuito (jrsoftware.org).
2. Desde una consola normal en la carpeta de TITÁN, usa `".\instalador\Compilar instalador.cmd" -SinControlador`. No se consulta ni se exporta FTDI y no se pide elevación. Para incluir FTDI, abre PowerShell como administrador de forma explícita y ejecuta `.\instalador\compilar.ps1` sin ese parámetro.
3. El script comprueba el Node de TITÁN, compila TITAN.exe, pasa las pruebas y compila el instalador. Si alguna prueba falla, no compila. El paquete base se prepara con los archivos versionados de la copia de trabajo y el Node validado, no con todos los archivos locales.
4. El resultado queda en la carpeta «Instalador TITAN» del escritorio: «Instalar TITAN 6.0.exe», uno o varios «Instalar TITAN 6.0-1.bin» si el paquete es grande, y «Huellas TITAN 6.0.txt» con la huella SHA-256 de cada archivo.

Para incluir tus capturas, copias de módulos y pruebas de banco, añade `-IncluirDatos` explícitamente. Para otra versión, `-Version 6.1`. Sin FTDI, el asistente no ofrece su componente ni configura COM1 automáticamente. La instalación (no la compilación sin controlador) sigue requiriendo administrador por las rutas del sistema.

El instalador contiene software de BMW. Se guarda en un USB o en el Drive privado y nunca se sube a GitHub; por eso el script se niega a crearlo dentro de la carpeta del repositorio.

## 2. Instalar en el portátil nuevo

1. Copia la carpeta «Instalador TITAN» entera al portátil (el .exe y los .bin deben estar juntos) y abre «Instalar TITAN 6.0.exe».
2. El asistente, en español, deja elegir entre instalación completa o por componentes.
3. Antes de instalar muestra qué carpetas ya existen. Guarda una copia de cada una en `C:\TITAN respaldos\<fecha>` y, si no puede, no instala nada. Si ya había TITÁN, tus capturas, copias y pruebas se conservan.
4. Instala TITÁN en `C:\TITAN` y los programas BMW en sus rutas de siempre (`C:\EDIABAS`, `C:\EC-APPS\INPA`, `C:\NCSEXPER`, `C:\EC-APPS\NFS`), añade `C:\EDIABAS\BIN` al PATH, instala el controlador del cable y, si el cable está enchufado, lo deja en COM1 con latencia de 1 ms.
5. Al terminar puede abrir el informe de comprobación y TITÁN.

## 3. Comprobar

«Comprobar instalación», en el menú Inicio, no pide administrador ni altera la política de ejecución de PowerShell. Revisa sin tocar el coche: Node propio, EDIABAS.INI (STD:OBD, carpeta de SGBD, sin simulación), OBD.INI (COM1 y USB), PATH, las huellas de apiNET32, Tool32, INPA, NCS Expert y WinKFP, los SGBD del catálogo, los datos de NCS del E46, el cable y las pruebas de TITÁN. Deja «Comprobacion TITAN.html» en el escritorio. Con todo en verde, el portátil está listo para el garaje.

## Cable

Si el cable no estaba enchufado al instalar, o Windows lo cambia de puerto, abre «Configurar cable K+DCAN» desde el menú Inicio con el cable conectado.

## Desinstalar

Desde «Aplicaciones instaladas» de Windows o desde «Desinstalar TITÁN» en el menú Inicio. Quita TITÁN y sus accesos directos. Tus capturas, copias y pruebas de banco se quedan en `C:\TITAN`. Los programas BMW no se quitan, porque otras herramientas los usan; las copias de lo que había antes siguen en `C:\TITAN respaldos`.

## Avisos

Windows SmartScreen puede avisar al abrir el instalador porque no está firmado. Es esperable en un programa propio: «Más información» y «Ejecutar de todas formas».
