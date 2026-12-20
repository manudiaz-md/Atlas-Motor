# Agente TITÁN · Instalación opcional

## Uso local

Descomprime el paquete en una carpeta privada de tu usuario, conservando `runtime/node.exe`, `Abrir TITAN Agente.cmd`, `escritorio/agente/servidor-mcp.cjs` y `herramientas`. Abre el agente con ese lanzador. No instala Claude, Ollama ni modelos. No requiere permisos de administrador.

## Claude Desktop (opcional)

Cierra Claude Desktop por completo. Desde PowerShell, en la carpeta de TITÁN:

```powershell
& '.\herramientas\agente claude.cmd' Instalar
```

El instalador verifica el Node local y la sintaxis del servidor. El lanzador .cmd funciona sin cambiar la política de ejecución de PowerShell. Solo si detecta Claude Desktop y su carpeta de usuario, añade `titan` a `mcpServers` en la configuración de Claude para Windows. No abre Claude ni descarga dependencias. El servidor usa stdio y rutas absolutas al paquete; si mueves el paquete, desinstálalo desde la ubicación anterior y vuelve a instalarlo desde la nueva.

Antes de cada cambio guarda una copia local del JSON previo, si existía, en la misma carpeta privada del usuario. No muestra ni transfiere el contenido. Conserva las demás claves y los otros servidores, aunque el JSON puede cambiar de formato. Si encuentra una entrada homónima ajena, una configuración inválida, permisos de archivo no heredados o un recibo previo que no coincide, se detiene sin sobrescribir. Tras instalar, reabre Claude Desktop para cargar la entrada.

Lo que abras o consultes desde un cliente MCP externo puede quedar accesible a ese cliente y al proveedor del modelo. No habilites Claude si no quieres ese intercambio. No añadas credenciales ni concedas accesos adicionales. Ollama queda sin activar.

## Quitar la integración o añadir un acceso local

Con Claude Desktop cerrado y desde el mismo paquete:

```powershell
& '.\herramientas\agente claude.cmd' Desinstalar
```

Solo elimina la entrada TITÁN si coincide exactamente con la registrada por este instalador. Si la has alterado manualmente, se detiene para no borrar nada ajeno. Las demás entradas, el resto de ajustes y las copias anteriores se conservan.

Si no tienes Claude Desktop o no quieres cambiar su configuración, usa el lanzador o crea voluntariamente un acceso en el menú Inicio de Windows:

```powershell
& '.\herramientas\agente claude.cmd' AccesoInicio
```

No cambia la configuración de Claude y rechaza sobrescribir un acceso TITÁN existente.
