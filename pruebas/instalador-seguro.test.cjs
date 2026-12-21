'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','instalador','TITAN.iss'),'utf8').replace(/^\uFEFF/,'');
const block=name=>src.split(/\r?\n(?=\[)/).find(section=>section.startsWith('['+name+']'))||'';
test('Inno obliga a dar staging, lanzador y salida sin copia directa del sistema',()=>{
 for(const def of ['Staging','Launcher','Output'])assert.match(src,new RegExp('#ifndef '+def+'\\s+#error'));
 assert.match(src,/^PrivilegesRequired=lowest$/mi);
 assert.match(src,/^DefaultDirName=\{localappdata\}\\Programs\\TITAN Rev 7 Pruebas$/mi);
 assert.match(src,/^MinVersion=10\.0\.22000$/mi);
 assert.doesNotMatch(src,/^\[(?:UninstallRun|Registry|InstallDelete|UninstallDelete)\]/mi);
 assert.doesNotMatch(src,/ExecutionPolicy|RunAs|pnputil|HKEY_|HKLM|PrivilegesRequired\s*=\s*admin/i);
});
test('Manifiesto Inno contiene únicamente una lista explícita de archivos de la aplicación',()=>{
 const files=block('Files');
 const lines=files.split(/\r?\n/).filter(l=>l.startsWith('Source:'));
 assert.ok(lines.length>30);
 for(const l of lines){
  assert.match(l,/^Source: "\{#(?:Staging|Launcher)\}/);
  assert.doesNotMatch(l,/[?*]|recursesubdirs|createallsubdirs|[A-Z]:\\/i);
  assert.doesNotMatch(l,/(?:\\|")(?:(?:capturas|copias|pruebas de banco|node_modules|\.git|drivers)(?:\\|")|(?:registro.*\.jsonl|OBD\.INI|EDIABAS\.INI))/i);
  assert.doesNotMatch(l,/\.(?:bin|prg|grp|inf|sys|dll|cat|trc)(?:"|;)/i);
 }
 for(const p of ['app\\iniciar.cjs','runtime\\node.exe','runtime\\LICENSE','agente\\panel.html','Abrir TITAN Agente.cmd'])assert.ok(lines.some(l=>l.includes('{#Staging}\\'+p+'"')),p);
 assert.equal(lines.filter(l=>l.includes('{#Launcher}')).length,1);
});
test('Acceso normal por usuario y acceso Agente opcional, sin arranque automático',()=>{
 const icons=block('Icons');
 assert.match(icons,/Name: "\{group\}\\TITAN"; Filename: "\{app\}\\TITAN\.exe"/);
 assert.match(icons,/Name: "\{group\}\\TITAN Agente"; Filename: "\{app\}\\TITAN\.exe"; Parameters: "--agente";[^\r\n]+Tasks: agente/);
 assert.match(block('Tasks'),/^Name: "agente";[^\r\n]+Flags: unchecked$/mi);
 assert.doesNotMatch(src,/runhidden|Startup|{userstartup}|{commonstartup}/i);
});

test('Final opcional: solo TITÁN Agente y la guía HTML local; nunca en silencio',()=>{
 const run=block('Run').split(/\r?\n/).filter(l=>l.startsWith('Filename:'));
 assert.equal(run.length,4);
 for(const l of run){
  assert.match(l,/Flags: postinstall(?: unchecked)? skipifsilent (?:shellexec )?nowait; Check: Claude(?:No)?Detectado$/);
  if(l.includes('Configurar con ayuda de la IA')){
   assert.match(l,/^Filename: "\{app\}\\TITAN\.exe"; Parameters: "--agente";/);
   assert.doesNotMatch(l,/shellexec/);
   assert.equal(l.includes(' unchecked '),l.endsWith('ClaudeNoDetectado'));
  }else{
   assert.match(l,/^Filename: "\{app\}\\Primeros pasos\.html";/);
   assert.match(l,/shellexec/);
   assert.equal(l.includes(' unchecked '),l.endsWith('ClaudeDetectado'));
  }
 }
 assert.equal(run.filter(l=>l.endsWith('ClaudeDetectado')).length,2);
 assert.equal(run.filter(l=>l.endsWith('ClaudeNoDetectado')).length,2);
 const code=block('Code');
 assert.equal([...code.matchAll(/FileExists\(AddBackslash\(Local\)/g)].length,3);
 assert.match(code,/Result := not ClaudeDesktopPresente;/);
 assert.doesNotMatch(code,/\b(?:Exec|ShellExec|RegWrite\w*|SaveStringToFile)\s*\(/i);
});

test('Primeros pasos y los módulos de conexión e informe se instalan de forma explícita',()=>{
 const files=block('Files');
 for(const p of ['Primeros pasos.html','Primeros pasos.pdf','docs\\primeros-pasos.md','escritorio\\primeros-pasos.cjs','escritorio\\recoger-vehiculo.cjs','escritorio\\informes.cjs']){
  const line=files.split(/\r?\n/).find(l=>l.startsWith('Source: "{#Staging}\\'+p+'"'));
  assert.ok(line,p);
  assert.doesNotMatch(line,/skipifsourcedoesntexist/i);
 }
 const icons=block('Icons');
 assert.match(icons,/Name: "\{group\}\\Primeros pasos"; Filename: "\{app\}\\Primeros pasos\.html"/);
 assert.match(icons,/Name: "\{group\}\\Primeros pasos \(PDF\)"; Filename: "\{app\}\\Primeros pasos\.pdf"/);
});
