# Reconstruir un perfil de checksums para otra versión MS43

`checksums-ms43.js` solo tiene contrastado el perfil MS430069. Para otra versión
(430037, 430055, 430056, 430064, 430066) hacen falta cuatro datos por cada uno de los
cuatro cálculos (dos CRC16 y dos sumas de monitorización): dónde está la semilla, qué
valor tiene, qué bloques cubre y dónde está el valor final almacenado. **Performance →
Buscar perfil de checksum**, en TITÁN.html, ayuda a deducir esos datos a partir de un BIN
completo de 512 KiB y un valor objetivo ya conocido (por ejemplo, el que ya documenta la
wiki de MS4X para esa dirección), sin salir del navegador. `herramientas/buscar-checksum.cjs`
ofrece la misma lógica por terminal, para quien prefiera encadenarla con scripts. Ninguna de
las dos vías escribe nada ni decide un perfil por sí sola: cada resultado es una candidata
que hay que contrastar con una segunda lectura y con la documentación de esa versión
concreta. Los ejemplos de esta guía usan el CLI; en la interfaz web, cada operación es la
misma acción con los BIN y el archivo de bloques cargados desde los campos del formulario.

## Por qué un solo BIN no basta

Las funciones de más abajo (`semilla-crc16`, `semilla-suma32`, `limite`) trabajan sobre
un único archivo: dado un rango de bloque que tú propones, te dicen qué semilla reproduce
el resultado almacenado. Eso es un ajuste, no una prueba. En la suma de monitorización es
especialmente engañoso: como es una resta directa, **siempre** encuentra una semilla que
cuadra, acierte o no el rango que le diste — no sirve para confirmar nada por sí sola.

`proponer` es la operación que de verdad contrasta. Genera candidatos con el primer BIN y
los descarta si no sobreviven a los demás: lee la semilla desde la misma dirección en cada
archivo adicional, sin volver a ajustar nada, y comprueba que reproduce el resultado
almacenado en ese otro archivo. Solo entonces el estado pasa a `"confirmado"`.

```
node herramientas/buscar-checksum.cjs proponer bloques.json crc16 0x6fde0 v1.bin v2.bin v3.bin
```

- Con un solo BIN, el estado queda en `"sin_contrastar"`: los candidatos existen, pero no
  demuestran que el rango sea el real.
- Si ningún candidato sobrevive, el estado es `"sin_candidatos"`: revisa los bloques o la
  dirección del resultado.
- Si sobrevive más de uno, el estado es `"ambiguo"` — y hay que dejarlo así, no elegir uno
  por intuición. El propio `checksums-ms43.js` sigue esa misma regla con el perfil 430069:
  prefiere no emitir un resultado antes que adivinar.

De dónde sacar más de un BIN de la misma versión: tus propias dos centralitas, si
resultan ser la misma versión base aunque una esté modificada; el BIN de fábrica de
referencia que publica MS4X (como el que ya cita `docs/CHECKSUMS-MS43.md` para la 430069);
o dumps que otros propietarios hayan compartido en foros de la comunidad, con la misma
cautela de procedencia y licencia que ya pide `docs/AUDITORIA.md` para cualquier fuente
externa.

Como control adicional, `fallaAlMutar` (de momento solo como función, sin comando de CLI)
cambia un byte dentro del bloque propuesto en una copia en memoria — nunca en el archivo —
y comprueba que la verificación deja de coincidir. Si sigue coincidiendo, el bloque no
cubre de verdad esa posición.

## Semilla del CRC16 (paso 1, sin contrastar)

El CRC16 reflejado que usa TITÁN es lineal en la semilla, así que no hace falta probar
las 65 536 posibilidades una a una byte a byte: la herramienta construye una base de 16
vectores y la combina. Da una única candidata si los bloques son correctos.

```
node herramientas/buscar-checksum.cjs semilla-crc16 lectura.bin bloques.json 0x1234
```

`bloques.json` es un array de pares `[inicio, fin]` (offsets decimales o `0x...`), igual
que el campo `blocks` de `checksums-ms43.js`.

## Semilla de la suma de monitorización (paso 1, sin contrastar)

Es una acumulación aritmética: la resta siempre da un número, acierte o no el rango. Útil
solo como punto de partida para `proponer`, nunca como confirmación.

```
node herramientas/buscar-checksum.cjs semilla-suma32 lectura.bin bloques.json 0x9a1f0033
```

## Límite de un bloque

Si ya tienes el inicio y el estado acumulado hasta ese punto, esto recorre byte a byte (o
palabra a palabra) y marca en qué posición el acumulado coincide con el objetivo:

```
node herramientas/buscar-checksum.cjs limite lectura.bin crc16 0x4a7b 0x12c 0x55aa
node herramientas/buscar-checksum.cjs limite lectura.bin suma32 0x7 0x12c 0x9a1f0033 0x8000
```

El último argumento (`hasta`) es opcional; si no se indica, busca hasta el final del archivo.

## Buscar dónde vive un valor en el archivo

Una vez tienes la semilla calculada, puede interesar saber si ese número está realmente
almacenado en el BIN (para fijar su dirección, como `seed:` en `checksums-ms43.js`):

```
node herramientas/buscar-checksum.cjs buscar-valor lectura.bin 16 0x1234
```

Esto por sí solo no basta: un valor de 16 bits aparece por azar unas 8 veces en un BIN de
512 KiB. Hay que acotar la búsqueda a una zona plausible (cerca de donde se almacena el
resultado, como ocurre en el perfil 430069) y confirmar con una segunda lectura antes de
dar un offset por bueno.
