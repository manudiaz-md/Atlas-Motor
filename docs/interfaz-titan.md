# Interfaz local de TITÁN

La app se navega desde Inicio, Módulos, Datos en vivo, Codificación,
Mapas y reprogramación, Banco de pruebas, Informes, Agente IA,
Programas BMW y Ajustes. Se conservan las rutas locales de diagnóstico y
los requisitos de sesión. El panel del agente conserva su puerta de
entrada privada y su aprobación local con PIN.

El progreso de la lectura global cuenta respuestas reales del servidor
por módulo; Detener impide lanzar el siguiente trabajo, no interrumpe
el que ya está en curso. Una acción sin desglose muestra el paso
actual de manera indeterminada si supera dos segundos. El agente usa
los estados de paso que entrega su propia pasarela.

No se inventan una batería medida, el contacto, el estado de conexión
de la IA, un informe ni un porcentaje si la ruta actual no los proporciona.
Informes enlaza con las capturas disponibles en la versión actual. La
codificación, grabación e informes no adquieren funciones nuevas en
este cambio de interfaz. Las páginas clásicas conservan su propio
funcionamiento y se enlazan desde la sección nueva correspondiente.

## Tipografías locales

- [Inter 4.1](https://github.com/rsms/inter/tree/v4.1), InterVariable.woff2,
  blob 5a8d3e72ad7ffb62af3b146e1b1f54ab5813a212.
- [Space Grotesk 2.0.0](https://github.com/floriankarsten/space-grotesk/tree/2.0.0),
  SpaceGrotesk[wght].woff2, blob 0c4d65824309f9107f096fb4421e14782cb3ec81.

Los binarios se conservaron sin cambios. Ambas licencias SIL OFL
se incluyen en escritorio/fuentes y en el instalador. No hay
solicitudes de tipografía ni estilos a servicios externos en ejecución.

Los planes con codificación o programación de dos módulos distintos impiden
«Aprobar todo» también en la pasarela. Cada paso espera el PIN y, en simulación,
el cambio de módulo exige identificar y guardar una copia nueva antes del
siguiente. Si no puede comprobarse, se detiene el plan; no se habilitan
trabajos físicos del agente.
