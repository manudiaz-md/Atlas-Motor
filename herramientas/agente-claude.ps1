[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)]
 [ValidateSet('Instalar','Desinstalar','AccesoInicio')][string]$Accion
)
$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$node=Join-Path $root 'runtime\node.exe'
$server=Join-Path $root 'agente\servidor-mcp.cjs'
$instalador=Join-Path $PSScriptRoot 'agente-claude-config.cjs'
if($Accion -eq 'AccesoInicio'){
 $programs=[Environment]::GetFolderPath('Programs')
 if([string]::IsNullOrWhiteSpace($programs) -or !(Test-Path -LiteralPath $programs -PathType Container)){throw 'No se encuentra el menu Inicio del usuario.'}
 $launcher=Join-Path $root 'Abrir TITAN.cmd'
 if(!(Test-Path -LiteralPath $launcher -PathType Leaf)){throw 'Falta Abrir TITAN.cmd.'}
 $dest=Join-Path $programs 'TITAN.lnk'
 if(Test-Path -LiteralPath $dest){throw 'Ya existe TITAN.lnk. No se sobrescribio.'}
 $shortcut=(New-Object -ComObject WScript.Shell).CreateShortcut($dest)
 $shortcut.TargetPath=$launcher
 $shortcut.WorkingDirectory=$root
 $shortcut.Description='Abrir TITAN local'
 $shortcut.Save()
 Write-Output 'Acceso TITAN creado en el menu Inicio del usuario. Claude no ha sido configurado.'
 return
}
if(Get-Process -Name 'Claude' -ErrorAction SilentlyContinue){throw 'Cierra Claude Desktop por completo antes de continuar.'}
if(!(Test-Path -LiteralPath $node -PathType Leaf) -or !(Test-Path -LiteralPath $instalador -PathType Leaf)){throw 'Paquete incompleto: faltan el runtime o el instalador.'}
$pinNode=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $root 'escritorio/config.json') | ConvertFrom-Json
if($pinNode.version -ne 1 -or $pinNode.node.sha256 -cnotmatch '\A[0-9A-F]{64}\z' -or
  (Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -cne $pinNode.node.sha256){
 throw 'Integridad incorrecta de Node o configuracion. No se modifico ninguna configuracion.'
}
if($Accion -eq 'Instalar'){
 if(!(Test-Path -LiteralPath $server -PathType Leaf)){throw 'Falta el servidor MCP de TITAN.'}
}
$candidates=@('AnthropicClaude\Claude.exe','Programs\Claude\Claude.exe','Claude\Claude.exe') | ForEach-Object {Join-Path $env:LOCALAPPDATA $_}
$installed=($candidates | Where-Object {Test-Path -LiteralPath $_ -PathType Leaf} | Select-Object -First 1)
if(!$installed -and (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue)){
 $installed=Get-AppxPackage -Name '*Claude*' -ErrorAction SilentlyContinue | Where-Object {$_.Publisher -match 'Anthropic'} | Select-Object -First 1
}
if(!$installed){throw 'No se detecto Claude Desktop. No se modifico su configuracion. TITAN puede abrirse localmente, o usa AccesoInicio.'}
$dir=Join-Path $env:APPDATA 'Claude'
if(!(Test-Path -LiteralPath $dir -PathType Container)){throw 'No existe la carpeta de Claude. Abre y cierra Claude Desktop una vez, y vuelve a intentar.'}
$config=Join-Path $dir 'claude_desktop_config.json'
if(Test-Path -LiteralPath $config -PathType Leaf){
 $acl=Get-Acl -LiteralPath $config
 if($acl.AreAccessRulesProtected -or @($acl.Access | Where-Object {!$_.IsInherited}).Count){throw 'La configuracion no tiene una ACL heredada normal. No se modifico.'}
}
$env:NODE_OPTIONS=''
$env:NODE_PATH=''
if($Accion -eq 'Instalar'){
 & $node --check $server
 if($LASTEXITCODE -ne 0){throw 'Servidor MCP no valido. No se modifico la configuracion.'}
}
& $node $instalador $Accion.ToLowerInvariant() $config $root
exit $LASTEXITCODE
