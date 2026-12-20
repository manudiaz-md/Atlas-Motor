# Fichas PRG del E46

Job-Info de Tool32 abierto en Windows, consultado con selección simple; no se ejecutó ningún trabajo. El PRG se usa como archivo opaco para calcular SHA-256. El importador procesa texto de Job-Info, no descifra el contenido del PRG.

La cobertura de MS430DS0 es parcial. Se contrastaron nombre, tipo, comentario y orden: 20 resultados de IDENT y 48 de FS_LESEN coinciden con la referencia documentada. FS_LOESCHEN y ADAPT_LEERLAUF_LOESCHEN no declaran argumentos. No se conectó ninguna DME.

| Archivo | SHA-256 local | Cobertura |
| --- | --- | --- |
| MS430DS0.prg | 8C4714D638DE8E9D765A86EEC9746495883366D21126A454AB2EF28279E3A523 | Fichas parciales en MS430DS0.json |
| MS420DS0.prg | 9AF307A32A83667562B0244460160740A8AD42AD16F12AD1B6C56465FD0C258F | Tool32: IFH-0006 al cargar sin COM disponible |
| KOMBI46.prg | 72C3E4743CB3B3EDA9AB24D4A9CCA79A4FF175A5B317438E49137EB0B923E5BF | Pendiente de la sesión de metadatos |
| KOMBI46R.prg | 29F8C733D1C6955FD1ABA9DA98667853127569AD76827F973F1F78A5060A573F | Pendiente de la sesión de metadatos |
| DSC_MK60.prg | 31114223634211CC8A241B343916FAE9D235AC6FD42C2F319095ADA411AA97EA | Pendiente de la sesión de metadatos |
| IHKA46.prg | 48D9BE03388CB9541AA7C09133D21364A85C78012A624686D913723B31B7271F | Pendiente de la sesión de metadatos |
| IHKA46_2.prg | 023760904EE8FCE075E6725FD5A166247990BE03111CEA80BF675653DA9D240E | Pendiente de la sesión de metadatos |
| IHKA46_3.prg | F8568A1ABFF5218EDBB9EEA03AABBDD60414C2A77322205064E16387BE1C829C | Pendiente de la sesión de metadatos |
| d_0012.grp | 1976D263FDCC459D5A9DF92E4F42068B9D9E4BA493F33D66BAD94B49B5824582 | Pendiente; no solicitar resolución automática en sesión de solo metadatos |

En Windows no figuraba ningún COM conectado y Tool32 mostró IFH-0006 al cargar MS420DS0. No se deduce que sus trabajos no existan.

Para ampliar el lote usa Job-Info o la interfaz oficial de metadatos de EDIABAS; no presupongas que un trabajo virtual no puede ser redefinido o que una carga por grupo no invoca inicialización. No ejecutar el borrado en esta recopilación.

Antes del primer borrado real, con la DME de repuesto: identificar, verificar la copia de sesión, leer y guardar antes, borrar tras la confirmación y volver a leer. Una memoria ya vacía permite ver el resultado del trabajo, pero no demuestra que se haya eliminado una avería. Ningún acceso de seguridad se incorpora al catálogo.

## Preparar el lote sin ejecutar trabajos

Guarda las exportaciones oficiales Job-Info en una sola carpeta, con el nombre exacto de cada SGBD y extensión `.txt`, en UTF-8 o UTF-16 con BOM. El siguiente comando lee esos textos y comprueba la huella de cada PRG contra el inventario. No interpreta ni ejecuta el PRG:

```powershell
& .\runtime\node.exe '.\herramientas\lote-fichas.cjs' 'C:\EDIABAS\ECU' 'C:\Taller\Exportaciones Job Info'
```

La salida JSON separa el estado de cada candidato de las fichas que se pudieron preparar. Una huella distinta, un PRG ausente o la falta de una exportación no generan ficha. Si se aporta MS430DS0, debe coincidir con las referencias de IDENT y FS_LESEN. El lote recopila trabajos de diagnóstico reconocidos (en EWS, solo identificación y lectura de averías); no activa acciones, no reescribe las fichas anteriores y no lee archivos de grupo para resolver variantes. Las fichas individuales se incorporan a `docs/fichas/` tras revisión. El que un trabajo figure en una ficha no demuestra compatibilidad física ni autoriza una escritura.

## Luces LSZ y confort GM5: fichas parciales

Las fichas [LSZ](LSZ.json), [LSZ_2](LSZ_2.json), [ZKE5](ZKE5.json) y
[ZKE5_S12](ZKE5_S12.json) contienen los metadatos de IDENT y
FS_LESEN y la huella SHA-256 de cada PRG. Se consultaron con las
operaciones virtuales de apiNET32, con Simulation=1 verificado y
una copia local del OBD.sim instalado. No contienen software BMW ni
respuestas del coche. Los campos de bastidor y datos binarios se omitieron.

| Módulo | Archivo de grupo fijado en el catálogo | SGBD admitidos |
| --- | --- | --- |
| Luces LSZ | d_00d0.grp | LSZ, LSZ_2 |
| Confort GM5 | d_zke_gm.grp | ZKE5, ZKE5_S12 |

IDENT no declara argumentos en ninguna de las cuatro variantes. En
GM5, FS_LESEN no tiene argumentos declarados y expone la semana y el
año del último borrado. En LSZ, FS_LESEN declara ALL_BLOCKS como
cadena, pero los metadatos no dicen qué valor admite ni si es optativo.
### ALL_BLOCKS en el módulo de luces

Se buscó el argumento en la instalación que carga LSZ.IPO desde el
menú E46. No hay un LSZ.IPS local y el IPO no ofrece una cadena visible
que confirme el parámetro. No se dedujo de otros módulos.

Con apiNET32 de 32 bits, las rutas de configuración, PRG y simulación
apuntaron a una copia temporal. apiGetConfig confirmó Simulation=1;
se usó el OBD.sim instalado y no se tocó el INI real. Se pidió FS_LESEN
con cadena vacía tanto a LSZ como a LSZ_2. En la API de texto omitir el
argumento del trabajo y pasar una cadena vacía son la misma llamada.

Ambas devolvieron IFH-0026 (error de simulación, código 36, estado API 3),
sin JOB_STATUS del trabajo. No hay archivos LSZ.sim o LSZ_2.sim instalados.
El resultado no confirma ni rechaza el vacío, y no prueba qué envía
INPA. ALL_BLOCKS sigue pendiente y no se usa contra un módulo físico.
### Resolución por grupo en simulación

Se pasó el nombre de grupo (sin ruta ni extensión) a EDIABAS apiNET32
con IDENT y sin argumentos: d_zke_gm para confort y d_00d0 para luces.
Se comprobaron los dos GRP y los cuatro PRG con sus huellas fijadas en el
catálogo, en procesos separados con Simulation=1 y OBD.sim oficial sin
modificar. En ambos grupos, la ejecución acabó con IFH-0026 (código 36,
API state=3), sin VARIANTE, ID_VARIANTE ni JOB_STATUS. Por tanto la
instalación no aportó una resolución nativa en esa simulación.

La demostración de TITÁN usa respuestas de grupo ficticias y marcadas
como tales. La interfaz distingue el SGBD devuelto del equipamiento de
GM5: ID_VARIANTE distingue básico (ZKE5_LOW) y confort (ZKE5_HIGH), con
LIN indicado en ZKE5_LOW_LIN y ZKE5_HIGH_LIN. En modo físico, no se
habilita la identificación ni la lectura de averías para estos grupos.
Las pruebas de simulación no verifican qué variante lleva el 330Ci.
