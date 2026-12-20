# Agente TITÁN · Entrada única y PIN reforzado

En la rama de coche virtual, el lanzador de agente abre directamente el panel local de aprobación. La URL de arranque contiene una clave aleatoria de 256 bits válida una sola vez: un GET sin ella, incorrecto o repetido devuelve 403 y no contiene la clave de sesión del navegador. La respuesta no se almacena en caché, no envía referrer y la página retira el parámetro de la barra de direcciones. Si se cierra o se recarga el panel, reinicia el lanzador para abrirlo de nuevo. El puerto local y los tokens del MCP no permiten recuperar la clave ni aprobar.

El PIN admite entre 6 y 12 cifras. Los fallos acumulados tienen espera de 1, 2, 4 y 8 minutos, y así sucesivamente hasta el noveno fallo. Durante la espera, los intentos no suman más fallos ni permiten aprobar. La décima entrada incorrecta contabilizada deshabilita la aprobación para toda la sesión y anula los pasos pendientes. No se rehabilita con el PIN correcto; reinicia TITÁN y elige uno nuevo. El PIN nunca se muestra ni se registra. Las protecciones operan únicamente en simulación, como el resto de esta rama.

También se añaden las cinco recetas locales de orientación solicitadas. No aprueban ni ejecutan operaciones. El perfil ChatGPT permanece de consulta.
