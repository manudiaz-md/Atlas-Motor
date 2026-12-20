'use strict';
for(const name of require('node:fs').readdirSync(require('node:path').join(__dirname,'pruebas')))if(name.endsWith('.cjs')&&!name.endsWith('.test.cjs'))require('./pruebas/'+name);
