'use strict';
for(const name of require('node:fs').readdirSync(__dirname))if(name.endsWith('.cjs')&&!name.endsWith('.test.cjs'))require('./'+name);
