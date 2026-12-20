# ZIP completo de uso privado

Este flujo crea una copia de uso personal. El código vive en Git; ni el ZIP ni sus archivos BMW, datos, configuración, controlador o huella deben añadirse al repositorio, a un PR o a una carpeta compartida. Confirma que puedes usar y copiar tu instalación y que el escritorio no se sincroniza con otra cuenta. Si se sincroniza, elige una carpeta local privada fuera del repositorio.

## En el portátil de origen

1. Deja el vehículo desconectado. Trabaja desde una copia limpia de la revisión que quieras empaquetar, con el runtime local verificado, el compilador de Windows y una instalación local de Inno Setup (`ISCC.exe`). No se descargan ni se instalan dependencias.
2. Ejecuta **Crear ZIP completo.cmd** desde `herramientas`. El único paso que puede requerir administrador es la exportación del paquete concreto de FTDI. Si no se puede identificar de forma inequívoca, no se crea un ZIP incompleto.
3. Guarda juntos `TITAN completo 6.0.zip` y `TITAN completo 6.0.zip.sha256`. Comprueba la huella contra el archivo de control después de moverlo. El manifiesto interior verifica tamaños y huellas archivo a archivo; no sustituye la verificación de procedencia del ZIP. Solo se omiten registros y trazas reconocidos. Se conservan configuración, perfiles, bases DATEN/ECU/SGDAT y los directorios vacíos. El manifiesto registra ruta y tamaño de cada exclusión, no su contenido.

## En el nuevo portátil con Windows 11

Descomprime el ZIP en una carpeta local privada y sigue el LEEME del paquete. El instalador comprueba el manifiesto antes de pedir administrador. No cambies ni borres archivos después de extraerlo. Antes de reemplazar software, comprueba el destino y conserva la copia anterior. Un conflicto en COM1 debe resolverse sin reasignar otros dispositivos a ciegas: si no se puede acreditar que está libre, no lo fuerces.

El desinstalador normal quita TITÁN, no las herramientas BMW. El procedimiento separado de retirada debe pedir confirmación por cada instalación y ofrecer el respaldo previo si existe.

## Límites de la validación

Las pruebas con archivos ficticios comprueban el manifiesto y las protecciones sin ejecutar la instalación ni tocar el cable, el registro o las carpetas BMW reales. La compilación de Inno y la primera instalación de extremo a extremo deben comprobarse por separado. Nunca atribuyas a un ZIP un tamaño o una huella hasta generar y verificar ese archivo.
