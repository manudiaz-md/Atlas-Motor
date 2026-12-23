# Equipo de agentes de TITÁN

Estas normas valen para cualquier IA. Cada papel tiene sus instrucciones en `docs/equipo`.

## Coordinación

La sesión principal coordina los encargos. Delega cuando el entorno lo permita y el usuario lo haya autorizado. Resuelve directamente las tareas pequeñas. Divide el trabajo por zonas independientes y evita ediciones simultáneas del mismo archivo.

Cada encargo debe indicar objetivo, contexto, archivos permitidos, resultado esperado y criterio de finalización. Revisa los cambios y las pruebas antes de cerrar. La revisión técnica debe contrastar las fuentes aplicables.

Si la IA no puede delegar, adopta los papeles de uno en uno: implementador, tester, revisor y revisor técnico. Indica en cada momento cuál está activo. Esa revisión no es independiente; dilo al entregar el resultado.

## Normas comunes

Windows, EDIABAS e interfaces de diagnóstico del BMW E46. Diferencia simulación y lectura real. No conectes ni escribas en vehículos, centralitas o bancos físicos sin autorización específica. Usa datos anonimizados. Responde en español de España.

Los perfiles expresan instrucciones de trabajo. Los permisos efectivos dependen de la sesión y del entorno. No sustituyen controles de acceso.

## Cómo lo carga cada IA

- **Codex:** `AGENTS.md` y los perfiles de `.codex/agents`.
- **Claude Code:** `CLAUDE.md` y los perfiles de `.claude/agents`.
- **Gemini CLI:** `GEMINI.md`. Adopta los papeles de uno en uno.
- **Otras:** `AGENTS.md`. Si la herramienta no lo abre sola, pídele que lo lea al empezar.

Para cambiar una instrucción, edita este documento o el papel correspondiente en `docs/equipo`. Los perfiles de cada IA solo apuntan a ellos.
