'use strict';

const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const root = path.resolve(__dirname, '..');

function forbidden(files) {
  return files.filter(file => {
    const portable = file.replaceAll('\\', '/');
    return /(?:^|\/)(?:bmw|controladores|drivers|EDIABAS|EC-APPS|NCSEXPER)(?:\/|$)/i.test(portable)
      || /^TITAN completo .*\.zip(?:\.sha256)?$/i.test(path.posix.basename(portable))
      || /(?:^|\/)(?:EDIABAS|OBD|NCSExpert|WinKFP)\.INI$/i.test(portable)
      || /\.(?:prg|grp|ipo|sys|inf|cat|exe|dll|msi|psdzdata|bin|rom|eep|7z|zip|rar)$/i.test(portable);
  });
}

test('la prueba de privacidad detecta los binarios y datos de un paquete OEM', () => {
  const fixtures = ['bmw/EDIABAS/README.txt', 'x/válvula.PRG', 'TITAN completo 6.0.zip.sha256',
    'controladores/FTDI/ftdibus.inf', 'BMW/OBD.ini', 'docs/guía.md', 'ejemplos/Traza ficticia A.trc'];
  assert.deepEqual(forbidden(fixtures), fixtures.slice(0, 5));
});

test('Git no contiene el paquete privado ni binarios o configuración BMW', {
  skip: !fs.existsSync(path.join(root, '.git')) && 'Paquete de fuentes sin índice Git'
}, () => {
  const raw = execFileSync('git', ['-c', 'safe.directory='+root.replaceAll('\\', '/'),
    'ls-files', '-z', '--cached'], {cwd:root, encoding:'utf8', windowsHide:true});
  assert.deepEqual(forbidden(raw.split('\0').filter(Boolean)), []);
});

test('el repositorio excluye las salidas privadas accidentales', () => {
  const ignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  for (const entry of ['/TITAN completo *.zip','/TITAN completo *.zip.sha256','/controladores/FTDI/','/bmw/']) {
    assert.ok(ignore.split(/\r?\n/).includes(entry), entry);
  }
});
