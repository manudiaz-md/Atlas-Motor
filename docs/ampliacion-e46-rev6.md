# Ampliación del taller E46 · TITÁN Rev 6

## Alcance y evidencia

El taller distingue ocho módulos: Motor, Cuadro, Frenos DSC, Climatización, Luces, Confort, Airbag e Inmovilizador. MS43 y MS42 son variantes del **motor**, no módulos adicionales. Banco de pruebas y Programas BMW son secciones aparte; ver [Banco de pruebas](banco-de-pruebas.md) y [guía del taller](taller-rev6.md).

- **Inventario:** el [menú INPA y sus candidatos contrastados](fichas/inventario-ampliado.json), un SGBD presente en Windows y su SHA-256 sirven para constatar qué archivos están instalados. No prueban el módulo montado, el contrato de un trabajo, sus argumentos ni su efecto.
- **Metadatos:** se toman de Tool32 **Job-Info** para el PRG exacto, con nombre, argumentos fijos, resultados, unidades y huella cuando consten. Las [fichas conservadas](fichas/LEEME.md) cubren nueve trabajos de MS430DS0. No hay fichas nuevas justificadas para otros SGBD. La sesión de Windows no tenía K+DCAN conectado; cargar MS420DS0 produjo `IFH-0006`. Eso no demuestra que la variante carezca de los trabajos.
- **Vehículo y banco:** los escenarios simulados no prueban funcionamiento físico. Durante el desarrollo no se ejecutaron escrituras en el vehículo. Un trabajo sin ficha exacta no se habilita con inferencias ni nombres tomados de otra variante.

| Módulo | Alcance que se debe confirmar |
| --- | --- |
| DME del motor (MS43 / MS42) | Tomar como referencia las fichas parciales de MS430DS0. Recolectar fichas específicas de MS42 antes de heredar trabajos o señales y distinguir los resultados por variante. |
| Cuadro | Confirmar identificación y trabajos de servicio en el cuadro exacto. Los cambios se prueban primero en el Bosch M3 de banco, no en el cuadro montado. |
| Frenos DSC | Resolver primero si es MK60 u otra variante; no trasladar fichas de una a otra. El purgado asistido físico requiere procedimiento oficial para el DSC exacto y supervisión de un profesional cualificado. |
| Climatización | Identificar la variante IHKA instalada y comprobar sus trabajos y unidades en su ficha propia. |
| Luces (LCM) | Confirmar la variante y los resultados de diagnóstico antes de habilitar lecturas; no inferir codificación del nombre del módulo. |
| Confort (GM5) | Confirmar la variante de módulo general y sus trabajos; no habilitar actuadores o cambios de configuración por analogía. |
| Airbag | Limitar el alcance a IDENT, FS_LESEN y FS_LOESCHEN si llegan a existir fichas exactas compatibles y autorización para emplearlas. No incluir activaciones, cambios en configuración ni manipulación de sistemas de retención. El borrado no sustituye la reparación de una avería. |
| Inmovilizador (EWS) | Solo diagnóstico de lectura. La sincronización no se implementa en TITÁN: si la necesitas, usa un servicio autorizado del fabricante previa verificación de titularidad. Sin elusión de seguridad, extracción de claves, acceso a EEPROM en bruto ni procedimientos de emparejamiento no autorizados. |

## Procedimientos y protecciones

- Los procedimientos simulados sirven para revisar la presentación y la secuencia genérica de confirmaciones. No son instrucciones de trabajo físico ni aportan evidencia de banco. No ejecutar procedimientos reales si faltan ficha, argumentos o variante exacta.
- **Purgado de frenos:** sin orden de ruedas, nombres de trabajo ni pasos mecánicos supuestos. Debe guiarlo exclusivamente la información de servicio verificada de BMW para el vehículo y la variante identificada, con supervisión cualificada.
- Identificar y leer no exige tensión (decisión del propietario, 24/12/2026). **Todas las escrituras exigen 13,0 V o más y cargador conectado.** Una simulación no acredita tensión real.
- Antes de escribir, verificar la copia de esa sesión, módulo y variante con su huella; si se van a borrar averías, guardar y comprobar el archivo previo. Mantener el requisito de banco cuando exista pieza de banco, con confirmación en español y registro de resultados. La copia de diagnóstico no garantiza que puedan restaurarse los fallos borrados.
- Guardar evidencias sin bastidor. Nunca convertir una captura simulada, una variante deducida o un nombre de fichero en permiso para accionar un módulo.
