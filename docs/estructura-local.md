# Estructura local de TITÁN

- `app/`: servidor local (`iniciar.cjs`), panel, JavaScript del panel y apertura del navegador.
- `paginas/`: páginas portátiles y sus scripts. Para abrir las páginas sin servidor, empieza en `paginas/titan.html`.
- `escritorio/`: puente, inventario, diagnóstico, simulación y operaciones de taller.
- `agente/`: panel privado y transporte MCP. La configuración de un cliente creada antes de esta reorganización puede apuntar a `escritorio/agente/servidor-mcp.cjs`; regenera esa configuración usando los asistentes existentes, que ya usan `agente/servidor-mcp.cjs`.
- `instalador/`, `lanzador/`, `herramientas/`, `pruebas/` y `docs/`: mantienen su función.

Los enlaces HTTP antiguos de Banco, Codificación, DME, Evaluación, Hardware, Instalación, Performance, Preparación ITV, TITÁN y Taller redirigen a `/paginas/`. Los nombres antiguos de JavaScript resuelven al mismo archivo, sin duplicados. El panel del agente sigue protegido y no se sirve como contenido estático. No cambia la ubicación de capturas, copias ni registros.

## Retirado

El servidor ya no publica `POST /demo/ident`, `POST /demo/fallos/0`, `POST /demo/fallos/1` ni `POST /demo/fallos/3`, del panel de Rev 5. No los llamaban la interfaz actual ni las herramientas. Se retiraron el mapa de rutas, su generador exclusivo de respuestas y una lista de rutas sin uso en una prueba. La simulación actual y las pruebas efectivas de seguridad/simulación se conservan.

Los nombres de las fuentes reorganizadas usan minúsculas y guiones. Los accesos `.cmd` de usuario y los archivos preexistentes (incluidas las referencias de documentación y evidencias) conservan sus nombres.
