'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const hex = /^[a-f0-9]{64}$/;
function equal(a, b) {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    hex.test(a) &&
    hex.test(b) &&
    timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
  );
}
function issue() {
  return { token: randomBytes(32).toString('hex'), consulta: randomBytes(32).toString('hex') };
}
function publish(port, credentials, base = process.env.LOCALAPPDATA) {
  if (
    typeof base !== 'string' ||
    !path.isAbsolute(base) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !hex.test(credentials?.token) ||
    !hex.test(credentials?.consulta) ||
    equal(credentials.token, credentials.consulta)
  )
    throw Error('No se puede iniciar el permiso local del agente.');
  const folder = path.join(base, 'TITAN');
  fs.mkdirSync(folder, { mode: 0o700, recursive: true });
  const dir = fs.lstatSync(folder);
  if (!dir.isDirectory() || dir.isSymbolicLink()) throw Error('La carpeta del agente no es local.');
  const file = path.join(folder, 'agente.token'),
    tmp = path.join(folder, 'agente ' + randomBytes(12).toString('hex') + '.tmp');
  try {
    try {
      const before = fs.lstatSync(file);
      if (!before.isFile() || before.isSymbolicLink())
        throw Error('El permiso previo no es un archivo regular.');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    fs.closeSync(fs.openSync(tmp, 'wx', 0o600)); // Antes de almacenar secretos.
    if (process.platform === 'win32') {
      const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
      const user = execFileSync(path.join(sys, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 5000,
      });
      const sid = /S-1-(?:\d+-)+\d+/.exec(user)?.[0];
      if (!sid) throw Error('No se pudo verificar el propietario local.');
      const ic = (...args) =>
        execFileSync(path.join(sys, 'icacls.exe'), args, {
          windowsHide: true,
          stdio: 'ignore',
          timeout: 6000,
        });
      const acl = tmp + '.acl';
      const verify = (file) => {
        try {
          ic(file, '/save', acl);
          const lines = fs
            .readFileSync(acl, 'utf16le')
            .replace(/^\uFEFF/, '')
            .split(/\r?\n/)
            .filter((x) => x.startsWith('D:'));
          const ace = '(A;;FA;;;' + sid + ')';
          if (
            lines.length !== 1 ||
            !['D:P' + ace, 'D:PAI' + ace, 'D:PAR' + ace, 'D:PARAI' + ace].includes(lines[0])
          )
            throw Error('ACL no privada.');
        } finally {
          try {
            fs.unlinkSync(acl);
          } catch {}
        }
      };
      if (fs.existsSync(file)) verify(file);
      ic(tmp, '/inheritance:r', '/grant:r', '*' + sid + ':(F)');
      verify(tmp);
    } else if ((fs.statSync(tmp).mode & 0o077) !== 0)
      throw Error('Permiso insuficientemente privado.');
    const raw = JSON.stringify({ version: 1, port, ...credentials }) + '\n';
    fs.writeFileSync(tmp, raw, { encoding: 'utf8' });
    fs.renameSync(tmp, file);
    return () => {
      try {
        const info = fs.lstatSync(file);
        if (
          info.isFile() &&
          !info.isSymbolicLink() &&
          info.size === Buffer.byteLength(raw) &&
          fs.readFileSync(file, 'utf8') === raw
        )
          fs.unlinkSync(file);
      } catch {}
    };
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {}
  }
}
module.exports = { equal, issue, publish };
