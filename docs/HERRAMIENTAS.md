# Evaluación inicial de herramientas · 7 dic 2026

**Nota interna de ingeniería, no una lista de instalación.** Nada de esta página hace falta para usar TITÁN hoy: ninguna de estas herramientas se ha instalado, ejecutado ni incorporado, y TITÁN no depende de ellas para nada de lo que ya hace (lectura, comparación, checksums, mapas o la búsqueda de perfiles de Performance → Buscar perfil de checksum). Esto es solo un mapa de qué existe en la comunidad por si algún día hace falta comunicación real con la centralita (lectura/escritura por K+DCAN), que es la única pieza que TITÁN no puede resolver reimplementándola por su cuenta. Mientras eso no se decida, es lectura de referencia, no un paso a seguir.

Revisión de fuentes originales y metadatos públicos. No equivale a auditoría del código fuente, paquetes, binarios o vulnerabilidades; no se ha instalado, ejecutado ni incorporado ninguna herramienta externa. El analizador entregado no depende de ellas. GPL no prohíbe el uso comercial, pero la distribución de código GPL o de derivados puede exigir proporcionar código fuente bajo condiciones compatibles. Validar obligaciones, licencias de datos y componentes de terceros antes de integrar o distribuir.

| Fuente | Licencia, señales y decisión |
|---|---|
| [EdiabasLib](https://github.com/uholeschak/ediabaslib) y [Deep OBD](https://github.com/uholeschak/ediabaslib/blob/master/docs/Deep_OBD_for_BMW_and_VAG.md) | .NET y variante Android; el proyecto documenta adaptadores FTDI USB D-CAN/K-Line. Prioridad para una prueba aislada de lectura y para comparar latencia. Revisar GPLv3, archivos de diagnosis BMW, permisos USB, telemetría y compatibilidad real del cable. Deep OBD es parte del ecosistema del mismo repositorio, no otra biblioteca integrada. |
| [Klemme15](https://github.com/Expos-AI/Klemme15) | GPL-3.0-or-later; beta .NET/Avalonia. El autor documenta pruebas en E90 y anuncia soporte para E46; no equivale a un 330Ci de 2001 verificado. Interesante para sesiones grabadas y repeticiones; no ejecutar funciones de codificación. |
| [MS4X](https://github.com/ms4x-net), [MS42](https://github.com/ms4x-net/ms42), [MS43](https://github.com/ms4x-net/ms43) | Buen punto de partida documental para familias y definiciones XDF ligadas a una revisión de firmware. No reutilizar definiciones o binarios hasta verificar licencia del archivo concreto y versión exacta. |
| [MS4X Flasher](https://github.com/ms4x-net/ms4x_flasher) y [documentación](https://www.ms4x.net/index.php?title=MS4X_Flasher) | El proyecto documenta lectura MS42/MS43 y también puede escribir. Fuera de la fase actual. No confundir disponibilidad del programa o de su código con derechos de redistribución, ni con una operación validada en estas unidades. |
| [RomRaider](https://github.com/RomRaider/RomRaider) | GPL-2.0 según GitHub; Java, compatibilidad dependiente de definiciones. Núcleo orientado a Subaru; la comunidad MS4X publica definiciones distintas. Solo referencia para visualización hasta validar versión/XDF o XML, dependencias y licencias combinadas. |
| [TunerPro](https://www.tunerpro.net/downloads.html) | Herramienta Windows disponible desde el proveedor; no se verificó un repositorio oficial reutilizable. Usable como referencia de comparación/XDF, no incorporar su código, ejecutables o complementos. |
| [MS43 Tuner](https://github.com/raph559/MS43_TUNER) | .NET 10/Avalonia, publicado como herramienta para Windows y orientado a MS43. Referencia para comparar binarios y registrar datos; no extrapolar a MS42. No ejecutar ni reutilizar sin fijar revisión, licencia y dependencias. |
| [CarCluster](https://github.com/r00li/CarCluster) | GPLv3, ESP32 y PlatformIO, objetivo principal simulación. Ejemplo de banco e instrumentación, no de sustitución del cuadro ni de compatibilidad con el Bosch M3 concreto. |
| [E46ClusterDriver](https://github.com/tsharp42/E46ClusterDriver) | Repositorio público archivado; Arduino y dependencia del emisor del autor. No se confirmó licencia reutilizable. Solo referencia documental. |
| [E46 M35080 Migration](https://github.com/mushitaro/e46-m35080-migration) | MIT con avisos de terceros; combina Web Serial y puente Arduino SPI. No demuestra qué chip monta nuestro cuadro. Incluye escritura y funciones fuera de alcance; no integrar. |
| [ESP-IDF](https://github.com/espressif/esp-idf) y [TWAI](https://github.com/espressif/esp-idf/blob/master/docs/en/api-reference/peripherals/twai.rst) | Marco oficial de Espressif; revisar licencia de la versión y sus componentes al fijar hardware. Candidato de bajo nivel para CAN en banco; requiere interfaz física adecuada. K-Bus es una vía distinta, no la cubre TWAI. |

**Orden recomendado:** importar y reproducir un registro simulado con contrato propio; luego contrastar EdiabasLib/Deep OBD en lectura limitada con K+DCAN, sin copiar código en el primer paso. Para el cuadro usar documentación y confirmación de hardware antes de elegir ninguna librería.

**Antes de admitir cada dependencia:** fijar commit o versión y hash de artefacto, auditar licencias incluidas y dependencias transitivas, revisar avisos de seguridad de las versiones concretas y rutas de escritura/autorización, ejecutar aislado y verificar que no envía datos. La primera evaluación no declara ninguna herramienta externa libre de vulnerabilidades ni compatible con los dos coches.

## Actividad observada en GitHub

Resultado más reciente devuelto por la búsqueda de commits de cada repositorio en la fecha de consulta; no indica una versión estable ni una revisión auditada.

| Repositorio | Fecha UTC | Commit observado |
|---|---|---|
| uholeschak/ediabaslib | 2026-12-07 | [3e479466](https://github.com/uholeschak/ediabaslib/commit/3e4794662e9ce80078be950bca21fdc006b2b28a) |
| ms4x-net/ms42 | 2026-09-11 | [4b3f591c](https://github.com/ms4x-net/ms42/commit/4b3f591ccb96399f06dd8bb13a2a9dcb9ca56c17) |
| ms4x-net/ms43 | 2026-10-19 | [45b8db5a](https://github.com/ms4x-net/ms43/commit/45b8db5a092f5a9512902186f6b6b2187238035b) |
| ms4x-net/ms4x_flasher | 2026-10-27 | [142a717e](https://github.com/ms4x-net/ms4x_flasher/commit/142a717e7fa3dbff650107343688e13f2c76447b) |
| RomRaider/RomRaider | 2026-12-04 | [ae70bd86](https://github.com/RomRaider/RomRaider/commit/ae70bd8687d4634d837f1cac289da293bb77a726) |
| Expos-AI/Klemme15 | 2026-11-24 | [310a78f2](https://github.com/Expos-AI/Klemme15/commit/310a78f24395e22af9225bfda67553766459b67a) |
| raph559/MS43_TUNER | 2026-11-12 | [6158d806](https://github.com/raph559/MS43_TUNER/commit/6158d806a940dfe0e2e0649c9102a04ac6094e91) |
| r00li/CarCluster | 2026-10-23 | [4d26bd9f](https://github.com/r00li/CarCluster/commit/4d26bd9fee3c428100d1c28391d5f56b83b72019) |
| mushitaro/e46-m35080-migration | 2026-12-02 | [70e7de3b](https://github.com/mushitaro/e46-m35080-migration/commit/70e7de3be83a2bc1bfdf652a477bfcc644279dca) |
| tsharp42/E46ClusterDriver | 2015-03-30 | [398e8bf9](https://github.com/tsharp42/E46ClusterDriver/commit/398e8bf917e34b35ed629c3a211591fd4cff21f4) |
| espressif/esp-idf | 2026-12-07 | [69535ea1](https://github.com/espressif/esp-idf/commit/69535ea1d4c87a04e97fe6a3976f86b3cad2eade) |
