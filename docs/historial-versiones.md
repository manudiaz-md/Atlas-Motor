# Historial de versiones archivadas

Las huellas de las tres versiones de Git se calcularon sobre los bytes que produce `git archive --format=tar <commit completo>` con Git `2.56.0.windows.4`. Son SHA-256 del archivo TAR de fuentes, no el identificador de Git ni la huella de un instalador. La última entrada es un ZIP independiente: su huella procede exclusivamente de los metadatos de Drive.

| Versión | Fecha (UTC) | Commit o ubicación | SHA-256 | Alcance |
| --- | --- | --- | --- | --- |
| `rev4` | 2026-12-20 12:52:38 | `d5c6d27643ed8af159e8de164bb0d3230d295cfa` | `6f67a9cbadab5882583b61eb4e76526bd28229c571ee9b28643f8bcab3d1cc73` | Instantánea publicada de la regla de inventario USB. No es la copia de trabajo completa ni demuestra lectura del coche. |
| `rev5` | 2026-12-20 18:07:36 | `f26c1246cd0961ceb45bf89fce9b9d8433a25ca7` | `c76ce8e9abf0d89cbbda4e4635b3a47fe80495e8028c7341a032f4143ab114c7` | Última Rev 5 del lector EDIABAS MS43, con panel, simulación y taller por niveles; las comprobaciones físicas pendientes seguían bloqueadas. |
| `beta-ediabaslib` | 2026-12-08 21:56:55 | `0d0160a1d56f862e0138ef48b21bd6df531668ed` (PR #2) | `6b088b16cc19831129cbda98e950c269d1edf63fb8f78f0e975d02b81cdd32c1` | Variante local basada en EdiabasLib, limitada a identificación MS43. No es el ZIP original. |
| `TITÁN 0.6.5 - Diagnóstico MS43 beta.zip` | 2026-12-08 20:55:59 (Drive) | Drive personal del usuario; fuera de Git | `1891928978fbdfbcc54f6150c0b583fb70f4e6133ea41e2c70b65b2c25a51241` (metadatos de Drive) | Beta anterior, descrita en su momento como identificación y lectura de fallos. El ZIP nunca se revisó; no se ha verificado su contenido ni recalculado su huella. |

El historial no distribuye los ZIP históricos, datos del vehículo ni software de BMW.
