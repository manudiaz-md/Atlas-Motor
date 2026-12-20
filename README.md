# TITÁN Rev 6

TITÁN es un taller local en español para el BMW 330Ci E46 de 2001 (motor M54B30, DME MS43). El repositorio contiene el código de TITÁN y datos de prueba, **no software, controladores ni firmware de BMW**.

## Estado real

- **Taller por módulos.** Motor, cuadro, DSC, climatización, luces, confort, airbag e inmovilizador aparecen en el catálogo. Las acciones sin ficha están pendientes. La mayoría de los flujos se han comprobado en simulación; que un módulo aparezca no acredita una lectura real.
- **Análisis local.** Puedes abrir registros, comparar sesiones y usar muestras sintéticas sin conectar el coche. El análisis de BIN usa archivos locales y no programa centralitas.
- **Codificación en preparación.** Hay inventario, comparaciones y simulación. Esta revisión no habilita codificación ni reprogramación real.
- **Agente en simulación.** Consulta el coche virtual y propone planes. No puede aprobarlos ni escribir en el vehículo. La aprobación con PIN en TITÁN solo afecta al entorno simulado.

## Requisitos e instalación

- **Instalador local:** Windows 11 de 64 bits. Para construirlo desde el código se necesitan el compilador de .NET Framework, Inno Setup y la copia verificada de Node 22 en `runtime\node.exe`. Node y el lanzador compilado se añaden al paquete preparado; no están en Git.
- **Copia portátil de pruebas:** se ha usado en Windows 10 x64. No hace falta un controlador de diagnóstico para simular. Consulta [cómo preparar el lanzador y el instalador local](docs/instalador-local.md).
- **Diagnóstico físico, donde esté habilitado:** cable K+DCAN con FTDI, puerto COM configurado y una instalación legítima y separada de EDIABAS de BMW. TITÁN no instala herramientas BMW ni cambia los controladores.

## Primer uso

1. Deja el coche sin conectar. Abre **TITAN** desde Inicio, o **Abrir TITAN.cmd** si usas una copia portátil preparada.
2. En **Taller**, prueba una identificación o lectura de averías en simulación. Comprueba que se muestra como simulada, no como una lectura del coche.
3. Para el coche virtual, abre **TITAN Agente** si añadiste ese acceso, o sigue la [guía del agente](docs/agente%20instalacion.md). El conector de IA es opcional; el taller funciona sin él.

## Seguridad

- Detectar el cable no equivale a recibir una respuesta de un módulo. Ejecuta las pruebas automatizadas sin conectar el coche.
- Respeta los controles de tensión y alimentación de la aplicación. Esta revisión no habilita codificación ni grabación real; el PIN no levanta ese límite.
- Conserva copias y evidencias antes de intervenir. No subas capturas, copias, bastidores ni credenciales al repositorio.

Pruebas sin coche, desde la raíz de la copia preparada: `runtime\node.exe --test pruebas\`.

Consulta [la guía del taller](docs/taller-rev6.md) para distinguir las acciones disponibles, simuladas y pendientes.
