# Conectar una IA con TITÁN

Todo es local y sin cuotas de TITÁN. La suscripción o el modelo de IA los pone cada cliente.

## Primero: tu PIN
Abre **Centro de control IA** y elige un PIN de 6 a 12 cifras. Es lo único que autoriza una escritura en el
vehículo. No lo escribas en un chat ni lo guardes en una carpeta a la que la IA tenga acceso.

## Claude Desktop y otros clientes stdio
Añade a `%APPDATA%\Claude\claude_desktop_config.json` (cambia USUARIO):

```json
{
  "mcpServers": {
    "titan": {
      "command": "C:\\Users\\USUARIO\\AppData\\Local\\Programs\\TITAN Integral\\runtime\\node.exe",
      "args": ["C:\\Users\\USUARIO\\AppData\\Local\\Programs\\TITAN Integral\\ia\\stdio.cjs"]
    }
  }
}
```
Reinicia el cliente. El servicio arranca solo; no hace falta abrir la aplicación.

## Claude Code

```powershell
claude mcp add titan -- "$env:LOCALAPPDATA\Programs\TITAN Integral\runtime\node.exe" "$env:LOCALAPPDATA\Programs\TITAN Integral\ia\stdio.cjs"
```

## Streamable HTTP (modelos locales y otros clientes)
URL `http://127.0.0.1:47846/mcp`, cabecera `Authorization: Bearer <token>`. Crea el token en el Centro de control;
puedes revocarlo en cualquier momento. La API REST está en `/api/v1/tools` y su descripción en `/openapi.json`.

## ChatGPT
ChatGPT **no puede conectarse a localhost**. Según la información pública consultada el 24-12-2026, exige un
servidor HTTPS público (o su túnel seguro) y, si hay autenticación, OAuth; no admite un token escrito a mano.
TITÁN **todavía no implementa OAuth**, así que la conexión con ChatGPT **no está soportada ni probada**.
No publiques el puerto de TITÁN sin autenticación. Las condiciones cambian: compruébalas en la ayuda de OpenAI.

## Acceso remoto para clientes que admiten token
No abras el puerto en el router. Usa un canal cifrado sin coste, por ejemplo un túnel SSH:

```powershell
ssh -N -L 47846:127.0.0.1:47846 usuario@equipo-del-taller
```
O una red privada (p. ej. Tailscale) con un proxy HTTPS. En ese caso añade el nombre del host a
`%LOCALAPPDATA%\TITAN\ia\hosts.json` (lista JSON). Un token por cliente, y revócalo cuando deje de usarse.

## Qué puede hacer la IA
Leer, grabar, analizar, comparar, simular y preparar sin pedir confirmaciones. Las lecturas reales necesitan
tensión medida (la DME, o declarada por ti en el Centro de control). Las escrituras esperan tu PIN. Hoy la única
escritura que el motor contempla es el borrado de averías, y en el coche sigue bloqueada por las reglas del taller
mientras la lectura en vehículo no esté validada.

## Límite de la protección
El token y el PIN impiden aprobar desde las herramientas MCP y la API. No protegen frente a un programa con control
total de tu sesión de Windows (por ejemplo, un asistente con terminal o que maneje el escritorio): ese programa podría
borrar `propietario.json`. Con un asistente así, no le des permiso para tocar `%LOCALAPPDATA%\TITAN`.
