# TITÁN

**Analiza registros de un BMW E46 y compara sus lecturas, sin escribir en la centralita.** TITÁN es un laboratorio local en español, centrado en el 330Ci M54B30 con Siemens MS43.

![TITÁN: pantalla de análisis VANOS con una muestra simulada](docs/imagenes/titan-demo-vanos.webp)

## Pruébalo en 2 minutos

1. [Descarga el repositorio en ZIP](https://github.com/manudiaz-md/Atlas-Motor/archive/refs/heads/main.zip) y extráelo completo.
2. Abre `TITÁN.html` en tu navegador. No necesitas instalar nada, iniciar sesión ni conectar un coche.
3. Entra en **Performance → Importar TestO · VANOS → Ver muestra simulada**. Abre **Ver posición, consigna y diferencia** para comparar las lecturas.

La muestra contiene **11 pares** de posición real y objetivo por árbol. TITÁN obtiene una raíz del error cuadrático medio (RMSE) de **0,281 °CRK en admisión** y **0,261 °CRK en escape**. Son datos simulados, no valores de referencia de BMW ni un diagnóstico de un coche real.

[Descargar el CSV de ejemplo](ejemplos/TestO%20-%20Muestra%20simulada.csv) · [Ver la gráfica de la muestra](docs/imagenes/titan-vanos-muestra.svg) · [Guía de importación TestO](docs/IMPORTAR-TESTO.md)

## Qué puedes hacer

- **Registros y taller:** comparar sesiones locales, revisar señales y preparar un expediente E46 con evidencias.
- **BIN y calibración:** identificar determinadas versiones MS42/MS43, comparar mapas compatibles y comprobar checksums en las referencias documentadas.
- **Prueba sin grabar:** revisar un archivo original y un candidato, y adjuntar el resultado de una simulación externa cuando sea compatible.

## Bloqueo de seguridad

TITÁN no conecta al coche por USB en esta versión. No permite escribir ni reprogramar la centralita, aplicar cambios de codificación ni instalar actualizaciones de su firmware. Una comprobación o simulación favorable no desbloquea estas operaciones ni valida la seguridad de una calibración real.

Motivo: TITÁN aún no dispone de un procedimiento de escritura y recuperación validado para la centralita exacta. Para reconsiderar el bloqueo en una versión futura harían falta compatibilidad de hardware y firmware verificada, copia íntegra y recuperable, checksums válidos, alimentación estable y un procedimiento de recuperación probado. Cumplir esas condiciones no habilita la escritura en esta versión.

[Guía completa y versiones](LEEME.md) · [Pruebas automatizadas](https://github.com/manudiaz-md/Atlas-Motor/actions/workflows/pruebas.yml)

Si te resulta útil o quieres seguir el desarrollo, una estrella en GitHub ayuda.
