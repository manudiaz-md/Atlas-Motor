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

## ChatGPT, Claude web y cualquier IA en la nube
Estas IA no pueden ver `localhost`: necesitan una dirección HTTPS. TITÁN les ofrece MCP con OAuth 2.1 (PKCE y
registro automático), el acceso estándar del protocolo. Funciona en un puerto aparte, el **47847**, que solo sirve
el MCP y el inicio de sesión. El Centro de control y la API nunca salen por él.

1. Crea un túnel HTTPS que apunte a `http://127.0.0.1:47847` y conserve el nombre de host público. **No lo apuntes
   a 47846** ni abras puertos en el router.
2. En el Centro de control, apartado **Conectar ChatGPT, Claude y otras IA desde Internet**, escribe la dirección
   `https://…` del túnel y tu PIN.
3. En la IA, añade un servidor MCP personalizado con `https://…/mcp` y autenticación OAuth. En ChatGPT se añade
   desde Plugins › Add custom MCP server.
4. Se abrirá una página con un código de 6 letras. Escríbelo en el Centro de control de tu PC, junto con tu PIN, y
   elige si esa IA puede leer el coche o preparar cambios.

**Nunca escribas el PIN en la página del túnel ni en la IA.** Para cortar el acceso, revoca el cliente o deja la
dirección vacía. Si el túnel cambia de dirección, hay que conectar de nuevo.

Probado con el cliente OAuth del SDK oficial de MCP en este equipo. Con ChatGPT y Claude web, pendiente de probar a
través de un túnel. El plan de cada servicio puede limitar los servidores MCP personalizados.

## Qué puede hacer la IA
Leer, grabar, analizar, comparar, simular y preparar sin pedir confirmaciones. Las lecturas reales necesitan
tensión medida (la DME, o declarada por ti en el Centro de control). Las escrituras esperan tu PIN. Hoy la única
escritura que el motor contempla es el borrado de averías, y en el coche sigue bloqueada por las reglas del taller
mientras la lectura en vehículo no esté validada.

## Límite de la protección
El token y el PIN impiden aprobar desde las herramientas MCP y la API. No protegen frente a un programa con control
total de tu sesión de Windows (por ejemplo, un asistente con terminal o que maneje el escritorio): ese programa podría
borrar `propietario.json`. Con un asistente así, no le des permiso para tocar `%LOCALAPPDATA%\TITAN`.
