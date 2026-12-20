'use strict';
const { createHash, createPublicKey, verify } = require('node:crypto');
const fs = require('node:fs');
const { TextDecoder } = require('node:util');

const versionValida = (v) =>
  typeof v === 'string' &&
  /^(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})$/.test(v) &&
  !/[\r\n]/.test(v);
const exact = (d, keys) =>
  d !== null &&
  typeof d === 'object' &&
  !Array.isArray(d) &&
  Object.keys(d).length === keys.length &&
  keys.every((k) => Object.hasOwn(d, k));
const nombreInstalador = (v) => {
  if (!versionValida(v)) throw Error('Versión TITÁN inválida.');
  return 'TITAN-' + v + '-windows-x64.exe';
};
function validarManifiesto(m) {
  if (
    !exact(m, ['formato', 'version', 'archivos']) ||
    m.formato !== 'titan-actualizacion/1' ||
    !versionValida(m.version) ||
    !Array.isArray(m.archivos) ||
    m.archivos.length !== 1
  )
    throw Error('Manifiesto TITÁN inválido.');
  const a = m.archivos[0];
  if (
    !exact(a, ['nombre', 'tamano', 'sha256']) ||
    a.nombre !== nombreInstalador(m.version) ||
    !Number.isSafeInteger(a.tamano) ||
    a.tamano < 1 ||
    a.tamano > 2 ** 31 ||
    typeof a.sha256 !== 'string' ||
    a.sha256.length !== 64 ||
    !/^[a-f0-9]{64}$/i.test(a.sha256)
  )
    throw Error('Archivo TITÁN no autorizado o metadatos inválidos.');
  return Object.freeze({
    ...m,
    archivos: Object.freeze([Object.freeze({ ...a, sha256: a.sha256.toLowerCase() })]),
  });
}
function verificarManifiesto(manifiestoBytes, firmaBytes, clavePublica) {
  if (
    !Buffer.isBuffer(manifiestoBytes) ||
    manifiestoBytes.length < 2 ||
    manifiestoBytes.length > 16384 ||
    !Buffer.isBuffer(firmaBytes) ||
    firmaBytes.length !== 64
  )
    throw Error('La firma o el tamaño del manifiesto no son válidos.');
  const key = clavePublica?.type === 'public' ? clavePublica : createPublicKey(clavePublica);
  if (key.asymmetricKeyType !== 'ed25519' || !verify(null, manifiestoBytes, key, firmaBytes))
    throw Error('No se pudo verificar la firma Ed25519 de TITÁN.');
  let manifest;
  try {
    manifest = JSON.parse(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(manifiestoBytes),
    );
  } catch {
    throw Error('El manifiesto firmado no es JSON UTF-8 válido.');
  }
  return validarManifiesto(manifest);
}
async function huellaArchivo(archivo) {
  const info = fs.lstatSync(archivo);
  if (!info.isFile() || info.isSymbolicLink() || info.size < 1 || info.size > 2 ** 31)
    throw Error('El instalador debe ser un archivo local regular.');
  const hash = createHash('sha256');
  let tamano = 0;
  for await (const b of fs.createReadStream(archivo)) {
    tamano += b.length;
    if (tamano > info.size) throw Error('El instalador cambió durante la lectura.');
    hash.update(b);
  }
  if (tamano !== info.size) throw Error('El instalador cambió durante la lectura.');
  return { tamano, sha256: hash.digest('hex') };
}
module.exports = {
  verificarManifiesto,
  validarManifiesto,
  versionValida,
  nombreInstalador,
  huellaArchivo,
};
