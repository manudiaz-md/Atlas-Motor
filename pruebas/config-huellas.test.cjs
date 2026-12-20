'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../escritorio/config.json');
const resolved = require('../escritorio/config.cjs');

const root = path.resolve(__dirname, '..');
const sourceTypes = /\.(?:cjs|js|mjs|json|ps1|cmd|cs|iss|html|ya?ml)$/i;
const fueraDeFuentes = new Set([
  '.git', 'docs', 'runtime', 'capturas', 'copias', 'pruebas de banco', 'ejemplos', 'media', 'node_modules'
]);
const hex = /(?<![A-F0-9])[A-F0-9]{64}(?![A-F0-9])/gi;
const onlyPin = /^[0-9A-F]{64}(?![\s\S])/i;

function authorityPins(value) {
  if (typeof value === 'string') return onlyPin.test(value) ? [value.toUpperCase()] : [];
  return value && typeof value === 'object' ? Object.values(value).flatMap(authorityPins) : [];
}

function sources(relative = '') {
  return fs.readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap(entry => {
    const file = [relative, entry.name].filter(Boolean).join('/');
    if (entry.isSymbolicLink() || file === 'escritorio/config.json') return [];
    if (!relative && fueraDeFuentes.has(entry.name)) return [];
    if (entry.isDirectory()) return sources(file);
    return entry.isFile() && sourceTypes.test(entry.name) ? [file] : [];
  });
}

function duplicates(files, pins) {
  const found = new Map();
  for (const [file, text] of files) {
    for (const match of text.matchAll(hex)) {
      const digest = match[0].toUpperCase();
      const names = found.get(digest) ?? [];
      names.push(file);
      found.set(digest, names);
    }
  }
  return [...found].filter(([digest, names]) => pins.has(digest) || names.length > 1)
    .map(([, names]) => [...new Set(names)].join(', '));
}

test('huellas únicas en config.json: ni las herramientas ni las pruebas fijan una segunda copia', () => {
  const pins = authorityPins(config);
  assert(pins.length > 20);
  assert.equal(new Set(pins).size, pins.length, 'huella repetida dentro de config.json');
  const files = sources().map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]);
  assert.deepEqual(duplicates(files, new Set(pins)), [], 'huella duplicada fuera de config.json');
});

test('la comprobación de huellas detecta otra copia, en otra caja o dentro del mismo archivo', () => {
  const pin = config.node.sha256;
  assert.deepEqual(duplicates([['script.cjs', pin.toLowerCase()]], new Set([pin])), ['script.cjs']);
  const independent = 'b'.repeat(64);
  assert.deepEqual(duplicates([['script.cjs', independent + '\n' + independent]], new Set()), ['script.cjs']);
  assert.deepEqual(duplicates([['script.cjs', independent]], new Set()), []);
});

test('la configuración restaura las referencias del catálogo sin fijarlas dos veces', () => {
  const raw = require('../escritorio/catalogo-e46.json');
  const { modules, physicalAction } = require('../escritorio/catalogo-rev6.cjs');
  const unit = config.sgbd.fijos.motor;
  assert.equal(require('../escritorio/policy.cjs').unit, unit);
  assert.equal(physicalAction('motor', 'identificar').hash, config.sgbd.variantes[unit]);
  assert.equal(Object.hasOwn(raw.modulos.motor, 'sha256'), false);
  for (const m of Object.values(modules)) {
    for (const variant of m.variantes) assert.equal(variant.sha256, config.sgbd.variantes[variant.sgbd]);
    if (m.grupo) assert.equal(m.grupo.sha256, config.sgbd.grupos[m.grupo.archivo]);
  }
  assert.equal(resolved.entornoEdiabas.TITAN_OBD_PORT, config.obd.puerto);
  assert.equal(resolved.entornoEdiabas.TITAN_API_HASH, config.bmw.programas.apiNet32.sha256);
  assert.equal(resolved.entornoEdiabas.TITAN_EDIABAS_IF, config.obd.interfaz);
  assert(Object.isFrozen(resolved.obd));
});
