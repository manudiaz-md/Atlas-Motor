# Arquitectura de la capa de IA y decisiones

```
Cliente IA ── stdio.cjs ──┐
Cliente IA ── /mcp ───────┤→ servicio.cjs → herramientas.cjs → motor.cjs → taller-rev6 → ediabas-rev6 → apiNET32 (32 bits)
IA en la nube ─ túnel HTTPS ─ :47847 (OAuth + /mcp) ─┤
Scripts    ── /api/v1 ────┘        │
Propietario ─ /centro (PIN) ───────┘
```

- Se reutiliza el taller, el catálogo cerrado, el almacén de copias, los checksums y las trazas existentes.
- El MCP usa el SDK oficial `@modelcontextprotocol/sdk` 1.32.3 y no depende de la interfaz gráfica.
- No hay ejecución de trabajos EDIABAS libres: solo los contrastados con su ficha.
- No existe herramienta de escritura. La aprobación ejecuta exactamente lo preparado, una sola vez.
- Modo por defecto: simulación. Cada dato de vehículo lleva `origen`.
- Un cerrojo compartido impide que la aplicación y el servicio usen el cable a la vez.
- `agente/` (MCP anterior, solo simulación) se conserva sin cambios.
- Las IA remotas entran por un puerto propio con OAuth. El PIN no viaja por Internet: la conexión se aprueba en el
  Centro de control con el código que muestra la IA. Repetir un código o una renovación revoca la conexión.
