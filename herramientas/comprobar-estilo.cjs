#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const vendor = path.join(__dirname, 'vendorizado', 'prettier');
const lock = require('./vendorizado/prettier/origen.json');
const baseline = require('./estilo-archivos.json');

const options = Object.freeze({
  endOfLine: 'lf',
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: true,
  trailingComma: 'all',
  htmlWhitespaceSensitivity: 'strict',
  embeddedLanguageFormatting: 'off',
});
const extensionParser = Object.freeze({
  '.js': 'babel',
  '.cjs': 'babel',
  '.mjs': 'babel',
  '.html': 'html',
  '.css': 'css',
  '.json': 'json',
});
const bundled = [
  'standalone.mjs',
  'plugins/babel.mjs',
  'plugins/estree.mjs',
  'plugins/html.mjs',
  'plugins/postcss.mjs',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
];
let runtime;

function sha256(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function verify() {
  for (const relative of bundled) {
    const expected = lock.archivos[relative];
    const actual = sha256(path.join(vendor, relative));
    if (!/^[\da-f]{64}$/.test(expected ?? '') || expected !== actual) {
      throw new Error('Prettier local no coincide con su huella: ' + relative);
    }
  }
}

async function prettier() {
  if (!runtime) {
    runtime = (async () => {
      verify();
      const [api, ...plugins] = await Promise.all(
        bundled
          .filter((name) => name.endsWith('.mjs'))
          .map((name) => import(pathToFileURL(path.join(vendor, name)).href)),
      );
      return { api, plugins: plugins.map((p) => p.default ?? p) };
    })();
  }
  return runtime;
}

function sourcePath(relative) {
  if (
    typeof relative !== 'string' ||
    relative.length < 1 ||
    /[\x00-\x1f\\:<>"|?*]/.test(relative) ||
    relative
      .split('/')
      .some((x) => ['', '.', '..', '.git', 'vendorizado'].includes(x.toLowerCase()))
  ) {
    throw new Error('Se requiere una ruta relativa del repositorio.');
  }
  const parser = extensionParser[path.extname(relative).toLowerCase()];
  if (!parser) throw new Error('Tipo de fuente no admitido: ' + relative);
  const target = path.join(root, relative);
  const stat = fs.lstatSync(target);
  const real = fs.realpathSync(target);
  const within = path.relative(fs.realpathSync(root), real);
  if (
    !within ||
    within === '..' ||
    within.startsWith('..' + path.sep) ||
    path.isAbsolute(within) ||
    !stat.isFile() ||
    stat.isSymbolicLink()
  ) {
    throw new Error('La ruta no es un archivo ordinario dentro del repositorio.');
  }
  return { target, parser };
}

function comparable(content) {
  return content.replaceAll('\r\n', '\n');
}

async function format(content, parser) {
  const { api, plugins } = await prettier();
  return api.format(content, { ...options, parser, plugins });
}

function parseArguments(argv) {
  let write = false;
  let mode = false;
  const paths = [];
  for (const arg of argv) {
    if (arg === '--escribir' || arg === '--comprobar') {
      if (mode) throw new Error('Especifica un solo modo.');
      mode = true;
      write = arg === '--escribir';
    } else if (arg.startsWith('-')) {
      throw new Error('Opción desconocida. Usa --comprobar o --escribir.');
    } else {
      paths.push(arg);
    }
  }
  return { write, paths: paths.length ? paths : baseline };
}

async function main(argv) {
  const { write, paths } = parseArguments(argv);
  if (
    !Array.isArray(paths) ||
    !paths.length ||
    paths.length !== new Set(paths.map((x) => String(x).toLowerCase())).size
  ) {
    throw new Error('La lista de estilo está vacía o contiene duplicados.');
  }
  const changes = [];
  for (const relative of paths) {
    const { target, parser } = sourcePath(relative);
    const input = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(target));
    const output = await format(input, parser);
    if (comparable(input) !== output) changes.push({ relative, target, output });
  }
  for (const { relative, target, output } of changes) {
    if (write) fs.writeFileSync(target, output);
    console[write ? 'log' : 'error']((write ? 'Formateado: ' : 'Formato pendiente: ') + relative);
  }
  if (!changes.length) console.log('Estilo correcto: ' + paths.length + ' archivo(s).');
  return !write && changes.length ? 1 : 0;
}

if (require.main === module) {
  main(process.argv.slice(2))
    .then((exit) => (process.exitCode = exit))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 2;
    });
}

module.exports = { comparable, format, parseArguments, sourcePath, verify };
