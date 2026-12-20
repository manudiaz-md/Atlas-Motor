# Agente TITÁN · consulta en ChatGPT Desktop

Paquete privado, para un hilo que se ejecuta **en ChatGPT Desktop en el mismo Windows que usa TITÁN** y con el mismo usuario. Claude tiene su conector propio. Este paquete ejecuta el MCP local con el perfil `--chatgpt`; no abre EDIABAS, no da acceso a un cable, no aprueba ni ejecuta operaciones. Usa el endpoint de consulta y una credencial distinta a la de Claude, generada por TITÁN y guardada fuera del paquete. No hay túneles ni conexiones entrantes desde internet.

El instalador de plugins y el ejecutor local deben admitir stdio y la política del workspace debe permitirlo. La documentación de OpenAI no garantiza instalación privada para una cuenta o una versión concreta; no se ha instalado en la cuenta del usuario ni se ha publicado. La publicación de plugins con MCP local tiene requisitos aparte y está limitada a socios aprobados. Esto no habilita el conector en iPhone ni en hilos web. El proceso de TITÁN y el MCP son locales, pero **usar el modelo de ChatGPT puede requerir internet y enviar los resultados seleccionados a ChatGPT**. No usarlo para datos que no deban salir del taller.

## Crear un ZIP local sin descargas

Desde la carpeta del instalador, con el Node 22 de TITÁN ya empaquetado y su licencia:

```powershell
& '.\runtime\node.exe' '.\herramientas\agente chatgpt.cjs' "$env:TEMP\TITAN Consulta ChatGPT.zip"
```

El ZIP se valida antes de copiar a destino y no sobrescribe otro existente. Solo contiene los dos manifiestos, el Node Windows x64 verificado y su licencia, y los dos archivos del servidor MCP. No lleva credenciales, PIN, mapas, logs, archivos del coche, backend TITÁN ni código de aprobación. Si el cliente permite importar el paquete para uso personal con herramientas de escritorio, revísalo antes de habilitarlo y prueba solo con TITÁN en simulación. Tener el ZIP no instala ni activa nada.

Si ChatGPT Desktop no ofrece esta capacidad, la alternativa es abrir TITÁN, descargar un resumen de banco **sin telemetría bruta ni bastidor**, revisarlo y compartirlo manualmente en el chat que elijas. No subir copias completas de módulos, archivos de configuración ni BIN.

Fuentes: [empacar plugins](https://developers.openai.com/plugins/build/plugins), [servidores MCP locales de escritorio](https://developers.openai.com/plugins/deploy/desktop-only) y [plugins en ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt).
