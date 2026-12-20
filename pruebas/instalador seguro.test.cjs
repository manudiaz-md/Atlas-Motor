'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','instalador','TITAN.iss'),'utf8').replace(/^\uFEFF/,'');
const block=name=>src.split(/\r?\n(?=\[)/).find(section=>section.startsWith('['+name+']'))||'';
test('Inno obliga a dar staging, lanzador y salida sin copia directa del sistema',()=>{
 for(const def of ['Staging','Launcher','Output'])assert.match(src,new RegExp('#ifndef '+def+'\\s+#error'));
 assert.match(src,/^PrivilegesRequired=lowest$/mi);
 assert.match(src,/^DefaultDirName=\{localappdata\}\\Programs\\TITAN$/mi);
 assert.match(src,/^MinVersion=10\.0\.22000$/mi);
 assert.doesNotMatch(src,/^\[(?:Run|UninstallRun|Registry|InstallDelete|UninstallDelete|Code)\]/mi);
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
 for(const p of ['iniciar.cjs','runtime\\node.exe','runtime\\LICENSE','escritorio\\agente\\panel.html','Abrir TITAN Agente.cmd'])assert.ok(lines.some(l=>l.includes('{#Staging}\\'+p+'"')),p);
 assert.equal(lines.filter(l=>l.includes('{#Launcher}')).length,1);
});
test('Acceso normal por usuario y acceso Agente opcional, sin arranque automático',()=>{
 const icons=block('Icons');
 assert.match(icons,/Name: "\{group\}\\TITAN"; Filename: "\{app\}\\TITAN\.exe"/);
 assert.match(icons,/Name: "\{group\}\\TITAN Agente"; Filename: "\{app\}\\TITAN\.exe"; Parameters: "--agente";[^\r\n]+Tasks: agente/);
 assert.match(block('Tasks'),/^Name: "agente";[^\r\n]+Flags: unchecked$/mi);
 assert.doesNotMatch(src,/postinstall|runhidden|Startup|{userstartup}|{commonstartup}/i);
});
