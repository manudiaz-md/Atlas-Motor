'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..','herramientas','paquete completo');
const text=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
const install=()=>text('instalar-todo.ps1'),remove=()=>text('quitar-programas-bmw.ps1');
test('envoltorios ASCII y directos; no cambian la política de PowerShell',()=>{
 for(const [cmd,ps] of [['Instalar todo.cmd','instalar-todo.ps1'],['Quitar programas BMW.cmd','quitar-programas-bmw.ps1']]){
  const s=text(cmd);a.doesNotMatch(s,/[^\x00-\x7F]/);a.match(s,/-NoProfile -File/i);a.ok(s.includes('%~dp0'+ps));
  a.doesNotMatch(s,/-ExecutionPolicy|Set-ExecutionPolicy|Unblock-File/i);
 }
});
test('el manifiesto se coteja antes de UAC, otra vez en el hijo y antes del Inno no elevado',()=>{
 const s=install(),begin=s.indexOf('$pack=Validar-PaqueteDestino $HuellaEsperada');
 a.ok(begin>0);
 const core=s.slice(begin);
 a.ok(core.indexOf('Validar-PaqueteDestino')<core.indexOf('-Verb RunAs'));
 a.ok(core.indexOf('Aplicar-BMW $pack')<core.indexOf('-Verb RunAs'));
 a.match(core,/if \(Identidad-AdministradorBMW\) \{ throw/);
 a.match(core,/-Elevado -HuellaEsperada/);
 a.ok(core.indexOf('Validar-PaqueteDestino $pack.sha')<core.indexOf('Start-Process -FilePath $exe'));
 a.doesNotMatch(core.slice(core.indexOf('Start-Process -FilePath $exe')),/-Verb RunAs/);
 a.match(s,/Verificar-ManifiestoTitan -Raiz \$root/);
 a.match(s,/El manifiesto cambió/);
});
test('el respaldo verificado precede a mover programas; no se borra ni sustituye EC-APPS entero',()=>{
 const s=install(),u=remove();
 const start=s.indexOf('function Aplicar-BMW'),stop=s.indexOf('function Preparar-ControladorFTDI',start);
 const phase=s.slice(start,stop);
 a.ok(phase.indexOf('Preparar-CapturaAnterior $bk')<phase.indexOf('Mover-SinSobrescribirBMW'));
 a.match(s,/'EDIABAS','EC-APPS','NCSEXPER'/);
 for(const dir of ['C:\\\\EC-APPS\\\\INPA','C:\\\\EC-APPS\\\\NFS'])a.match(u,new RegExp(dir));
 a.doesNotMatch(u,/(?:Remove-Item|rm) .*-(?:Recurse|Force)|rmdir\s+\/s/i);
 a.match(u,/QUITAR \$id/);a.match(u,/RESTAURAR \$id/);
 a.match(u,/Verificar-InventarioBMW \$src \$prop.Value/);
 a.match(u,/ReparsePoint/);
});
test('FTDI restringido a INF exactos y firmados, sin forzar reservar COM1 o instalar por comodín',()=>{
 const s=install();
 a.match(s,/ftdibus\.inf','ftdiport\.inf/);a.match(s,/Get-AuthenticodeSignature/);
 a.match(s,/VID_0403[&+]PID_6001/);
 a.match(s,/ComDBClaimPort\(\$db,1,\$false/);
 a.match(s,/COM1 está ocupado por otro dispositivo/);
 a.doesNotMatch(s,/\/add-driver\s+['"]?\*|\/add-driver[^\n]*\/install/);
 a.doesNotMatch(s,/https?:\/\/(?!127\.0\.0\.1)|Invoke-WebRequest|Invoke-RestMethod|Start-BitsTransfer|curl(?:\.exe)?\b|Set-ExecutionPolicy|Unblock-File/i);
});
test('PowerShell analiza los archivos destino sin ejecutarlos', {skip:process.platform!=='win32'},()=>{
 const paths=['instalar-todo.ps1','quitar-programas-bmw.ps1'].map(f=>"'"+path.join(root,f).replaceAll("'","''")+"'");
 const parser="foreach($p in @("+paths.join(',')+")) { $t=$null; $e=$null; "+
  "[void][System.Management.Automation.Language.Parser]::ParseFile($p,[ref]$t,[ref]$e); "+
  "if($e){ $e | ForEach-Object { Write-Output ($_.Extent.StartLineNumber.ToString()+': '+$_.Message) }; exit 1 } }; exit 0";
 const out=spawnSync(process.env.SystemRoot+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-Command',parser],{encoding:'utf8'});
 a.equal(out.status,0,(out.stdout||'')+'\n'+(out.stderr||''));
});
