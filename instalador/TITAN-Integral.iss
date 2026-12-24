; Instalador integral local de TITAN. Con /DBmw=carpeta incluye la copia de programas BMW del propietario:
; ese paquete es solo para su equipo y no debe publicarse.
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
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4
ChangesEnvironment=yes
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
#ifdef Bmw
Name: "bmw"; Description: "Instalar EDIABAS, INPA, Tool32, NCS Expert, WinKFP y datos en C:\ (no sobrescribe lo que ya tengas)"
#endif

[Files]
Source: "{#Staging}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
#ifdef Bmw
; Nunca se sobrescriben ni se borran al desinstalar: pueden contener codificaciones y trabajos del propietario.
Source: "{#Bmw}\EDIABAS\*"; DestDir: "C:\EDIABAS"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall; Tasks: bmw
Source: "{#Bmw}\INPA\*"; DestDir: "C:\EC-APPS\INPA"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall; Tasks: bmw
Source: "{#Bmw}\NFS\*"; DestDir: "C:\EC-APPS\NFS"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall; Tasks: bmw
Source: "{#Bmw}\NCSEXPER\*"; DestDir: "C:\NCSEXPER"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall; Tasks: bmw

[Registry]
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};C:\EDIABAS\BIN"; Check: FaltaRutaEdiabas; Tasks: bmw
#endif

[Icons]
Name: "{group}\TITAN"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"
Name: "{group}\Centro de control IA"; Filename: "{app}\runtime\node.exe"; Parameters: """{app}\ia\centro.cjs"""; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"; Flags: runminimized
Name: "{group}\Autodiagnostico"; Filename: "{cmd}"; Parameters: "/k """"{app}\runtime\node.exe"" ""{app}\ia\autodiagnostico.cjs"""""; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"
Name: "{group}\Asistente de herramientas BMW"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -NoExit -File ""{app}\asistente-bmw\asistente-bmw.ps1"""; WorkingDir: "{app}"
Name: "{group}\Preparar el cable"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\escritorio\preparar-cable.ps1"" -Ventana"; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"
Name: "{group}\Novedades y mejoras"; Filename: "{app}\docs\integral\Novedades y mejoras.pdf"
Name: "{group}\Documentacion"; Filename: "{app}\docs\integral"
Name: "{userdesktop}\TITAN Integral"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"; Tasks: escritorio
Name: "{userdesktop}\TITAN Centro de control IA"; Filename: "{app}\runtime\node.exe"; Parameters: """{app}\ia\centro.cjs"""; WorkingDir: "{app}"; IconFilename: "{app}\TITAN.exe"; Flags: runminimized; Tasks: escritorio

#ifdef Bmw
Name: "{group}\INPA"; Filename: "C:\EC-APPS\INPA\BIN\INPALOAD.exe"; WorkingDir: "C:\EC-APPS\INPA\BIN"; Tasks: bmw
Name: "{group}\Tool32"; Filename: "C:\EDIABAS\Bin\Tool32.exe"; WorkingDir: "C:\EDIABAS\Bin"; Tasks: bmw
Name: "{group}\NCS Expert"; Filename: "C:\NCSEXPER\BIN\NCSEXPER.exe"; WorkingDir: "C:\NCSEXPER\BIN"; Tasks: bmw
Name: "{group}\WinKFP"; Filename: "C:\EC-APPS\NFS\BIN\winkfpt.exe"; WorkingDir: "C:\EC-APPS\NFS\BIN"; Tasks: bmw
#endif

[Run]
Filename: "{sys}\pnputil.exe"; Parameters: "/add-driver ""{app}\controladores\FTDI\*.inf"" /subdirs /install"; Verb: runas; Flags: shellexec waituntilterminated; Tasks: ftdi; StatusMsg: "Instalando el controlador FTDI..."
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""{app}\escritorio\preparar-cable.ps1"" -Ventana"; Description: "Preparar el cable K+DCAN (con el cable ya en el PC)"; Flags: postinstall waituntilterminated skipifsilent
Filename: "{app}\docs\integral\Novedades y mejoras.pdf"; Description: "Ver las novedades (PDF)"; Flags: postinstall shellexec nowait skipifsilent
Filename: "{app}\TITAN.exe"; Description: "Abrir TITAN"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent unchecked

[Code]
function FaltaRutaEdiabas: Boolean;
var
  P: String;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', P) then P := '';
  Result := Pos(';c:\ediabas\bin;', ';' + Lowercase(P) + ';') = 0;
end;

function FaltaFtdi: Boolean;
var
  R: TFindRec;
begin
  Result := not FindFirst(ExpandConstant('{sys}\DriverStore\FileRepository\ftdiport.inf_*'), R);
  if not Result then FindClose(R);
end;
