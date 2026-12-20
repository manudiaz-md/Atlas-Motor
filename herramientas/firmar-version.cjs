'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { createPrivateKey, createPublicKey, sign } = require('node:crypto');
const {
  nombreInstalador,
  huellaArchivo,
  verificarManifiesto,
} = require('../escritorio/firma-actualizador.cjs');
const MANIFIESTO = 'manifiesto.json',
  FIRMA = 'manifiesto.ed25519';
const dentro = (p, base) => {
  const r = path.relative(base, p);
  return r === '' || (!path.isAbsolute(r) && r !== '..' && !r.startsWith('..' + path.sep));
};
async function firmarVersion({
  version,
  instalador,
  clavePrivada,
  destino,
  repo = path.join(__dirname, '..'),
}) {
  const archivo = path.resolve(instalador),
    dir = fs.realpathSync(destino);
  const nombre = nombreInstalador(version);
  if (path.basename(archivo) !== nombre)
    throw Error('Usa el nombre exacto de instalador: ' + nombre);
  const llave = fs.realpathSync(clavePrivada);
  if (dentro(llave, fs.realpathSync(repo)))
    throw Error('La clave privada debe quedar fuera del repositorio.');
  const key = createPrivateKey(fs.readFileSync(llave));
  if (key.asymmetricKeyType !== 'ed25519')
    throw Error('Se requiere una clave privada Ed25519 existente.');
  const datos = {
    formato: 'titan-actualizacion/1',
    version,
    archivos: [{ nombre, ...(await huellaArchivo(archivo)) }],
  };
  const manifiesto = Buffer.from(JSON.stringify(datos, null, 2) + '\n');
  const firma = sign(null, manifiesto, key);
  verificarManifiesto(manifiesto, firma, createPublicKey(key));
  const manifestPath = path.join(dir, MANIFIESTO),
    signaturePath = path.join(dir, FIRMA);
  fs.writeFileSync(manifestPath, manifiesto, { flag: 'wx' });
  try {
    fs.writeFileSync(signaturePath, firma, { flag: 'wx' });
  } catch (e) {
    fs.unlinkSync(manifestPath);
    throw e;
  }
  return { manifestPath, signaturePath };
}

function generarClaves({ carpeta, repo = path.join(__dirname, '..') }) {
  const ruta = fs.realpathSync(carpeta);
  if (dentro(ruta, fs.realpathSync(repo)))
    throw Error('Usa una carpeta privada fuera del repositorio.');
  if (!fs.statSync(ruta).isDirectory()) throw Error('Indica una carpeta privada.');
  const priv = path.join(ruta, 'TITAN privada.pem'),
    pub = path.join(ruta, 'TITAN publica.pem');
  if (fs.existsSync(priv) || fs.existsSync(pub))
    throw Error('La clave ya existe: no se regenera ni reemplaza.');
  const { privateKey, publicKey } = require('node:crypto').generateKeyPairSync('ed25519');
  fs.writeFileSync(priv, privateKey.export({ format: 'pem', type: 'pkcs8' }), {
    flag: 'wx',
    mode: 0o600,
  });
  try {
    fs.writeFileSync(pub, publicKey.export({ format: 'pem', type: 'spki' }), {
      flag: 'wx',
      mode: 0o644,
    });
  } catch (e) {
    fs.unlinkSync(priv);
    throw e;
  }
  return { priv, pub };
}

if (require.main === module && process.argv[2] === '--generar-claves') {
  if (process.argv.length !== 4) {
    console.error('Uso: --generar-claves CARPETA_PRIVADA');
    process.exitCode = 2;
  } else
    try {
      generarClaves({ carpeta: process.argv[3] });
      console.log('Claves creadas. Conserva la privada fuera del repositorio.');
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
} else if (require.main === module) {
  const [version, instalador, clavePrivada, destino, ...resto] = process.argv.slice(2);
  if (!destino || resto.length) {
    console.error(
      'Uso: node firmar-version.cjs VERSION INSTALADOR CLAVE_PRIVADA_PEM_EXTERNA CARPETA_SALIDA',
    );
    process.exitCode = 2;
  } else
    firmarVersion({ version, instalador, clavePrivada, destino }).then(
      (r) => console.log(JSON.stringify(r)),
      (e) => {
        console.error(e.message);
        process.exitCode = 1;
      },
    );
}
module.exports = { firmarVersion, generarClaves, MANIFIESTO, FIRMA };
