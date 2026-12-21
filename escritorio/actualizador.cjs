'use strict';
const { createHash } = require('node:crypto');
const { verificarManifiesto } = require('./firma-actualizador.cjs');
const VERSION = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const ID = /^[a-f0-9]{32}$/;
const MAX_INSTALL = 384 * 1024 ** 2;
const ERR = {
  no_instalacion:
    'La instalación y la restauración automáticas no están habilitadas en este Windows.',
  no_configurado: 'No se ha configurado un repositorio privado y la clave pública de TITÁN.',
  credencial: 'No se encontró la credencial de actualización en Windows.',
  red: 'No se pudo consultar la fuente privada de actualizaciones.',
  no_privado: 'El repositorio de actualizaciones no es privado.',
  release: 'La publicación no tiene los archivos o la versión esperados.',
  seleccion: 'Vuelve a buscar y selecciona la versión que quieres descargar.',
  firma: 'La firma de la actualización no es válida.',
  hash: 'El instalador no coincide con la huella o tamaño publicados.',
  seguridad:
    'No se puede actualizar: operación en curso, cable conectado o vehículo no confirmado en reposo.',
  preparado: 'La descarga preparada no es válida o ya no está disponible.',
  pendiente: 'Ya hay una operación de actualización pendiente.',
  anterior: 'No hay una versión anterior verificada para restaurar.',
  local: 'No se pudo completar la operación local de actualización.',
};
function error(code) {
  return Object.assign(new Error(ERR[code]), { code });
}
const compare = (a, b) =>
  a
    .split('.')
    .map(Number)
    .reduce((r, n, i) => r || Math.sign(n - Number(b.split('.')[i])), 0);
