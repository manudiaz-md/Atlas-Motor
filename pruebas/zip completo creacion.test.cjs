'use strict';
const test=require('node:test'), a=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process'), os=require('node:os');
const root=path.join(__dirname,'..'), tools=path.join(root,'herramientas');
const creador=path.join(tools,'crear-zip-completo.ps1'), manifiesto=path.join(tools,'manifiesto-zip-completo.ps1');
const codigo=fs.readFileSync(creador,'utf8');

test('creación privada: mismo commit, solo eleva el exportador FTDI y no instala ni descarga',()=>{
 a.match(codigo,/git|archive/);
 a.match(codigo,/archive --format=zip "--output=\$fuentes" \$commit/);
 a.match(codigo,/Start-Process -FilePath \$pnputil -Verb RunAs/);
 a.equal((codigo.match(/-Verb RunAs/g)||[]).length,1);
 a.match(codigo,/\/export-driver \{0\}/);
 a.doesNotMatch(codigo,/\/add-driver|\/delete-driver|Invoke-WebRequest|Invoke-RestMethod|https?:\/\/|ExecutionPolicy Bypass/);
 a.match(codigo,/\$tar -a -cf/);
 a.match(codigo,/Confirmar-ACLPrivadaTitan \$privada \$sid/);
 a.match(codigo,/Test-Path -LiteralPath \$obd -PathType Leaf/);
 a.match(codigo,/Confirmar-FirmaHerramientaTitan \$csc/);
 a.match(codigo,/Confirmar-FirmaHerramientaTitan \$iscc/);
 a.ok(codigo.indexOf('Get-AuthenticodeSignature') < codigo.indexOf('Copiar-BmwTitan $programa.ruta'));
 a.doesNotMatch(fs.readFileSync(path.join(tools,'Crear ZIP completo.cmd'),'ascii'),/RunAs|ExecutionPolicy|net session/i);
});

const windows={skip:process.platform!=='win32'?'Fixture de Windows PowerShell/NTFS':false};
function fixture(t,body){
 const carpeta=fs.mkdtempSync(path.join(os.tmpdir(),'titan zip fixture '));
 t.after(()=>fs.rmSync(carpeta,{recursive:true,force:true}));
 const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 // Extrae únicamente funciones puras/de fixture. No ejecuta scripts de instalación
 // y no modifica la política para intentar ejecutar un .ps1 en este Windows.
 const cmd="$ErrorActionPreference='Stop'; $env:PSModulePath=Join-Path $PSHOME 'Modules'; "+
  "Import-Module Microsoft.PowerShell.Utility,Microsoft.PowerShell.Security; Set-StrictMode -Version Latest; $tk=$null; $er=$null; "+
  "$defs=[System.Management.Automation.Language.Parser]::ParseFile($env:TITAN_MANIF_FIXTURE,[ref]$tk,[ref]$er); "+
  "if ($er.Count) { throw ($er -join ' ') }; foreach ($d in $defs.EndBlock.Statements) { "+
  "if ($d -isnot [System.Management.Automation.Language.FunctionDefinitionAst]) { throw 'Fixture no declarativo' }; "+
  ". ([scriptblock]::Create($d.Extent.Text)) }; "+body;
 const r=cp.spawnSync(shell,['-NoProfile','-NonInteractive','-Command',cmd],{
  env:{...process.env,TITAN_MANIF_FIXTURE:manifiesto,TITAN_ZIP_FIXTURE:carpeta,TITAN_CREADOR_FIXTURE:creador},
  encoding:'utf8',timeout:30000
 });
 a.ifError(r.error);a.equal(r.status,0,r.stderr+' '+r.stdout);
}

test('manifiesto: acepta fixture original, rechaza archivo alterado, ausente, extra, duplicado o escape',windows,t=>{
 fixture(t,String.raw`
  $r=$env:TITAN_ZIP_FIXTURE
  function Debe-Fallar([scriptblock]$Prueba) {
   $fallo=$false; try { & $Prueba } catch { $fallo=$true }; if (-not $fallo) { throw 'Fixture no rechazado' }
  }
  [void][IO.Directory]::CreateDirectory((Join-Path $r 'titan'))
  $archivo=Join-Path $r 'titan\Demo.bin'
  [IO.File]::WriteAllText($archivo,'de prueba')
  Nuevo-ManifiestoTitan -Raiz $r
  Verificar-ManifiestoTitan -Raiz $r
  [IO.File]::WriteAllText($archivo,'xx prueba')
  Debe-Fallar { Verificar-ManifiestoTitan -Raiz $r }
  Remove-Item -LiteralPath $archivo
  Debe-Fallar { Verificar-ManifiestoTitan -Raiz $r }
  [IO.File]::WriteAllText($archivo,'de prueba')
  $extra=Join-Path $r '.token'
  [IO.File]::WriteAllText($extra,'simulado')
  Debe-Fallar { Verificar-ManifiestoTitan -Raiz $r }
  Remove-Item -LiteralPath $extra
  $m=Join-Path $r 'Manifiesto.json'
  $texto=Get-Content -LiteralPath $m -Raw
  $d=$texto | ConvertFrom-Json
  $a=$d.archivos[0]
  $dup=[pscustomobject]@{ruta='TITAN/demo.BIN';tamano=$a.tamano;sha256=$a.sha256}
  $d.archivos=@($a,$dup)
  $d | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $m -Encoding UTF8
  Debe-Fallar { Verificar-ManifiestoTitan -Raiz $r }
  $d.archivos=@($a);$a.ruta='../Demo.bin'
  $d | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $m -Encoding UTF8
  Debe-Fallar { Verificar-ManifiestoTitan -Raiz $r }
 `);
});

test('creación: rechaza el repositorio y las carpetas sincronizadas y comprueba ACL sin ejecutar el script completo',windows,t=>{
 fixture(t,String.raw`
  $tok=$null; $err=$null
  $ast=[System.Management.Automation.Language.Parser]::ParseFile($env:TITAN_CREADOR_FIXTURE,[ref]$tok,[ref]$err)
  if ($err.Count) { throw ($err -join ' ') }
  foreach ($n in $ast.EndBlock.Statements) {
   if ($n -is [System.Management.Automation.Language.FunctionDefinitionAst]) { . ([scriptblock]::Create($n.Extent.Text)) }
  }
  $r=$env:TITAN_ZIP_FIXTURE
  $repo=Join-Path $r 'repo'; $nube=Join-Path $r 'nube'; $dest=Join-Path $r 'privado'
  [void][IO.Directory]::CreateDirectory($repo); [void][IO.Directory]::CreateDirectory($nube)
  foreach ($ruta in $repo,$nube,(Join-Path $repo 'inexistente')) {
   $fallo=$false
   try { Confirmar-DestinoTitan $ruta $repo $r @($nube) } catch { $fallo=$true }
   if (-not $fallo) { throw 'Destino no rechazado' }
  }
  $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
  Nueva-CarpetaPrivadaTitan $dest $sid
  Confirmar-ACLPrivadaTitan $dest $sid
  if (-not (Contiene-DatosPrivadosTitan 'TRACE/ensayo.trc') -or (Contiene-DatosPrivadosTitan 'ECU/MOCK.PRG')) {
   throw 'Clasificación de fixture incorrecta'
  }
 `);
});
