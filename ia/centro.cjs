'use strict';
// Abre el Centro de control IA (arranca el servicio si hace falta).
const { spawn } = require('node:child_process');
const { asegurarServicio } = require('./src/cliente.cjs');

asegurarServicio()
  .then(({ base }) => {
    spawn('C:\\Windows\\explorer.exe', [base + '/centro'], { detached: true, stdio: 'ignore' }).unref();
  })
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