function datoError(e) {
  return e && Object.hasOwn(ERR, e.code) ? e : error('local');
}
function idValido(x) {
  return typeof x === 'string' && ID.test(x);
}
function versionValida(x) {
  return typeof x === 'string' && VERSION.test(x);
}
function seguro(s) {
  return s?.busy === false && s?.speed === 0 && s?.stationary === true;
}
const digest = (x) => createHash('sha256').update(x).digest('hex');
function comprobar(stage, version, clavePublica) {
  let manifest;
  if (
    !stage ||
    !Buffer.isBuffer(stage.manifestBytes) ||
    stage.manifestBytes.length > 65536 ||
    !Buffer.isBuffer(stage.signatureBytes) ||
    stage.signatureBytes.length !== 64
  )
    throw error('firma');
  try {
    manifest = verificarManifiesto(stage.manifestBytes, stage.signatureBytes, clavePublica);
  } catch {
    throw error('firma');
  }
  const asset = manifest.archivos[0];
  if (manifest.version !== version) throw error('release');
  if (
    asset.tamano > MAX_INSTALL ||
    !Buffer.isBuffer(stage.installerBytes) ||
    stage.installerBytes.length !== asset.tamano ||
    digest(stage.installerBytes) !== asset.sha256
  )
    throw error('hash');
  return asset;
}
async function bounded(response, max) {
  const size = response.headers.get('content-length');
  if (size !== null && (!/^\d+$/.test(size) || Number(size) > max)) throw error('release');
  if (!response.body?.getReader) throw error('red');
  const chunks = [];
  let len = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      len += value.length;
      if (len > max) throw error('release');
      chunks.push(Buffer.from(value));
    }
  } catch (e) {
    await reader.cancel().catch(() => {});
    throw e;
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, len);
}
function crearActualizador({
  repositorio,
  clavePublica,
  versionActual,
  cargarCredencial,
  platform,
  fetchImpl = globalThis.fetch,
}) {
  let oferta,
    preparado,
    localBusy = false;
  const configurado =
    typeof repositorio === 'string' &&
    REPO.test(repositorio) &&
    !!clavePublica &&
    !!platform &&
    versionValida(versionActual) &&
    typeof cargarCredencial === 'function';
  const base = configurado ? 'https://api.github.com/repos/' + repositorio : null;
  const wrapper =
    (fn) =>
    async (...args) => {
      try {
        return await fn(...args);
      } catch (e) {
        throw datoError(e);
      }
    };
  const requireConfig = () => {
    if (!configurado) throw error('no_configurado');
  };
  async function single(fn) {
    requireConfig();
    if (localBusy) throw error('pendiente');
    localBusy = true;
    try {
      return await fn();
    } finally {
      localBusy = false;
    }
  }
  async function auth() {
    let token;
    try {
      token = await cargarCredencial();
    } catch {
      throw error('credencial');
    }
    if (typeof token !== 'string' || !/^[A-Za-z0-9_.-]{16,512}$/.test(token))
      throw error('credencial');
    return token;
  }
  async function get(url, token, accept) {
    try {
      return await fetchImpl(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(25000),
        headers: {
          Accept: accept,
          'User-Agent': 'TITAN actualizador local',
          ...(token
            ? { Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' }
            : {}),
        },
      });
    } catch {
      throw error('red');
    }
  }
  async function json(url, token) {
    const response = await get(url, token, 'application/vnd.github+json');
    if (!response.ok) throw error('red');
    try {
      return JSON.parse((await bounded(response, 1024 ** 2)).toString('utf8'));
    } catch (e) {
      if (e?.code) throw e;
      throw error('red');
    }
  }
  async function privacidad(token) {
    const repo = await json(base, token);
    if (
      repo?.private !== true ||
      repo?.visibility !== 'private' ||
      repo?.full_name?.toLowerCase() !== repositorio.toLowerCase()
    )
      throw error('no_privado');
  }
  function exactAsset(release, name) {
    const assets = release.assets.filter((a) => a?.name === name);
    if (assets.length !== 1 || !Number.isSafeInteger(assets[0].id) || assets[0].id < 1)
      throw error('release');
    return assets[0].id;
  }
  async function bytes(id, token, limit) {
    let r = await get(base + '/releases/assets/' + id, token, 'application/octet-stream');
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      let u;
      try {
        u = new URL(r.headers.get('location'));
      } catch {
        throw error('red');
      }
      if (
        u.protocol !== 'https:' ||
        u.port ||
        u.username ||
        u.password ||
        !['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(
          u.hostname,
        )
      )
        throw error('red');
      // GitHub CDN redirect never receives the Credential Manager token.
      r = await get(u.href, null, 'application/octet-stream');
    }
    if (!r.ok) throw error('red');
    return bounded(r, limit);
  }
  async function buscar() {
    return single(async () => {
      oferta = null;
      preparado = null;
      const token = await auth();
      await privacidad(token);
      const release = await json(base + '/releases/latest', token);
      const version =
        typeof release?.tag_name === 'string' && release.tag_name.startsWith('v')
          ? release.tag_name.slice(1)
          : '';
      if (
        !versionValida(version) ||
        release.draft !== false ||
        release.prerelease !== false ||
        !Array.isArray(release.assets)
      )
        throw error('release');
      if (compare(version, versionActual) <= 0) return { version: null, cambios: '' };
      oferta = {
        version,
        archivo: exactAsset(release, 'TITAN-' + version + '-windows-x64.exe'),
        manifiesto: exactAsset(release, 'manifiesto.json'),
        firma: exactAsset(release, 'manifiesto.ed25519'),
      };
      return {
        version,
        cambios:
          typeof release.body === 'string'
            ? release.body.slice(0, 6000).split(token).join('[omitido]')
            : '',
      };
    });
  }
  async function preparar({ version } = {}) {
    return single(async () => {
      preparado = null;
      if (!oferta || oferta.version !== version) throw error('seleccion');
      const token = await auth();
      await privacidad(token);
      const manifestBytes = await bytes(oferta.manifiesto, token, 65536);
      const signatureBytes = await bytes(oferta.firma, token, 64);
      let decoded;
      try {
        decoded = verificarManifiesto(manifestBytes, signatureBytes, clavePublica);
      } catch {
        throw error('firma');
      }
      const asset = decoded.archivos[0];
      if (decoded.version !== version || asset.tamano > MAX_INSTALL) throw error('release');
      const installerBytes = await bytes(oferta.archivo, token, asset.tamano);
      comprobar({ manifestBytes, signatureBytes, installerBytes }, version, clavePublica);
      const stageId = await platform.stage({
        version,
        manifestBytes,
        signatureBytes,
        installerBytes,
      });
      if (!idValido(stageId)) throw error('local');
      preparado = { version, stageId };
      return { ...preparado };
    });
  }
  async function programar(record) {
    if (platform.capacidadInstalar === false) throw error('no_instalacion');
    return platform.withLock(async () => {
      if (await platform.readPending()) throw error('pendiente');
      if (!seguro(await platform.leerSeguridad())) throw error('seguridad');
      await platform.savePending(record);
      try {
        await platform.launchRecovery();
      } catch {
        await platform.savePending(null);
        throw error('local');
      }
      return { pendiente: record.tipo };
    });
  }
  return Object.freeze({
    estado: wrapper(async () => ({
      instalada: versionActual,
      anterior: configurado ? (await platform.readPrevious())?.version || null : null,
      pendiente: configurado ? (await platform.readPending())?.tipo || null : null,
      disponible: configurado,
      puedeInstalar: configurado && platform.capacidadInstalar === true,
      aviso: configurado ? (await platform.leerResultado?.()) || null : null,
    })),
    buscar: wrapper(buscar),
    preparar: wrapper(preparar),
    solicitarInstalacion: wrapper(async ({ stageId } = {}) =>
      single(async () => {
        if (!preparado || preparado.stageId !== stageId) throw error('preparado');
        comprobar(await platform.readStage(stageId), preparado.version, clavePublica);
        return programar({
          tipo: 'instalacion',
          fase: 'pendiente',
          actual: versionActual,
          objetivo: preparado.version,
          stageId,
        });
      }),
    ),
    solicitarVuelta: wrapper(async () =>
      single(async () => {
        const anterior = await platform.readPrevious();
        if (
          !idValido(anterior?.backupId) ||
          !versionValida(anterior.version) ||
          anterior.version === versionActual
        )
          throw error('anterior');
        return programar({
          tipo: 'restauracion',
          fase: 'pendiente',
          actual: versionActual,
          objetivo: anterior.version,
          anterior: anterior.backupId,
        });
      }),
    ),
  });
}
async function recuperarPendiente({ platform, clavePublica }) {
  return platform
    .withLock(async () => {
      let p = await platform.readPending();
      if (!p) return null;
      if (
        !['instalacion', 'restauracion'].includes(p.tipo) ||
        !['pendiente', 'en-curso', 'restaurando', 'verificado'].includes(p.fase) ||
        !versionValida(p.actual) ||
        !versionValida(p.objetivo) ||
        (p.tipo === 'instalacion' && !idValido(p.stageId)) ||
        (p.tipo === 'restauracion' && !idValido(p.anterior))
      )
        throw error('local');
      await platform.waitForExit();
      if (p.fase === 'pendiente') {
        if (!seguro(await platform.leerSeguridad())) {
          await platform.report?.({ codigo: 'seguridad', version: p.actual });
          await platform.savePending(null);
          throw error('seguridad');
        }
        try {
          if (p.tipo === 'instalacion')
            comprobar(await platform.readStage(p.stageId), p.objetivo, clavePublica);
        } catch (e) {
          await platform.report?.({ codigo: datoError(e).code, version: p.actual });
          await platform.savePending(null);
          throw e;
        }
        const backupId = await platform.backup({ version: p.actual });
        if (!idValido(backupId)) throw error('local');
        p = { ...p, fase: 'en-curso', backupId };
        await platform.savePending(p);
        try {
          if (p.tipo === 'instalacion') {
            const pack = await platform.readStage(p.stageId);
            const asset = comprobar(pack, p.objetivo, clavePublica);
            await platform.install({
              stageId: p.stageId,
              version: p.objetivo,
              nombre: asset.nombre,
              sha256: asset.sha256,
            });
          } else await platform.restore({ backupId: p.anterior, version: p.objetivo });
          if ((await platform.launchAndCheck({ version: p.objetivo })) !== true)
            throw error('local');
        } catch {
          p = { ...p, fase: 'restaurando' };
          await platform.savePending(p);
        }
        if (p.fase === 'en-curso') {
          p = { ...p, fase: 'verificado' };
          await platform.savePending(p);
        }
      }
      if (!idValido(p.backupId)) throw error('local');
      let resultado;
      if (p.fase === 'verificado') {
        await platform.savePrevious({ version: p.actual, backupId: p.backupId });
        resultado = { codigo: 'actualizado', version: p.objetivo };
      } else {
        await platform.restore({ backupId: p.backupId, version: p.actual });
        if ((await platform.launchAndCheck({ version: p.actual })) !== true) throw error('local');
        resultado = { codigo: 'revertido', version: p.actual };
      }
      await platform.report?.(resultado);
      await platform.savePending(null);
      return resultado;
    })
    .catch((e) => {
      throw datoError(e);
    });
}
module.exports = { crearActualizador, recuperarPendiente, versionValida };
