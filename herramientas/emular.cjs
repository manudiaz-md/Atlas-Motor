"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { auditarPar } = require("../paginas/prevuelo.js");
const { verificar } = require("../paginas/checksums-ms43.js");

const version = "0.2.0";
const digests = {
  linux: "6836344371dae80f10a9b0dfb160fd71ae139dae816628ed68db2e404f07eeac",
  win32: "963ec38facd9ea5fb5604f0293d2d6f728915f5cd7627a2f15d8a4333ebcb50c",
};

const hash = (b) => createHash("sha256").update(b).digest("hex");

function readLimited(file, max, exact = false) {
  const fd = fs.openSync(file, "r");
  try {
    const s = fs.fstatSync(fd);
    if (!s.isFile() || s.size < 1 || s.size > max || (exact && s.size !== max)) {
      throw Error("Archivo no válido: tamaño o tipo no admitido.");
    }

    const b = Buffer.alloc(s.size + 1);
    let n = 0;
    while (n < b.length) {
      const got = fs.readSync(fd, b, n, b.length - n, null);
      if (!got) break;
      n += got;
    }
    if (n !== s.size) throw Error("El archivo cambió durante la lectura.");

    return b.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

function checkPair(a, b, verify = verificar) {
  const toArray = (v) => v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
  const r = auditarPar(toArray(a), toArray(b), verify);
  if (!r.integridad.every((x) => x.resultado?.coincide === true)) {
    const e = Error("Emulación bloqueada: los cuatro checksums soportados deben coincidir en ambos BIN.");
    e.auditoria = r;
    throw e;
  }
  return r;
}

function verdict(code) {
  if (code === 0) return "Sin fallos de software detectados; revisar las diferencias";
  if (code === 1) return "Falló una comprobación de software";
  if (code === 4) return "Incompleto: faltan comprobaciones de software";
  throw Error("El emulador no produjo un resultado válido.");
}

function run(exe, args, options) {
  const r = spawnSync(exe, args, { ...options, stdio: "ignore", windowsHide: true, timeout: options.timeout ?? 120000 });
  if (r.error || !Number.isInteger(r.status)) {
    throw Error("No se pudo completar la ejecución de " + path.basename(exe) + ".");
  }
  return r.status;
}

function files(root) {
  const out = [];
  for (const item of fs.readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, item.name);
    if (item.isDirectory()) out.push(...files(p));
    else if (item.isFile()) out.push(p);
  }
  return out;
}

function officialPaths(bundle) {
  const all = files(bundle);
  const candidates = all.filter((p) => /^ms43sim(?:\.exe)?$/i.test(path.basename(p)));
  if (candidates.length !== 1) throw Error("La estructura del ZIP no coincide con la esperada.");

  const exe = candidates[0];
  const drive = path.join(path.dirname(exe), "drives", "warm-start.drive");
  if (!all.includes(drive)) throw Error("No se encontró la batería estándar junto al ejecutable.");

  return { exe, drive };
}

function doCompare(exe, drive, temp, original, candidato, suite = false, diagnostico = null) {
  const a = path.join(temp, "original.bin");
  const b = path.join(temp, "candidato.bin");
  const out = path.join(temp, "comparacion");
  fs.writeFileSync(a, original, { flag: "wx", mode: 0o400 });
  fs.writeFileSync(b, candidato, { flag: "wx", mode: 0o400 });

  const escenarios = suite ? ["--drives", path.dirname(drive), "--jobs", "2"] : ["--drive", drive];
  const code = run(exe, ["compare", a, b, "--raw", ...escenarios, "--out", out], {
    cwd: path.dirname(exe),
    timeout: suite ? 600000 : 180000,
  });
  const estado = verdict(code);

  const summary = suite ? readLimited(path.join(out, "summary.md"), 128 * 1024).toString("utf8") : "";
  const paths = suite ? files(out).filter((p) => path.basename(p) === "compare-report.md").sort() : [path.join(out, "compare-report.md")];
  if (suite && paths.length !== 7) throw Error("La batería no acredita sus siete comparaciones.");

  const reports = paths.map((p) => readLimited(p, 128 * 1024).toString("utf8"));
  const md = [summary, ...reports].filter(Boolean).join("\n\n");
  if (Buffer.byteLength(JSON.stringify(md)) > 1500 * 1024) throw Error("El informe excede el tamaño del formato TITÁN.");

  const assessment = JSON.parse(readLimited(path.join(out, "assessment.json"), 1024 * 1024).toString("utf8"));
  if (!assessment || typeof assessment !== "object" || Array.isArray(assessment)) {
    throw Error("No hay evaluación estructurada.");
  }

  const huellaOriginal = hash(original);
  const huellaCandidato = hash(candidato);
  if (
    reports.some((md) => !md.toLowerCase().includes(huellaOriginal) || !md.toLowerCase().includes(huellaCandidato)) ||
    hash(readLimited(a, 524288, true)) !== huellaOriginal ||
    hash(readLimited(b, 524288, true)) !== huellaCandidato
  ) {
    throw Error("El informe no acredita los dos BIN auditados.");
  }

  if (diagnostico) {
    for (const f of files(out).filter((p) => /^(assessment\.json|compare-report\.md|drive-report\.md|summary\.md|verdict\.txt)$/i.test(path.basename(p)))) {
      const dest = path.join(diagnostico, path.relative(out, f));
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      fs.writeFileSync(dest, readLimited(f, 1024 * 1024), { flag: "wx", mode: 0o600 });
    }
  }

  return {
    formato: "titan-emulacion/1",
    emulador: "MS43_EMULATOR",
    version,
    modo: "raw",
    escenario: suite ? "bateria-estandar" : "warm-start",
    huellaOriginal,
    huellaCandidato,
    codigo: code,
    estado,
    seguridadFisica: "No evaluada",
    escrituraPermitida: false,
    fecha: new Date().toISOString(),
    informe: md,
  };
}

function writeJSON(dest, record) {
  fs.writeFileSync(dest, JSON.stringify(record, null, 2) + "\n", { flag: "wx", mode: 0o600 });
}

function backupPair(parent, original, candidato) {
  const dir = fs.mkdtempSync(path.join(parent, "TITAN-respaldo-"));
  fs.writeFileSync(path.join(dir, "original.bin"), original, { flag: "wx", mode: 0o400 });
  fs.writeFileSync(path.join(dir, "candidato.bin"), candidato, { flag: "wx", mode: 0o400 });

  const registro = {
    versionTITAN: "0.6.5",
    fecha: new Date().toISOString(),
    huellaOriginal: hash(original),
    huellaCandidato: hash(candidato),
    escrituraPermitida: false,
  };
  writeJSON(path.join(dir, "00-respaldo.json"), registro);

  return dir;
}

function main(args) {
  if (args.length !== 4 && !(args.length === 5 && args[4] === "--arranque")) {
    throw Error("Uso: node herramientas/emular.cjs original.bin candidato.bin emulador.zip evidencia.json [--arranque]");
  }
  if (process.arch !== "x64" || !digests[process.platform]) {
    throw Error("Esta integración admite Windows y Linux x64.");
  }

  const [a, b, z, o] = args.map((x) => path.resolve(x));
  if (!o.toLowerCase().endsWith(".json") || fs.existsSync(o)) throw Error("Indica un JSON nuevo para el informe.");

  const original = readLimited(a, 524288, true);
  const candidato = readLimited(b, 524288, true);
  const respaldo = backupPair(path.dirname(o), original, candidato);
  console.log("Respaldo local guardado en " + respaldo);

  let temp;
  try {
    const correccion = checkPair(original, candidato);
    writeJSON(path.join(respaldo, "01-auditoria.json"), correccion);

    const zip = readLimited(z, 48 * 1024 * 1024);
    if (hash(zip) !== digests[process.platform]) {
      throw Error("El ZIP no coincide con la distribución oficial v0.2.0 de tu sistema.");
    }

    temp = fs.mkdtempSync(path.join(os.tmpdir(), "titan-emu-"));
    const bundle = path.join(temp, "paquete");
    const p = path.join(temp, "emulador.zip");
    fs.mkdirSync(bundle);
    fs.writeFileSync(p, zip, { flag: "wx", mode: 0o600 });

    const extraido =
      process.platform === "win32"
        ? run("tar", ["-xf", p, "-C", bundle], { cwd: temp })
        : run("unzip", ["-q", p, "-d", bundle], { cwd: temp });
    if (extraido !== 0) throw Error("No se pudo extraer el ZIP oficial.");

    const { exe, drive } = officialPaths(bundle);
    if (process.platform === "linux") fs.chmodSync(exe, 0o700);

    const report = doCompare(exe, drive, temp, original, candidato, args.length === 4, path.join(respaldo, "diagnostico"));
    writeJSON(path.join(respaldo, "02-emulacion.json"), report);
    writeJSON(o, report);
    console.log("Informe guardado. " + report.estado + ". Escritura bloqueada.");
  } catch (e) {
    if (e.auditoria) writeJSON(path.join(respaldo, "01-auditoria.json"), e.auditoria);
    writeJSON(path.join(respaldo, "99-incidencia.json"), { mensaje: e.message, escrituraPermitida: false });
    throw e;
  } finally {
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { hash, checkPair, verdict, doCompare, backupPair, officialPaths };
