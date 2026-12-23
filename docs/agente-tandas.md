# TITÁN · Comparación de tandas desde un cliente MCP

Perfil opcional de consulta para clientes MCP con transporte stdio local. Reutiliza el servidor de TITÁN y el análisis de Banco. Funciona desde el repositorio con Node 22, sin arrancar EDIABAS ni conectar el coche. No requiere credenciales de un modelo. La receta del instalador de Rev 8 incluye este perfil. Se configura aparte en el cliente MCP y permanece inactivo hasta que lo inicies.

## Preparar el histórico

Usa una carpeta privada distinta por vehículo, fuera del repositorio. Copia únicamente CSV que quieras consultar, en UTF-8 y en el formato que acepta Banco de TITÁN. El límite es 1 MiB y 10 000 muestras por archivo, con 300 registros por carpeta. La carpeta es el histórico. Guarda los originales aparte. Retirar una copia la excluye de las consultas posteriores.

Ejemplos de nombres para dos ensayos ficticios:

- `T0001-C001-aceleracion-98-rodillos-demo.csv`
- `T0002-C002-aceleracion-98-rodillos-demo.csv`

T y cuatro dígitos identifican la prueba. C y tres dígitos indican una configuración declarada. Mantén una hoja de taller que indique qué cambió en cada C. Elige un protocolo entre ralenti, frio, crucero90, crucero120 y aceleracion. Después indica combustible (95, 98, 100, E85 o ND), entorno (rodillos, circuito o ND) y procedencia (demo o registro). ND significa desconocido. Los nombres ajenos al formato se ignoran. Dos registros con el mismo número bloquean la consulta hasta resolver la duplicidad.

## Conectar el cliente

Ejemplo para un cliente que admita mcpServers. Sustituye las tres rutas por rutas absolutas locales. El ejecutable de Node debe ser de confianza.

```json
{
  "mcpServers": {
    "titan-330ci": {
      "command": "C:/TITAN/runtime/node.exe",
      "args": ["C:/TITAN/agente/tandas.cjs", "C:/Tandas/330Ci"]
    }
  }
}
```

El cliente puede enviar los resúmenes al proveedor de IA. No le concedas acceso general al disco si únicamente necesita métricas. El servidor no acepta rutas desde las herramientas. Cada instancia queda vinculada a la carpeta elegida al iniciarla.

Pide al agente que use historial-tandas, resumen-tanda y comparar-tandas con a=T0001 y b=T0002. Pídele que separe datos, hipótesis y próxima prueba. Si faltan condiciones, indica qué repetir. Las diferencias son B menos A y solo aparecen cuando pasan los controles. Los registros duplicados se detectan por contenido normalizado de texto. La procedencia se declara manualmente.

El análisis trabaja con tramos de los protocolos existentes, sin detección GPS de vueltas. No demuestra una ganancia de potencia, equivalencia de calibraciones ni causalidad. No valida BIN ni autoriza adaptaciones o escritura. La exportación de BMWLogger aún requiere comprobar cabeceras y unidades con una muestra real.

Prueba sin coche desde la raíz con `node --test pruebas/agente-tandas.test.cjs`.

## Rodillos en Rev 8

Guarda la serie de Virtual Dyno en D0001.csv y una pasada independiente en D0002.csv en la misma carpeta privada del vehículo. Ambos archivos utilizan la plantilla de Virtual Dyno. En el cliente MCP solicita evaluar-rodillos con serie D0001 y control D0002. Para explorar sin control, repite el código de serie como control. En ese caso el resultado de control queda vacío.

Solo se exponen las métricas agregadas y los objetivos de comparación. Si el control supera la banda exploratoria, se retiran los objetivos del resumen del agente. Una posición en la serie no indica valores de mapas para el coche.
