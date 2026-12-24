; Instalador integral local de TITAN. No incluye software, datos ni firmware de BMW.
; Se instala junto a la version anterior, sin desinstalarla ni tocar sus datos.
#ifndef Staging
 #error Define Staging.
#endif
#ifndef Output
 #error Define Output.
#endif

[Setup]
AppId={{7B0E6C1A-2D53-4E0B-9C55-8F1A3D9B4E21}
AppName=TITAN 8.1 Integral
AppVersion=8.1.0
AppPublisher=TITAN, proyecto personal
DefaultDirName={localappdata}\Programs\TITAN Integral
DefaultGroupName=TITAN Integral
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir={#Output}
OutputBaseFilename=TITAN 8.1 Integral MCP Setup
UninstallDisplayIcon={app}\TITAN.exe
CloseApplications=no
RestartApplications=no

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "escritorio"; Description: "Crear accesos directos en el escritorio"
Name: "ftdi"; Description: "Instalar el controlador FTDI K+DCAN (pide permiso de administrador)"; Check: FaltaFtdi

[Files]
Source: "{#Staging}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\TITAN"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"
Name: "{group}\Centro de control IA"; Filename: "{app}\runtime\node.exe"; Parameters: """{app}\ia\centro.cjs"""; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"; Flags: runminimized
Name: "{group}\Autodiagnostico"; Filename: "{cmd}"; Parameters: "/k """"{app}\runtime\node.exe"" ""{app}\ia\autodiagnostico.cjs"""""; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"
Name: "{group}\Asistente de herramientas BMW"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -NoExit -File ""{app}\asistente-bmw\asistente-bmw.ps1"""; WorkingDir: "{app}"
Name: "{group}\Documentacion"; Filename: "{app}\docs\integral"
Name: "{userdesktop}\TITAN Integral"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"; Tasks: escritorio
Name: "{userdesktop}\TITAN Centro de control IA"; Filename: "{app}\runtime\node.exe"; Parameters: """{app}\ia\centro.cjs"""; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"; Flags: runminimized; Tasks: escritorio

[Run]
Filename: "{sys}\pnputil.exe"; Parameters: "/add-driver ""{app}\controladores\FTDI\*.inf"" /subdirs /install"; Verb: runas; Flags: shellexec waituntilterminated; Tasks: ftdi; StatusMsg: "Instalando el controlador FTDI..."
Filename: "{app}\TITAN.exe"; Description: "Abrir TITAN"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent unchecked

[Code]
function FaltaFtdi: Boolean;
var
  R: TFindRec;
begin
  Result := not FindFirst(ExpandConstant('{sys}\DriverStore\FileRepository\ftdiport.inf_*'), R);
  if not Result then FindClose(R);
end;
