# TITÁN · Primeros pasos

Guía de respaldo para usar sin IA ni internet. Con internet y una IA conectada, la vía principal es la receta **Puesta en marcha** del agente TITÁN. Para imprimir, abre `Primeros pasos.pdf`; para leer en pantalla, `Primeros pasos.html`.

## 1. Prepara el equipo

- Portátil o mini PC Windows con TITÁN y el cargador del equipo.
- Cable USB K+DCAN. Pon el interruptor en la posición que une los pines 7 y 8 (BMW anterior a 2007). Si tu cable no tiene interruptor, usa uno preparado de fábrica para ese modo: mira la etiqueta del cable.

## 2. Localiza el conector OBD

Busca el OBD rectangular de 16 pines bajo el salpicadero del conductor, a la izquierda de la columna del volante. Si está tras una tapa, ábrela sin forzarla. En el HTML y en el PDF hay un esquema propio.

Toma redonda de 20 pines en el vano motor (**comprobar en tu coche**): si la tiene, deja su tapa puesta al usar el OBD interior. En versiones con ambas tomas, esa tapa participa en la conexión de diagnóstico. No improvises puentes.

## 3. Conecta en este orden

1. Enchufa el portátil o mini PC a su cargador.
2. Conecta el K+DCAN al USB del equipo y después a la toma OBD del coche.
3. Pon el contacto sin arrancar el motor.
4. Abre TITÁN y elige **Comprobar conexión**.

Primera sesión: identifica los módulos, lee las averías sin borrarlas y genera el **Informe del vehículo**. Un módulo sin respuesta no equivale a un módulo sin averías. Para pedir ayuda, guarda el **Informe de conexión**.

## 4. Si no conecta

| Mensaje de TITÁN | Qué comprobar |
| --- | --- |
| «FTDI detectado en COM3, no en COM1.» | Abre «Configurar cable». No cambies un puerto ocupado. El número detectado puede ser distinto. |
| «No se detecta K+DCAN en COM1.» / «El adaptador no está listo.» | Revisa el USB y si Windows reconoce el adaptador. Si falta el controlador FTDI, usa el oficial que corresponda a tu cable. |
| «Hay programas BMW abiertos.» | Cierra INPA, Tool32, NCS Expert y WinKFP y repite. |
| «EDIABAS no está comprobado.» | Conserva el mensaje exacto y no cambies la configuración por ensayo y error. |
| «Contacto quitado.» / «El contacto no se ha podido comprobar.» | Si la DME responde, el contacto está puesto. Si no responde, revisa la llave y el conector. |
| «La DME no responde.» | Revisa el conector OBD y la tapa redonda si hay dos tomas. Vuelve a comprobar; si sigue sin responder, guarda el error. |

Estos primeros pasos son de lectura, sin borrado ni escritura.

### Referencia técnica

- BMW Group, [ST041 · E46 M Complete Vehicle, «E46 M3 Diagnostic Socket»](https://bmwtechinfo.bmwgroup.com/tech_training_manual/ST041%20E46%20M%20Complete%20Vehicle.pdf#page=133).
- BMW Group, [ST052 · E46 Power Supply and Bus Systems, «Diagnosis»](https://ia801005.us.archive.org/11/items/BMWTechnicalTrainingDocuments/ST052%20Body%20Electronics%20II/03a_E46%20Power%20Supply%20and%20Bus%20Systems.pdf#page=8), copia archivada del documento de formación original. Distingue los primeros coches con dos tomas y la función de la tapa de 20 pines. Las referencias no son necesarias para seguir la guía.

## Comprobaciones e informes

El primer arranque ofrece la receta «Puesta en marcha» si un cliente MCP
local se ha conectado y ha completado una consulta autenticada. Sin esa
confirmación, TITÁN abre su guía local. Esto no es una comprobación general
de que el ordenador tenga internet.

Comprobar conexión distingue FTDI, puerto, programas BMW abiertos,
EDIABAS, contacto y DME. En el coche, TITÁN busca la tensión entre los
valores en vivo de la DME MS43 (STATUS_UBATT, sin argumentos, cotejado
con los metadatos del PRG instalado en simulación). La primera lectura
real de la MS43 fue el 24/12/2026; ese día la DME dio 0 V, que se descarta. TITÁN exige JOB_STATUS=OKAY y una medida
entre 6 y 18 V; si llega en mV, primero la convierte a voltios. Una
respuesta válida de la DME confirma que el contacto está puesto.
No se usa un valor del adaptador USB.
En banco, con un módulo suelto o sin respuesta de la DME, introduce la
tensión medida a mano. TITÁN la reutiliza hasta cerrar el programa o
desconectar el USB del K+DCAN. En pantalla y en el informe se ve el
origen: DME o manual. Si cambias de coche sin desconectar el USB,
cierra y vuelve a abrir TITÁN para registrar otra medición.
Leer no exige tensión (decisión del propietario, 24/12/2026). La programación física sigue
fuera de este cambio.

Los informes de vehículo y de conexión se guardan como HTML y PDF en
la carpeta local informes. Los formatos de simulación y lectura física
se identifican por separado y el historial no los mezcla. El informe
recorre los módulos del catálogo uno a uno y muestra sus propios datos
y averías en castellano de taller. El texto de BMW queda solo en el
anexo técnico. Lo que no se pudo leer se recoge en Pendiente.
El informe no ejecuta borrado ni programación.
