# Relevos locales · atlas.relevo/1

Piloto desconectado de producción. Requiere Node 22.13 o posterior con node:sqlite y el SDK de ia. No expone puertos ni se registra en el catálogo del taller.

## Autoridad

El operador reserva una carpeta local privada con permisos del sistema para su cuenta, fuera del repositorio y de las carpetas compartidas. abrirCola recibe su ruta canónica y un mapa de políticas de datos por tipo. La única base es relevos.sqlite. Las transiciones usan actualizaciones condicionales de SQLite y sincronización FULL. El ID de tarea no se convierte en ruta.

servidorRelevo recibe la cola, una función local que resuelve el cliente autenticado y vigente en cada petición, y un Map privado de ID de cliente a {alias, rol, tareas}. Cada alias debe ser único. No compartir clientes. El servicio actual autentica OAuth por cliente y revisa revocación en ia/src/oauth.cjs y servicio.cjs. No se ha acreditado una identidad independiente para cada participante. No activar hasta comprobar dos IDs distintos con el operador, sesiones ligadas al cliente, caducidad y revocación. No conceder al piloto el catálogo general del taller.

## Recorrido

1. El operador crea una tarea local con ID estable, versión, tipo, criterio y entradas aprobadas. Los filtros son defensa adicional. No introducir secretos ni datos del coche. Nunca se aceptan rutas de artefactos ni archivos adjuntos.
2. list_tasks sin argumentos enumera solo las tareas asignadas. Con id consulta sus entradas. claim_task reclama una tarea libre para un autor. Otro cliente no puede reclamarla ni entregar con el mismo alias.
3. submit_proposal recibe id y entrega con propuesta estructurada, pruebas declaradas (comando, prueba, resultado PASS, FAIL o PENDIENTE) y relevo. Son texto y datos inertes. No se ejecutan ni se consideran verificados. El titular queda como atribución histórica al entregar.
4. El revisor local consulta cola.revisar(id, revisor) y registra su decisión con el tercer argumento {estado, motivo}. El estado final es aceptada o rechazada. get_review permite consultar la decisión. Aceptar no aplica cambios. Solo el propietario decide integración, publicación e instalación.

No hay vencimiento automático de reclamos. Tras un reinicio se respeta el titular. Una nueva ronda requiere nueva tarea. Para Atlas o Agente FV se registra una política de validación distinta y se mantiene la interfaz. La propuesta es el cambio estructurado, nunca un parche ejecutable.

## Piloto GM5.C05

Usar cola.crear(piloto(entradas)) únicamente tras la revisión local de las 154 parejas clave y aleman. ID titan-gm5-c05-154. Entrega con cada pareja original una sola vez y campos espanol, fuente y confianza. Si falta evidencia, usar Sin traducción verificada y pendiente. No inferir significados de índices wert_N. El revisor debe verificar fuentes y traducciones. La lista real no se incluye. Las 154 entradas de prueba son inventadas.

Desde la raíz con dependencias ya disponibles, ejecutar node --test ia/pruebas/relevo.test.cjs. Las pruebas usan SQLite temporal, dos conexiones y transportes MCP en memoria. No necesitan cuentas ni conexión al vehículo.

## Devolución y seguimiento

El operador usa crearPoliticas(clavesAutorizadas) con la lista privada revisada antes de abrir la cola GM5. Las barras y puntos solo se admiten en identificadores literales autorizados, con aleman idéntico. La política por defecto rechaza estas excepciones.

get_task devuelve al autor titular activo su ficha y los últimos 20 eventos con notas. release_task recibe id y relevo, devuelve la tarea a libre y conserva la nota para el siguiente titular. Cada transición e historial se confirman juntos. task_updates recibe id y desde (cursor inicial 0), devuelve hasta 20 eventos sin notas y el siguiente cursor. Máximo 30 consultas por minuto por identidad e instancia de cola. No consume el cupo de otras operaciones. Las tareas anteriores al historial solo registran cambios posteriores.

## Despliegue opcional separado

Desactivado por defecto. No iniciar otra instancia. Antes de desplegar, comprobar el respaldo del servicio y de sus datos y la posibilidad de volver a 9e5ac9a. Usar el mismo origen y puertos. Revisar que el túnel existente admite rutas bajo /relevos y los metadatos correspondientes. No ampliar la exposición.

1. Preparar un directorio local privado, fuera del taller y de repositorios, con permisos Windows restringidos al operador. Verificar la huella aprobada de titan-gm5-c05-154.json antes del primer arranque. El fichero contiene tarea con el contrato del piloto. La cola existente debe coincidir. Nunca apuntar a la carpeta de credenciales del taller.
2. Desde PowerShell en la cuenta privada de revisión, ejecutar .\ia\revisor.ps1 -Accion crear -Directorio $privado. DPAPI CurrentUser protege el secreto y el servicio solo coteja la huella. Los procesos de la misma cuenta Windows con lectura de la caja pueden descifrarla. No compartir esa cuenta ni el directorio. Para una barrera entre usuarios de Windows, separar la cuenta de revisión y conceder al servicio únicamente lectura de la huella, sin acceso a la caja.
3. Solo tras aprobar despliegue, definir TITAN_RELEVOS_DIR para el proceso candidato con la ruta absoluta privada. Conservar la configuración de taller. Verificar ambos catálogos en el mismo servicio. El servidor OAuth de relevos usa almacenamiento separado, emisor bajo /relevos y metadatos en /.well-known/oauth-authorization-server/relevos y /.well-known/oauth-protected-resource/relevos/mcp.
4. Mantener la conexión habitual de Muse. Crear una segunda conexión a https://HOST-EXISTENTE/relevos/mcp con registro nuevo, PKCE S256, scope relevos y resource igual a esa URL. Si el cliente omite el ámbito o no admite un emisor con ruta, detenerse. No reutilizar la concesión titan. Confirmar con Manu el destino y el código mostrado por la segunda conexión. Solo en Centro IA local, introducir el código y el PIN y pulsar Autorizar solo relevos GM5.C05. Rechazar solicitudes inesperadas. Solo se admite un autor vigente.
5. El autor recibe siete herramientas. Tras entrega, usar .\ia\revisor.ps1 -Directorio $privado -Puerto $puertoLocal -Accion consultar. Comprobar previamente el puerto del proceso local de confianza. Para decidir usar -Accion aceptada o -Accion rechazada con -Motivo. El contenido es una propuesta sin ejecutar. No incluir datos privados en el motivo.

## Retirada

Revocar Autor relevos GM5 desde Centro IA y ejecutar .\ia\revisor.ps1 -Directorio $privado -Accion revocar. Detener normalmente la candidata, retirar TITAN_RELEVOS_DIR de su entorno y volver al servicio anterior, manteniendo su directorio y puerto. Conservar la cola privada para auditoría. Comprobar que /relevos/mcp ya no existe y que /mcp conserva el catálogo habitual. No restaurar credenciales revocadas desde copias antiguas.
