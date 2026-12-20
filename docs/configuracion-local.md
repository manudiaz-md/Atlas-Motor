# Configuración local de TITÁN

La fuente operativa es `escritorio/config.json`: Node empaquetado, herramientas BMW, SGBD/GRP, puerto y perfil de tensión. Los lanzadores verifican Node antes de ejecutarlo, sin descargarlo ni buscarlo en PATH. Los valores existentes se conservan.

Las fichas y los inventarios de `docs/` conservan huellas como evidencia independiente. No son configuración operativa; las pruebas contrastan las evidencias con las huellas fijadas y detectan copias de las huellas dentro del código distribuido.

La página histórica TITÁN.html, si se abre como archivo, conserva su indicación de tensión únicamente visual; no controla ninguna operación física. Una prueba verifica que su aviso coincide con la versión empaquetada.
