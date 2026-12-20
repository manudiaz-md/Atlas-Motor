# Taller por niveles · E46

Propuesta de solo lectura para revisión. El nivel indica el límite propuesto, no habilita ningún trabajo. Inventario de referencia: [funciones E46](inventario-e46-rev5.md).
Fuente única: [taller-niveles.json](../escritorio/taller-niveles.json). La vista y esta tabla se generan con esos datos.

## Niveles

- **0 · Lectura**. Identificar y consultar; no escribe. Cada módulo requiere su propia validación.
- **1 · Simulación**. Pruebas con datos ficticios; no cuenta como lectura real ni cambia ningún módulo.
- **2 · Banco · cuadro M3**. Solo cuadro M3, fuera del coche. Los trabajos pendientes no quedan habilitados.
- **3 · Coche · reversible**. Solo con copia verificable y reversión demostrada previamente en banco.
- **4 · Bloqueado**. Codificación, programación y cambios sin restauración demostrada; no se ejecutan desde el panel.

## Inventario

| Módulo | Función | Nivel máximo propuesto | Estado | Requisito para avanzar |
| --- | --- | --- | --- | --- |
| DME MS43 | Identificación · IDENT | 0 | Pendiente | Captura del paso 2: JOB_STATUS, conjuntos y formato del identificador. |
| DME MS43 | Leer fallos · FS_LESEN | 0 | Pendiente | Captura del paso 2 y verificación de contador, códigos y conjuntos. |
| DME | Borrar fallos · FS_LOESCHEN | 4 | Bloqueado | No hay restauración demostrada del historial de fallos. |
| DME | Consultar datos vivos | 0 | Pendiente | Confirmar trabajo de lectura y resultados en el PRG de la variante. |
| DME | Reiniciar adaptaciones | 4 | Bloqueado | El reaprendizaje no restaura el estado anterior. |
| Cuadro | Identificación · IDENT | 0 | Pendiente | Confirmar variante del cuadro y ficha del trabajo. |
| Cuadro | Leer fallos | 0 | Pendiente | Confirmar que existe el trabajo de lectura y revisar sus resultados. |
| Cuadro | Borrar fallos · FS_LOESCHEN | 4 | Bloqueado | No hay restauración demostrada del historial de fallos. |
| Cuadro | Reinicios de servicio | 2 | Pendiente | Confirmar el trabajo y probar solo en el cuadro M3 de banco; sin reversión demostrada no pasa al coche. |
| Cuadro | Preferencias de pantalla | Sin asignar | Por confirmar | Confirmar que existe un trabajo de cambio antes de asignar nivel. |
| DSC MK60 | Identificación · IDENT | 0 | Pendiente | Confirmar que el coche monta MK60 y verificar la ficha del trabajo. |
| DSC MK60 | Leer fallos · FS_LESEN | 0 | Pendiente | Confirmar variante, contador y resultados del PRG. |
| DSC MK60 | Borrar fallos · FS_LOESCHEN | 4 | Bloqueado | No hay restauración demostrada del historial de fallos. |
| ASC/DSC alternativo | Identificación · IDENT | 0 | Pendiente | Confirmar la variante y la ficha; los trabajos de fallos siguen sin confirmar. |
| Climatización | Identificación · IDENT | 0 | Pendiente | Confirmar la variante IHKA y la ficha del trabajo. |
| Climatización | Leer fallos | 0 | Pendiente | Identificar el trabajo de lectura; no se hereda de otra variante. |
| Climatización | Borrar fallos · FS_LOESCHEN | 4 | Bloqueado | No hay restauración demostrada del historial de fallos. |
