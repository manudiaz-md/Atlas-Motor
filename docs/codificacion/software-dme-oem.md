# Contraste del software BMW de la DME

Modo de solo lectura para el 330Ci E46 M54B30 MS43. No abre la DME, no interpreta BIN y no genera una propuesta de grabación. Se accede desde Codificación → Contrastar software de la DME.

## Qué se comprobó en Windows

- El K+DCAN aparece en COM1. El cable de banco no ha llegado; no se leyó un ZUSB del coche ni del banco en esta sesión.
- WinKFP está instalado. En el árbol local de NFS DATA (16 archivos) y KMMDAT (14 archivos) no aparecieron pares .0PA/.0DA ni una ficha identificable para la MS43. Es un resultado de esas carpetas, no una afirmación sobre toda instalación BMW. No se asignó ningún ZUSB de caja manual ni automática por deducción.
- El [vídeo de 50sKid sobre la conversión](https://www.youtube.com/watch?v=FiBr1h9j0bU) trata la orden de fabricación. BMW documenta que el E46 pasó de ZCS a FA en septiembre de 2001 ([manual ST406](https://bmwtechinfo.bmwgroup.com/tech_training_manual/ST406%20Coding%20%26%20Programming.pdf#page=66)); no se decide por el año de matriculación.

## Cómo contrastar

1. Al retomar la lectura, guarda el número de hardware BMW, el ZUSB realmente observado y el mercado confirmado, sin bastidor. El identificador de software de la respuesta IDENT no se cambia de etiqueta para inventar un ZUSB. La orden FA o ZCS del cuadro original se conserva por separado. Ambos formatos se pueden pegar ya normalizados; la vista distingue coincidencia, diferencia y ausencia de evidencia. No interpreta cadenas brutas ni toma la codificación donante como orden original.
2. Aporta una ficha de referencia BMW para E46 M54B30 MS43. El ejemplo de la vista muestra el JSON de entrada, pero sus números son ficticios. El formato admite solo familia y registros con hardware, zusb, mercado y caja. Se comprueba coincidencia exacta de los tres primeros; una ficha contradictoria se marca ambigua. El origen declarado del JSON no se verifica desde la aplicación.
3. Sin evidencia BMW aplicable, el resultado queda sin determinar. Con coincidencia, se compara con la orden FA/ZCS; no se deduce de ello una autorización para programar. No se modifica el antirrobo.
