'use strict';
// Permite ejecutar las pruebas de diagnóstico con node --test pruebas\.
const fs=require('node:fs'),path=require('node:path');
for(const file of fs.readdirSync(__dirname).filter(s=>s.endsWith('.test.cjs')).sort())
 require(path.join(__dirname,file));
