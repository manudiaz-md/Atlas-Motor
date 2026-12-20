'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  verificarManifiesto,
  nombreInstalador,
  huellaArchivo,
} = require('../escritorio/firma-actualizador.cjs');
const { MANIFIESTO, FIRMA } = require('./firmar-version.cjs');
const repoValido = (x) =>
  typeof x === 'string' &&
  x.length < 140 &&
  /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*$/i.test(x) &&
  !/[\r\n]/.test(x);
function github(args) {
  return execFileSync('gh', args, {
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com' },
  });
}
async function publicarVersion({
  repositorio,
  version,
  carpeta,
  clavePublica,
  confirmado = false,
  gh = github,
}) {
  if (confirmado !== true) throw Error('Publicación no confirmada; no se contactó con GitHub.');
  if (!repoValido(repositorio))
    throw Error('Indica el repositorio de GitHub como propietario/repositorio.');
  const nombre = nombreInstalador(version),
    dir = fs.realpathSync(carpeta);
  const paths = [nombre, MANIFIESTO, FIRMA].map((n) => path.join(dir, n));
  for (const file of paths) {
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink())
      throw Error('Solo se admiten archivos locales regulares.');
  }
  if (fs.statSync(paths[1]).size > 16384 || fs.statSync(paths[2]).size !== 64)
    throw Error('Manifiesto o firma con tamaño inesperado.');
  const m = verificarManifiesto(
    fs.readFileSync(paths[1]),
    fs.readFileSync(paths[2]),
    fs.readFileSync(clavePublica),
  );
  const a = m.archivos[0];
  const local = await huellaArchivo(paths[0]);
  if (
    m.version !== version ||
    a.nombre !== nombre ||
    a.tamano !== local.tamano ||
    a.sha256 !== local.sha256
  )
    throw Error('El instalador local no coincide con los datos firmados.');
  let repo;
  try {
    repo = JSON.parse(gh(['api', '--hostname', 'github.com', 'repos/' + repositorio]));
  } catch {
    throw Error('No se pudo confirmar la privacidad del repositorio en GitHub.');
  }
  if (
    repo?.private !== true ||
    repo.visibility !== 'private' ||
    typeof repo.full_name !== 'string' ||
    repo.full_name.toLowerCase() !== repositorio.toLowerCase()
  )
    throw Error('El repositorio debe coincidir y ser privado; no se creó ninguna release.');
  const remoto = 'github.com/' + repositorio,
    tag = 'v' + version;
  // No crea la etiqueta y no modifica releases existentes. La comprobación de visibilidad precede la creación.
  return gh([
    'release',
    'create',
    tag,
    ...paths,
    '--repo',
    remoto,
    '--verify-tag',
    '--title',
    'TITÁN ' + version,
    '--notes',
    'Instalador de TITÁN para Windows x64 y manifiesto firmado.',
  ]);
}

const esDentro = (p, b) => {
  const r = path.relative(b, p);
  return r === '' || (!path.isAbsolute(r) && r !== '..' && !r.startsWith('..' + path.sep));
};
async function compilarVersion({
  version,
  staging,
  lanzador,
  salida,
  compilador,
  ejecutar = execFileSync,
}) {
  const nombre = nombreInstalador(version);
  const repo = fs.realpathSync(path.join(__dirname, '..'));
  if (
    [staging, lanzador, salida, compilador].some(
      (p) => typeof p !== 'string' || !path.isAbsolute(p),
    )
  )
    throw Error('Indica rutas absolutas.');
  const [stage, exe, out, compiler] = [staging, lanzador, salida, compilador].map((p) =>
    fs.realpathSync(p),
  );
  if (
    [stage, exe, out, compiler].some((p) => esDentro(p, repo)) ||
    esDentro(out, stage) ||
    esDentro(stage, out)
  )
    throw Error('Usa staging, lanzador, compilador y salida separados del repositorio.');
  if (
    !fs.statSync(stage).isDirectory() ||
    !fs.statSync(out).isDirectory() ||
    !fs.statSync(exe).isFile() ||
    !fs.statSync(compiler).isFile() ||
    path.basename(compiler).toLowerCase() !== 'iscc.exe' ||
    path.basename(exe).toLowerCase() !== 'titan.exe'
  )
    throw Error('Se requiere una distribución limpia y el compilador Inno Setup instalado.');
  const cfg = JSON.parse(
    fs.readFileSync(path.join(stage, 'escritorio', 'actualizaciones-config.json'), 'utf8'),
  );
  if (
    cfg.version !== version ||
    !repoValido(cfg.repositorio) ||
    typeof cfg.clavePublica !== 'string' ||
    !/^-----BEGIN PUBLIC KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\s*$/.test(
      cfg.clavePublica,
    ) ||
    require('node:crypto').createPublicKey(cfg.clavePublica).asymmetricKeyType !== 'ed25519'
  )
    throw Error('Fija la versión, el repositorio y la clave pública correctos en el staging.');
  const destino = path.join(out, nombre);
  if (fs.existsSync(destino)) throw Error('El instalador de salida ya existe.');
  const script = path.join(repo, 'instalador', 'TITAN.iss');
  ejecutar(
    compiler,
    [
      '/DStaging=' + stage,
      '/DLauncher=' + exe,
      '/DOutput=' + out,
      '/DVersionTITAN=' + version,
      '/F' + nombre.slice(0, -4),
      script,
    ],
    { shell: false, windowsHide: true, timeout: 240000, stdio: 'ignore' },
  );
  await huellaArchivo(destino);
  return destino;
}

if (require.main === module && process.argv[2] === '--compilar') {
  const [, , , version, staging, lanzador, salida, compilador, ...resto] = process.argv;
  if (resto.length) {
    console.error('Uso: --compilar VERSION STAGING LANZADOR SALIDA ISCC.exe');
    process.exitCode = 2;
  } else
    compilarVersion({ version, staging, lanzador, salida, compilador }).then(
      (p) => console.log(p),
      (e) => {
        console.error(e.message);
        process.exitCode = 1;
      },
    );
} else if (require.main === module) {
  const [repositorio, version, carpeta, clavePublica, confirmar, ...resto] = process.argv.slice(2);
  if (confirmar !== '--publicar' || resto.length) {
    console.error(
      'Uso: node publicar-version.cjs PROPIETARIO/REPO VERSION CARPETA_RELEASE CLAVE_PUBLICA_PEM --publicar',
    );
    process.exitCode = 2;
  } else
    publicarVersion({ repositorio, version, carpeta, clavePublica, confirmado: true }).then(
      (r) => console.log(r.trim()),
      (e) => {
        console.error(e.message);
        process.exitCode = 1;
      },
    );
}
module.exports = { publicarVersion, compilarVersion };
