# Metadatos de preferencias E46

El lector de solo consulta se ejecuta en el Windows que tiene las fichas instaladas:

```powershell
runtime\node.exe herramientas\codificacion-catalogo.cjs
```

Registra el recuento del inventario y las huellas SHA-256 de las cuatro fichas seleccionadas y sus dos diccionarios. Lee únicamente nombres de una lista cerrada de preferencias ordinarias y los valores que corresponden a sus filas. Si una función aparece en varias filas de una ficha, solo conserva los valores comunes. No publica posiciones, máscaras, parámetros de memoria, órdenes de escritura ni datos del coche.

El catálogo de demostración utiliza `GM5.C06`, `LSZ.C37`, `KMB_E46.C08` e `IHK_E46.C17`. Estas referencias no identifican qué piezas ni qué revisiones lleva el 330Ci. Los valores del perfil `fabricaDemo` se eligieron para una simulación E46 manual sin S205A: no se calculan a partir de una orden BMW ni representan valores oficiales de fábrica. Las opciones no interpretadas están separadas y son de solo consulta.

Fuera del catálogo: autenticación, inmovilizador, DWA sin respuesta verificada, airbag, frenos, perfiles de seguridad, VIN y archivos completos de BMW. No se ejecutan NCS Expert, NCS Dummy ni EDIABAS.

Referencia del formato de marcos: [documentación del proyecto ncsx](https://github.com/emdzej/ncsx/blob/main/docs/daten-format.md). La aplicación no incorpora ni requiere sus paquetes.

## Candidatas sin opciones
PDC.C01/C02/C03 y RLS.C02 están inventariadas con SHA-256 en la ficha JSON. El volumen C01/C02 y el delantero de C03 eligen perfiles de plataforma, no valores de volumen; el trasero de C03 declara seis claves sin escala acreditada. El ajuste de RLS consultado pertenece al limpiaparabrisas y no tiene valores interpretables. No se simulan cambios de estos sistemas. No se hallaron fichas Cxx reconocibles de radio ni DME MS43/MS42 en el inventario local. Ninguno de estos candidatos acredita montaje ni respuesta en el 330Ci.
