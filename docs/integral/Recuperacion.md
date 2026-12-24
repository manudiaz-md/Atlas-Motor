# Instrucciones de recuperación

- **Volver a la versión anterior:** `TITAN Rev 8 Pruebas` sigue instalada; usa su acceso directo.
- **Reinstalarla:** `Escritorio\TITAN Desarrollo\copia-seguridad` contiene su instalador, un ZIP de la carpeta
  instalada, el código original y `SHA256.txt`.
- **Desinstalar TITAN Integral:** Configuración › Aplicaciones. Las copias, sesiones e informes no se borran.
- **PIN olvidado:** detén el servicio y borra `%LOCALAPPDATA%\TITAN\ia\propietario.json`; se pedirá uno nuevo.
- **Revocar todos los clientes:** detén el servicio y borra `clientes.json` y `token-local` de esa misma carpeta.
- **Servicio bloqueado:** reinicia Windows, o termina el proceso cuyo PID figura en `servicio.json`.
- **EDIABAS:** el asistente guarda `EDIABAS.INI` y `OBD.INI` como `*.titan-FECHA.bak` antes de cambiarlos.
