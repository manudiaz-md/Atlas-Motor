# Reconstruir un perfil de checksums para otra versión MS43

`checksums-ms43.js` solo tiene contrastado el perfil MS430069. Para otra versión
(430037, 430055, 430056, 430064, 430066) hacen falta cuatro datos por cada uno de los
cuatro cálculos (dos CRC16 y dos sumas de monitorización): dónde está la semilla, qué
valor tiene, qué bloques cubre y dónde está el valor final almacenado. `herramientas/buscar-checksum.cjs`
ayuda a deducir esos datos a partir de un BIN completo de 512 KiB y un valor objetivo ya
conocido (por ejemplo, el que ya documenta la wiki de MS4X para esa dirección). No escribe
nada y no decide un perfil por sí solo: cada resultado es una candidata que hay que
contrastar con una segunda lectura y con la documentación de esa versión concreta.

## Semilla del CRC16

El CRC16 reflejado que usa TITÁN es lineal en la semilla, así que no hace falta probar
las 65 536 posibilidades una a una byte a byte: la herramienta construye una base de 16
vectores y la combina. Da una única candidata si los bloques son correctos.

```
node herramientas/buscar-checksum.cjs semilla-crc16 lectura.bin bloques.json 0x1234
```

`bloques.json` es un array de pares `[inicio, fin]` (offsets decimales o `0x...`), igual
que el campo `blocks` de `checksums-ms43.js`.

## Semilla de la suma de monitorización

Es una acumulación aritmética, no hay nada que buscar: la semilla sale por resta directa.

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
