'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const script = path.join(__dirname, '..', 'escritorio', 'preparar-cable.ps1');
const INI = '[OBD]\r\n;nota \xfc\r\nPort=Com1\r\nHardware=USB\r\n\r\n[UNIT_A]\r\nPort=Com2\r\n';
const soloWindows = { skip: process.platform !== 'win32' && 'necesita Windows' };

function preparar(t, cables, ini = INI) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-cable-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const obd = path.join(dir, 'OBD.INI');
  if (ini) fs.writeFileSync(obd, ini, 'latin1');
  // El JSON va con las comillas escapadas para que PowerShell 5.1 las conserve.
  const salida = execFileSync(
    'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script].concat(
      ['-ObdIni', obd, '-Cables', JSON.stringify(cables)],
    ),
    { encoding: 'utf8', env: { ...process.env, TITAN_IA_DIR: path.join(dir, 'ia') } },
  ).trim();
  const puerto = path.join(dir, 'ia', 'puerto.json');
  return {
    salida,
    ini: ini && fs.readFileSync(obd, 'latin1'),
    copias: fs.readdirSync(dir).filter((f) => f.endsWith('.bak')),
    puerto: fs.existsSync(puerto) ? JSON.parse(fs.readFileSync(puerto, 'utf8')).puerto : null,
  };
}

test('un cable en COM4 cambia solo la sección OBD, con copia, y el puerto de TITÁN', soloWindows, (t) => {
  const r = preparar(t, [{ puerto: 'COM4', id: 'x', latencia: 1 }]);
  assert.equal(r.ini, INI.replace('Port=Com1', 'Port=Com4'));
  assert.equal(r.copias.length, 1);
  assert.equal(r.puerto, 'COM4');
  assert.equal(r.salida, 'Cable listo en COM4. Cierra TITÁN y ábrelo otra vez.');
});

test('con el cable ya en COM1 no toca nada', soloWindows, (t) => {
  const r = preparar(t, [{ puerto: 'COM1', id: 'x', latencia: 1 }]);
  assert.deepEqual([r.ini, r.copias, r.puerto], [INI, [], null]);
  assert.equal(r.salida, 'Cable listo en COM1.');
});

test('sin cable, con dos cables o sin EDIABAS lo dice y no cambia nada', soloWindows, (t) => {
  assert.match(preparar(t, []).salida, /No veo el cable/);
  const dos = preparar(t, [
    { puerto: 'COM3', latencia: 1 },
    { puerto: 'COM4', latencia: 1 },
  ]);
  assert.match(dos.salida, /varios cables: COM3, COM4/);
  assert.equal(dos.ini, INI);
  assert.match(preparar(t, [{ puerto: 'COM3', latencia: 1 }], null).salida, /Falta EDIABAS/);
});
