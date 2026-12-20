const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const htmlPerformance = fs.readFileSync(path.join(__dirname, "..", "paginas/performance.html"), "utf8");

function archivoDesde(buffer, nombre) {
  return {
    name: nombre,
    size: buffer.byteLength,
    arrayBuffer: async () => buffer,
    text: async () => Buffer.from(buffer).toString("utf8"),
  };
}

function entorno() {
  const nodes = Object.create(null);
  function elem() {
    return {
      value: "",
      files: [],
      multiple: false,
      style: {},
      handlers: {},
      children: [],
      addEventListener(k, f) { this.handlers[k] = f; },
      closest() { return this; },
      replaceChildren(...v) { this.children = v; },
      append(...v) { this.children.push(...v); },
    };
  }
  for (const m of htmlPerformance.matchAll(/\bid="([^"]+)"/g)) nodes[m[1]] = elem();
  const doc = {
    getElementById: (k) => nodes[k] ?? null,
    createElement: (tag) => ({ tag, textContent: "", children: [], append(...v) { this.children.push(...v); } }),
  };
  const ctx = vm.createContext({ document: doc, crypto: require("node:crypto").webcrypto, URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }, setTimeout });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "paginas/checksums-ms43.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "paginas/buscar-checksum.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "paginas/buscar-checksum-ui.js"), "utf8"), ctx);
  // Un vm.createContext es un realm distinto: su ArrayBuffer no es el mismo constructor que el
  // de este archivo, y buscar-checksum.js comprueba "instanceof ArrayBuffer". Los BIN de prueba
  // deben construirse con el Uint8Array del propio contexto para que esa comprobación pase,
  // igual que pasaría en un navegador real (un único realm).
  const Uint8ArrayCtx = vm.runInContext("Uint8Array", ctx);
  return { nodes, Uint8ArrayCtx };
}

// La interfaz exige BIN completos de 512 KiB, igual que herramientas/buscar-checksum.cjs
// (leerBinCompleto): se generan de ese tamaño aunque los bloques de prueba usen offsets bajos.
function binSintetico(Uint8ArrayCtx, tam = 524288) {
  const a = new Uint8ArrayCtx(tam);
  for (let i = 0; i < tam; i++) a[i] = (i * 37 + 11) & 0xff;
  return a.buffer;
}

async function esperar() {
  // Las acciones del botón "Ejecutar" son async; deja que el microtask queue drene.
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

test("interfaz: todos los ids que usa buscar-checksum-ui.js existen en Performance.html", () => {
  const { nodes } = entorno();
  for (const id of [
    "bc-accion", "bc-bins", "bc-bloques", "bc-algoritmo", "bc-stored", "bc-estado-inicial",
    "bc-inicio", "bc-hasta", "bc-objetivo", "bc-valor", "bc-bits", "bc-estado-txt", "bc-salida",
    "bc-ejecutar", "bc-guardar",
  ]) {
    assert.ok(nodes[id], "falta el id " + id + " en Performance.html");
  }
});

test("interfaz: proponer con un solo BIN reporta sin_contrastar, igual que el CLI", async () => {
  const { nodes, Uint8ArrayCtx } = entorno();
  const BC = require("../paginas/buscar-checksum.js");
  const buffer = binSintetico(Uint8ArrayCtx);
  const bloques = [[1000, 2000]];
  const v = new DataView(buffer);
  v.setUint16(300, 0xbeef, true);
  const objetivo = BC.crcSobreBloques(buffer, bloques, 0xbeef);
  v.setUint16(400, objetivo, true);

  nodes["bc-accion"].value = "proponer";
  nodes["bc-bins"].files = [archivoDesde(buffer, "uno.bin")];
  nodes["bc-bloques"].files = [archivoDesde(Buffer.from(JSON.stringify(bloques)), "bloques.json")];
  nodes["bc-algoritmo"].value = "crc16";
  nodes["bc-stored"].value = "0x190"; // 400

  await nodes["bc-ejecutar"].handlers.click();
  await esperar();

  assert.match(nodes["bc-estado-txt"].textContent, /Sin contrastar/);
  assert.equal(nodes["bc-guardar"].disabled, false);
});

test("interfaz: proponer con dos BIN coherentes confirma la dirección de semilla", async () => {
  const { nodes, Uint8ArrayCtx } = entorno();
  const BC = require("../paginas/buscar-checksum.js");
  const bloques = [[1000, 2000]];

  function construir(semilla) {
    const buffer = binSintetico(Uint8ArrayCtx);
    const v = new DataView(buffer);
    v.setUint16(300, semilla, true);
    v.setUint16(400, BC.crcSobreBloques(buffer, bloques, semilla), true);
    return buffer;
  }
  const a = construir(0xbeef);
  const b = construir(0xbeef);

  nodes["bc-accion"].value = "proponer";
  nodes["bc-bins"].files = [archivoDesde(a, "a.bin"), archivoDesde(b, "b.bin")];
  nodes["bc-bloques"].files = [archivoDesde(Buffer.from(JSON.stringify(bloques)), "bloques.json")];
  nodes["bc-algoritmo"].value = "crc16";
  nodes["bc-stored"].value = "0x190";

  await nodes["bc-ejecutar"].handlers.click();
  await esperar();

  assert.match(nodes["bc-estado-txt"].textContent, /confirmado/);
});

test("interfaz: buscar-valor localiza un valor plantado", async () => {
  const { nodes, Uint8ArrayCtx } = entorno();
  const buffer = binSintetico(Uint8ArrayCtx);
  new DataView(buffer).setUint16(777, 0xbeef, true);

  nodes["bc-accion"].value = "buscar-valor";
  nodes["bc-bins"].files = [archivoDesde(buffer, "uno.bin")];
  nodes["bc-bits"].value = "16";
  nodes["bc-valor"].value = "0xbeef";

  await nodes["bc-ejecutar"].handlers.click();
  await esperar();

  assert.match(nodes["bc-estado-txt"].textContent, /Aparece en 1/);
});

test("interfaz: offset mal escrito da un mensaje de error, no una excepción sin capturar", async () => {
  const { nodes, Uint8ArrayCtx } = entorno();
  nodes["bc-accion"].value = "proponer";
  nodes["bc-bins"].files = [archivoDesde(binSintetico(Uint8ArrayCtx), "uno.bin")];
  nodes["bc-bloques"].files = [archivoDesde(Buffer.from("[[1000,2000]]"), "bloques.json")];
  nodes["bc-algoritmo"].value = "crc16";
  nodes["bc-stored"].value = "no-es-hex";

  await nodes["bc-ejecutar"].handlers.click();
  await esperar();

  assert.match(nodes["bc-estado-txt"].textContent, /decimal o hexadecimal/);
  assert.equal(nodes["bc-guardar"].disabled, true);
});
