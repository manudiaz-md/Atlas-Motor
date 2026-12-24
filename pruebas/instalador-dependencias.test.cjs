'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {isBuiltin} = require('node:module');
const assert = require('node:assert/strict');
const test = require('node:test');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const exists = file => fs.existsSync(path.join(root, file));
const slashes = file => file.replaceAll('\\', '/');

function inspect(manifest) {
  const block = manifest.split(/\r?\n(?=\[)/).find(section => section.startsWith('[Files]'));
  assert.ok(block, 'Falta [Files]');
  const packed = new Set();
  for (const line of block.split(/\r?\n/).filter(line => /^Source:/i.test(line))) {
    const m = /^Source:\s*"\{#Staging\}\\([^"]+)";\s*DestDir:\s*"\{app\}([^"]*)"/i.exec(line);
    if (!m) {
      assert.match(line, /^Source:\s*"\{#Launcher\}";\s*DestDir:\s*"\{app\}";\s*DestName:\s*"TITAN\.exe"/i);
      packed.add('TITAN.exe');
      continue;
    }
    const source = slashes(m[1]);
    const dir = slashes(m[2]).replace(/^\//, '');
    const dest = /;\s*DestName:\s*"([^"]+)"/i.exec(line)?.[1] ?? path.posix.basename(source);
    assert.equal(path.posix.join(dir, dest), source, 'Destino distinto de su ruta de ejecución: ' + source);
    if (!/skipifsourcedoesntexist/i.test(line)) packed.add(source);
  }

  const needed = new Set();
  const visited = new Set();
  const seed = ['app/iniciar.cjs', 'agente/servidor-mcp.cjs'];
  const missingTarget = new Set();
  function add(file) {
    assert.ok(file && !path.posix.isAbsolute(file) && !file.startsWith('../'), 'Ruta fuera del paquete: ' + file);
    needed.add(file);
    if (!['runtime/node.exe', 'TITAN.exe'].includes(file) && !exists(file)) missingTarget.add(file);
  }
  function visit(file) {
    if (visited.has(file)) return;
    visited.add(file);
    add(file);
    if (missingTarget.has(file) || !/\.(?:cjs|js|html)$/i.test(file)) return;
    const source = read(file);
    const dir = path.posix.dirname(file);
    if (/\.(?:js|cjs)$/.test(file)) {
      for (const m of source.matchAll(/\brequire\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g)) {
        const mod = m[2];
        if (isBuiltin(mod)) continue;
        assert.match(mod, /^\.\.?\//, 'Dependencia no incluida en el runtime: ' + mod);
        const base = path.posix.normalize(path.posix.join(dir, mod));
        visit([base, base+'.js', base+'.cjs', base+'.json', base+'/index.js'].find(exists) ?? base);
      }
      for (const m of source.matchAll(/\b(?:path\.)?join\(\s*__dirname\s*,\s*((?:(?:['"][^'"\r\n]+['"])\s*,?\s*)+)\)/g)) {
        const segments = [...m[1].matchAll(/['"]([^'"\r\n]+)['"]/g)].map(t => t[1]);
        const target = path.posix.normalize(path.posix.join(dir, ...segments));
        if (/\.(?:html|css|js|cjs|json|md|svg|jpe?g|webp|mp4)$/i.test(target)) visit(target);
      }
    } else {
      for (const m of source.matchAll(/<(?:script|img|video|source|link|a)\b[^>]*>/gi)) {
        for (const attr of m[0].matchAll(/\b(?:src|href|poster)\s*=\s*(['"])(.*?)\1/gi)) {
          const raw = attr[2].split(/[?#]/)[0];
          if (!raw || raw === '/' || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) continue;
          const decoded = decodeURIComponent(raw);
          // Ruta del servidor, no un archivo: abre el servicio de IA.
          if (decoded === '/centro-ia') continue;
          // Los recursos absolutos se resuelven desde la raíz del paquete.
          visit(path.posix.normalize(decoded.startsWith('/') ? decoded.slice(1) : path.posix.join(dir, decoded)));
        }
      }
    }
  }

  add('TITAN.exe');
  const launcher = read('lanzador/TITAN.cs');
  for (const m of launcher.matchAll(/Path\.Combine\(\s*carpeta\s*,\s*@?"([^"]+)"\s*\)/g)) {
    const file = slashes(m[1]);
    if (/\.(?:exe|cjs|html|cmd|json)$/i.test(file)) visit(file);
  }
  for (const file of seed) visit(file);

  // El servidor admite páginas, scripts y multimedia en directorios separados con estas extensiones.
  // Los enumeramos aunque todavía no estén enlazados en el HTML.
  const server = read('app/iniciar.cjs');
  const staticExt = /\((html(?:\|[a-z0-9]+)+)\)\$\/u\.exec\(\s*name\s*,?\s*\)/.exec(server);
  assert.ok(staticExt, 'Cambió la ruta estática; actualiza el rastreo de [Files]');
  const ext = new Set(staticExt[1].split('|'));
  for (const dir of ['paginas', 'media']) {
    if (!exists(dir)) continue;
    for (const f of fs.readdirSync(path.join(root, dir), {withFileTypes:true})) {
      if (f.isFile() && ext.has(path.extname(f.name).slice(1))) visit(path.posix.join(dir, f.name));
    }
  }
  return {needed, absent: [...needed].filter(file => !packed.has(file)).sort(), missingTarget: [...missingTarget]};
}

const manifest = read('instalador/TITAN.iss');
test('el instalador incluye el grafo local del lanzador, el servidor y el agente', () => {
  const result = inspect(manifest);
  assert.deepEqual(result.missingTarget, [], 'Dependencias que no existen en origen');
  assert.deepEqual(result.absent, [], 'Dependencias obligatorias fuera de [Files]');
});

test('la comprobación detecta una ficha, una portada multimedia y el runtime ausentes', () => {
  for (const target of ['docs/fichas/inventario-ampliado.json','media/BMW en el garaje.jpg','runtime/node.exe']) {
    const without = manifest.split(/\r?\n/).filter(line => !line.startsWith('Source: "{#Staging}\\'+target.replaceAll('/','\\')+'"')).join('\n');
    assert.ok(inspect(without).absent.includes(target), target);
  }
});
