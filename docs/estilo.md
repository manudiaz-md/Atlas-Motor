# Estilo de TITÁN

Dos espacios, punto y coma, comillas simples en JS, LF, 100 caracteres de referencia. Se usa Prettier 3.6.2 fijado, con sus analizadores sintácticos. El formateo del lenguaje incrustado está desactivado; HTML conserva por defecto sus espacios significativos. No hay reglas de sustitución por expresiones regulares para reescribir fuentes.

Desde la raíz, en PowerShell o CMD, no se usa `npm install` ni `npx`:

```powershell
.\runtime\node.exe 'herramientas/comprobar-estilo.cjs' --comprobar
.\runtime\node.exe 'herramientas/comprobar-estilo.cjs' --comprobar 'ruta/archivo.js'
.\runtime\node.exe 'herramientas/comprobar-estilo.cjs' --escribir 'ruta/archivo.js'
```

Por defecto solo se comprueba la lista explícita de `herramientas/estilo-archivos.json`. En T2 el manifiesto empieza con el propio comprobador, sus pruebas y el manifiesto. Las fuentes de la app se incorporan después de integrar los cambios estructurales: primero formatear el grupo y revisar su diferencia; después añadir solo esas rutas al manifiesto. No se formatea todo el repositorio ni se genera un cambio masivo implícito. Se aceptan JS, CJS, MJS, CSS, HTML y JSON; no se reescriben scripts de Windows, configuraciones de EDIABAS, documentación, datos de taller o dependencias vendorizadas.

El chequeo no modifica archivos y trata LF/CRLF de forma equivalente al comparar, para evitar falsos positivos por `autocrlf` en Windows. Solo `--escribir` formatea. El proceso reporta 1 si falta formato, 2 si hay un error de fuente o verificación y 0 si los archivos cumplen. CI ejecuta el comprobador en un espacio de red aislado y usa Node ya instalado en el runner, sin instalar dependencias.

## Dependencia y verificación

El [paquete oficial de npm](https://www.npmjs.com/package/prettier/v/3.6.2) se obtuvo del registro oficial en la versión exacta 3.6.2. Se contrastó el SRI SHA-512 del tarball con la ficha oficial de versión antes de extraer únicamente Standalone, Babel, Estree, HTML, PostCSS, LICENSE y THIRD-PARTY-NOTICES.md. No se ejecutan hooks, instaladores o cargas desde internet. La [documentación oficial de Standalone](https://prettier.io/docs/browser) describe la selección explícita de analizadores. El archivo `herramientas/vendorizado/prettier/origen.json` registra URL, SRI y SHA-256 de todos los archivos incluidos; se verifican antes de importarlos. Las licencias y avisos originales permanecen en `LICENSE` y `THIRD-PARTY-NOTICES.md`, dentro de la carpeta vendorizada.

Antes de actualizar Prettier se audita la nueva versión y su licencia, se comprueba el SRI y se conservan solo los siete archivos de la lista. Luego hay que ejecutar las pruebas y revisar el cambio de formato por separado.
