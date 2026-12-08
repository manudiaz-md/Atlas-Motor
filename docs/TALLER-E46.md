# Taller E46 de seis cilindros gasolina

TITÁN comparte el expediente y el flujo de diagnóstico entre perfiles, sin compartir configuraciones de motor. Elige M52TU, M54, S54 o «por identificar». El expediente personal 330Ci M54B30 es distinto de otro M54: contiene el acceso a su inventario, al Máster BMW, a sus casos de cuadro y cambio, y a su ficha de potenciación. Los casos personales no se incorporan a otros perfiles.

1. Abre «Taller E46» y elige un perfil. No hace falta rellenar el VIN. Confirma centralita y versión cuando tengas una lectura; el perfil no demuestra compatibilidad.
2. Trabaja por fases: identificación, escaneo inicial, prueba de referencia, estudio de mejoras y validación posterior. Pre-ITV es una ficha adicional. Los módulos siguen estando disponibles desde el menú.
3. En cada fase registra una nota o añade un informe JSON del módulo compatible. Se guarda el resumen, formato y nombre, no el archivo completo. Si el informe está marcado como simulado, conserva esa etiqueta. Adjuntar un informe no valida por sí solo la fase.
4. Guarda el expediente y los archivos originales en una carpeta privada. Reabre el JSON para continuar. Usa «Nuevo expediente» para trabajar en otro coche sin mezclar datos.

## Alcance actual de los módulos

- Común: expediente, comparación de sesiones ya normalizadas y preparación ITV. No hay escaneo en vivo en la aplicación.
- Siemens MS43: identificador en BIN para seis bases. La lectura directa de tablas mantiene la restricción del programa MS430069 validado. El importador TestO admite los canales ya verificados en la muestra; no presupone que cualquier vehículo y perfil entregue esos canales.
- M52TU y S54: perfiles de expediente. Para MS42 0110C6 se identifica la definición correspondiente; no se decodifican sus mapas. S54/MSS54 todavía no tiene identificación ni lector de mapas verificados.
- Potenciación del 330Ci: guarda una única medida antes/después en la misma unidad y origen de medida. La diferencia se muestra si el usuario declara condiciones equivalentes y deja anotado el protocolo. No se convierte en veredicto ni se infiere potencia de datos sueltos. Las pruebas reales de potencia exigen revisión técnica; la aplicación no dirige una prueba de carretera ni escribe la ECU.
- Análisis por IA, captura USB y escritura de calibración no están integrados.
