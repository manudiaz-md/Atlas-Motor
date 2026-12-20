'use strict';
// Comprobaciones estáticas del instalador y del lanzador. La compilación real se hace en Windows.
const test = require('node:test'), a = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const raiz = path.join(__dirname, '..'), dir = path.join(raiz, 'instalador');
const leer = f => fs.readFileSync(path.join(raiz, f), 'utf8').replace(/^\uFEFF/, '');
const iss = leer('instalador/TITAN.iss'), lanzador = leer('lanzador/TITAN.cs');
const ps1 = fs.readdirSync(dir).filter(f => f.endsWith('.ps1'));
const cmd = fs.readdirSync(dir).filter(f => f.endsWith('.cmd'));
const huellaNode = leer('Abrir TITAN.cmd').match(/-ne '([0-9a-f]{64})'/i)[1].toUpperCase();

test('el repositorio no contiene archivos de BMW ni instaladores compilados', t => {
  let lista;
  try { lista = cp.execFileSync('git', ['ls-files'], { cwd: raiz, encoding: 'utf8' }).split('\n'); }
  catch { return t.skip('git no disponible'); }
  a.deepEqual(lista.filter(f => /\.(prg|grp|ipo|dll|exe|bin)$/i.test(f) || /^Instalador TITAN\//.test(f)), []);
});

test('.gitignore excluye SGBD, instaladores y el lanzador compilado', () => {
  const g = leer('.gitignore').split(/\r?\n/);
  for (const l of ['/Instalador TITAN/', '*.prg', '*.PRG', '*.grp', '*.ipo', '/TITAN.exe', 'registro-lanzador.txt']) a.ok(g.includes(l), l);
});

test('PowerShell e Inno Setup con BOM UTF-8 para los acentos', () => {
  for (const f of [...ps1.map(f => 'instalador/' + f), 'instalador/TITAN.iss'])
    a.equal(fs.readFileSync(path.join(raiz, f)).subarray(0, 3).toString('hex'), 'efbbbf', f);
});

test('los .cmd son ASCII y solo Configurar cable solicita elevación', () => {
  for (const f of cmd) {
    const t = fs.readFileSync(path.join(dir, f));
    a.ok([...t].every(x => x < 128), f + ' no es ASCII');
    const s = t.toString();
    if (f === 'Configurar cable.cmd') {
      a.match(s, /net session/); a.match(s, /-Verb RunAs/);
    } else {
      a.doesNotMatch(s, /net session|RunAs|ExecutionPolicy|Set-ExecutionPolicy/i);
      a.match(s, /exit \/b %resultado%/);
    }
    a.ok(ps1.includes(s.match(/%~dp0([\w-]+\.ps1)/)[1]), f);
  }
  a.match(leer('.gitattributes'), /\*\.cmd text eol=crlf/);
  a.match(leer('.gitattributes'), /\*\.iss text eol=crlf/);
});

test('SinControlador no consulta ni exporta FTDI; Inno protege el componente y la comprobación no eleva', () => {
  const c = leer('instalador/compilar.ps1');
  a.match(c, /\[switch\]\$SinControlador/);
  a.match(c, /if \(-not \$SinControlador\) \{\s+try \{ Exigir-Administrador/);
  a.match(c, /if \(\$SinControlador\) \{[^}]+\} else \{[\s\S]+Get-WindowsDriver[\s\S]+pnputil\.exe \/export-driver/);
  a.match(c, /\/DConControlador=\$conControlador/);
  for (const fragmento of ['Name: "ftdi";', 'Source: "{#Ftdi}', 'Filename: "{sys}\\pnputil.exe";', 'configurar-cable.ps1']) {
    const guardado = iss.split('#if ConControlador == "1"').slice(1).map(s => s.split('#endif')[0]);
    a.ok(guardado.some(s => s.includes(fragmento)), fragmento);
  }
  const comprobacion = iss.split(/\r?\n/).find(s => s.startsWith('Filename:') && s.includes('comprobar.ps1'));
  a.match(comprobacion, /runasoriginaluser/);
  a.doesNotMatch(comprobacion, /ExecutionPolicy|Bypass/);
});

test('el ensamblado parte de archivos versionados y Node propio, no de la carpeta de trabajo', () => {
  const c = leer('instalador/compilar.ps1');
  for (const s of ['ls-files --cached -z', 'runtime/node.exe', '[Guid]::NewGuid()', '/DTitan=$fuentes', '/DRepositorio=$raiz']) a.ok(c.includes(s), s);
  for (const s of ['capturas', 'copias', 'pruebas de banco', '\\.token', '\\.env']) a.ok(c.includes(s), s);
  a.match(c, /finally \{\s+Verificar-SinEnlaces \$trabajo/);
});

test('nada se descarga: instalación y compilación sin conexión', () => {
  for (const f of ps1) a.doesNotMatch(leer('instalador/' + f), /Invoke-WebRequest|Invoke-RestMethod|Start-BitsTransfer|https?:\/\/|DownloadFile|curl/i, f);
  a.doesNotMatch(iss, /https?:\/\/|\[Code\][\s\S]*DownloadTemporaryFile/i);
  a.doesNotMatch(lanzador, /WebClient|HttpClient|https?:\/\/(?!127\\\.0)/);
});

test('ningún archivo del instalador lleva guiones bajos en el nombre', () => {
  for (const f of [...fs.readdirSync(dir), ...fs.readdirSync(path.join(raiz, 'lanzador'))]) a.ok(!f.includes('_'), f);
});

test('el instalador no puede compilarse dentro del repositorio', () => {
  a.ok(leer('instalador/compilar.ps1').includes("StartsWith($raiz + '\\'"));
});

test('la compilación se detiene si fallan las pruebas', () => {
  const c = leer('instalador/compilar.ps1');
  a.ok(c.indexOf("'# fail 0'") > 0 && c.indexOf("'# fail 0'") < c.indexOf('& $iscc'));
});

test('Inno Setup: Windows de 64 bits, español, administrador y comprimido', () => {
  for (const l of ['ArchitecturesAllowed=x64compatible', 'PrivilegesRequired=admin', 'compiler:Languages\\Spanish.isl', 'Compression=lzma2/ultra64', 'SolidCompression=yes', 'DefaultDirName=C:\\TITAN', 'ChangesEnvironment=yes'])
    a.ok(iss.includes(l), l);
});

test('TITÁN se copia sin repositorio ni datos de trabajo', () => {
  const ex = iss.match(/Source: "\{#Titan\}\\\*";.*Excludes: "([^"]+)"/)[1].split(',');
  for (const e of ['\\.git', '\\capturas', '\\copias', '\\pruebas de banco', 'registro-local.jsonl', 'registro-lanzador.txt']) a.ok(ex.includes(e), e);
});

test('los programas BMW van a sus rutas y no se borran al desinstalar', () => {
  for (const r of ['C:\\EDIABAS', 'C:\\EC-APPS\\INPA', 'C:\\NCSEXPER', 'C:\\EC-APPS\\NFS']) {
    const l = iss.split(/\r?\n/).find(x => x.startsWith(`Source: "${r}\\*"`));
    a.ok(l, r); a.match(l, new RegExp(`DestDir: "${r.replace(/\\/g, '\\\\')}"`)); a.match(l, /uninsneveruninstall/);
  }
});

test('copia de seguridad antes de reemplazar cada carpeta; si falla, no instala', () => {
  const codigo = iss.slice(iss.indexOf('function PrepareToInstall'));
  for (const r of ['C:\\TITAN', 'C:\\EDIABAS', 'C:\\EC-APPS\\INPA', 'C:\\NCSEXPER', 'C:\\EC-APPS\\NFS']) a.ok(codigo.includes(`Respaldar('${r}')`), r);
  a.match(codigo, /OBD\.INI/);
  a.match(codigo, /No se ha instalado nada/);
});

test('los datos de trabajo nunca se sobrescriben ni se borran', () => {
  for (const l of iss.split(/\r?\n/).filter(x => /Components: datos/.test(x) && x.startsWith('Source')))
    a.match(l, /onlyifdoesntexist[\s\S]*uninsneveruninstall/);
  for (const d of ['capturas', 'copias', 'pruebas de banco']) a.match(iss, new RegExp(`Name: "\\{app\\}\\\\${d}"; Permissions: users-modify; Flags: uninsneveruninstall`));
});

test('al desinstalar solo se cierra el Node de C:\\TITAN', () => {
  a.match(iss, /Get-Process node[^\n]*\$_\.Path -like 'C:\\TITAN\\\*'/);
  a.doesNotMatch(iss, /taskkill[^\n]*node\.exe/i);
});

test('el lanzador comprueba la misma huella de Node y no abre el navegador dos veces', () => {
  a.equal(lanzador.match(/HuellaNode = "([0-9A-F]{64})"/)[1], huellaNode);
  a.equal(leer('instalador/comun.ps1').match(/HuellaNode = '([0-9A-F]{64})'/)[1], huellaNode);
  a.match(lanzador, /TITAN_LANZADOR"\] = "1"/);
  a.match(leer('iniciar.cjs'), /process\.env\.TITAN_LANZADOR!=='1'/);
  a.match(lanzador, /--app=/);
});

test('el lanzador lee la dirección exacta que imprime el servidor', () => {
  const re = new RegExp(lanzador.match(/Regex\.Match\(a\.Data, @"([^"]+)"\)/)[1]);
  a.ok(re.test('http://127.0.0.1:51234/'));
  a.ok(!re.test('http://example.com:80/'));
});

test('el icono es un .ico válido con 256 px', () => {
  const b = fs.readFileSync(path.join(raiz, 'lanzador/titan.ico'));
  a.equal(b.readUInt16LE(0), 0); a.equal(b.readUInt16LE(2), 1);
  const n = b.readUInt16LE(4); a.ok(n >= 4);
  a.ok([...Array(n).keys()].some(i => b[6 + 16 * i] === 0), 'falta la imagen de 256 px');
});

test('las huellas de la comprobación coinciden con las fijadas en TITÁN', () => {
  const t = leer('instalador/comprobar.ps1').toLowerCase();
  const fuentes = ['escritorio/bridge.cjs', 'escritorio/inpa.cjs', 'escritorio/utilidades.cjs'].map(f => leer(f).toLowerCase()).join('\n');
  const huellas = [...t.matchAll(/'([0-9a-f]{64})'/g)].map(m => m[1]);
  a.ok(huellas.length >= 5);
  for (const h of huellas) a.ok(fuentes.includes(h), 'huella no fijada en TITÁN: ' + h);
});

test('el cable queda en COM1, como esperan OBD.INI y TITÁN', () => {
  a.match(leer('instalador/configurar-cable.ps1'), /PortName -Value 'COM1'/);
  a.match(leer('instalador/configurar-cable.ps1'), /LatencyTimer -Value 1 -Type DWord/);
  a.match(leer('escritorio/obd.cjs'), /'COM1'/);
});
