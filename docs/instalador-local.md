# Instalador local de TITÁN para Windows 11

`instalador/TITAN.iss` es un proyecto de Inno Setup **solo para TITÁN**. Instala por usuario en `%LOCALAPPDATA%\Programs\TITAN`, sin elevar privilegios. Crea un acceso de menú Inicio a `TITAN.exe` y ofrece un segundo acceso opcional a `TITAN.exe --agente`. El menú Inicio también incluye **Primeros pasos** (HTML) y **Primeros pasos (PDF)**. En la última pantalla, **Configurar con ayuda de la IA** abre únicamente el lanzador local TITÁN Agente y **Ver primeros pasos** abre el HTML local. Se marca la primera si se detecta Claude Desktop en una de las rutas por usuario conocidas; en caso contrario se marca la guía. Las instalaciones de Microsoft Store o en ubicaciones personalizadas pueden no detectarse. Esta detección no prueba conexión ni modifica Claude Desktop. Ambas opciones se pueden desmarcar y se omiten en modo silencioso.

## Insumos y compilación

Se necesita Inno Setup 6.3 o posterior, ya instalado de una fuente de confianza. No se descarga automáticamente. Esta máquina no tenía ISCC disponible: se comprobó el manifiesto con pruebas estáticas, pero **no se compiló ni se probó un instalador Windows 11**.

1. Prepara una carpeta de *staging* privada y limpia con solo la distribución portátil correspondiente al mismo commit, incluido `runtime/node.exe` y su licencia. Comprueba el SHA-256 del Node incluido y conserva la procedencia de la compilación. No uses la carpeta de trabajo, una instalación anterior, ni directorios con datos. Las entradas `[Files]` contienen la lista explícita de archivos que se instalarán; los documentos marcados como opcionales se omiten si no están en el staging.
2. Usa el `TITAN.exe` compilado a partir del código de lanzador revisado de la misma versión. Verifica su procedencia y huella. No uses un ejecutable de un equipo ajeno ni una copia sin verificar.
3. En una terminal, con rutas absolutas y una salida separada tanto del staging como del repositorio:

```powershell
$stage = 'C:\Users\tuusuario\TITAN staging limpio'
$launcher = 'C:\Users\tuusuario\TITAN binario\TITAN.exe'
$output = 'C:\Users\tuusuario\TITAN instalador salida'
& 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe' "/DStaging=$stage" "/DLauncher=$launcher" "/DOutput=$output" '.\instalador\TITAN.iss'
```

Antes de distribuir, revisa el contenido, calcula SHA-256 del resultado y prueba instalación y desinstalación en un Windows 11 limpio con la cuenta del usuario, sin conectar el coche. El ZIP portátil y el instalador no son el mismo artefacto.

## Límites deliberados

- No empaqueta EDIABAS, INPA, NCS Expert, WinKFP, datos BMW, controladores ni licencias de terceros. Concordancia con el software BMW instalado por el usuario se comprueba por separado con los controles de TITÁN.
- No incluye capturas, copias, configuraciones privadas, registros ni pruebas de banco. No migra datos de otras versiones. La desinstalación no borra archivos generados por el usuario.
- No cambia el PATH, el registro, el puerto COM, los controladores ni la política de PowerShell. No añade tareas automáticas. Al terminar solo abre la guía o TITÁN Agente si se elige la opción correspondiente.

Referencia del compilador: [Inno Setup: instalación sin privilegios administrativos](https://jrsoftware.org/ishelp/topic_setup_privilegesrequired.htm) y [arquitecturas compatibles](https://jrsoftware.org/ishelp/topic_setup_architecturesallowed.htm).

El empaquetador portable también admite `--con-lanzador`: compila únicamente TITAN.exe con el compilador de Windows verificado, ejecuta su autocomprobación sin abrir ventana ni servidor y lo incluye junto al Node fijado. Desde el ZIP, abre TITAN.exe para el taller normal o ejecuta TITAN.exe --agente para pedir el PIN en una ventana enmascarada y abrir el panel de aprobación mediante el enlace local de un solo uso. Esta opción no instala controladores ni redistribuye los programas BMW.
