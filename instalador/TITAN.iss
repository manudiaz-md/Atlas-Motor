; Instalador de TITÁN para Windows 11 (Inno Setup 6). Se compila con instalador\compilar.ps1,
; que pasa estas definiciones. Toma los programas BMW de las carpetas instaladas en ESTE
; portátil: el resultado contiene software de BMW y nunca se sube a GitHub.
#ifndef Titan
  #error Compila con instalador\compilar.ps1
#endif
#ifndef Version
  #define Version "6.0"
#endif
#ifndef Datos
  #define Datos "0"
#endif
#ifndef ConControlador
  #define ConControlador "0"
#endif
#ifndef Repositorio
  #define Repositorio Titan
#endif

[Setup]
AppId={{5B1C1E3A-7A4F-4E36-9B0E-2D6C7A9F4E46}
AppName=TITÁN
AppVerName=TITÁN {#Version}
AppVersion={#Version}
AppPublisher=TITÁN · proyecto personal
VersionInfoVersion={#Version}.0.0
VersionInfoDescription=Instalador de TITÁN · Taller BMW E46
DefaultDirName=C:\TITAN
DisableDirPage=yes
DefaultGroupName=TITÁN
DisableProgramGroupPage=yes
OutputDir={#Salida}
OutputBaseFilename=Instalar TITAN {#Version}
SetupIconFile={#Titan}\lanzador\titan.ico
UninstallDisplayIcon={app}\TITAN.exe
UninstallDisplayName=TITÁN {#Version}
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
DiskSpanning=yes
DiskSliceSize=max
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
PrivilegesRequired=admin
ChangesEnvironment=yes
CloseApplications=yes
RestartApplications=no
ShowLanguageDialog=no

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Messages]
es.WelcomeLabel2=Este asistente instala TITÁN {#Version} y los programas BMW que usa por debajo: EDIABAS, INPA, NCS Expert con los datos del E46 y WinKFP. El controlador K+DCAN solo se instala si aparece como componente.%n%nNo necesita internet. Si alguno ya existe en este portátil, se guarda una copia en C:\TITAN respaldos antes de reemplazarlo.%n%nCierra INPA, NCS Expert, Tool32 y WinKFP antes de continuar.

[Types]
Name: "completa"; Description: "Instalación completa"
Name: "personalizada"; Description: "Elegir componentes"; Flags: iscustom

[Components]
Name: "titan"; Description: "TITÁN"; Types: completa personalizada; Flags: fixed
Name: "ediabas"; Description: "EDIABAS (con todos los SGBD)"; Types: completa
Name: "inpa"; Description: "INPA"; Types: completa
Name: "ncs"; Description: "NCS Expert y datos de codificación"; Types: completa
Name: "winkfp"; Description: "WinKFP"; Types: completa
#if ConControlador == "1"
Name: "ftdi"; Description: "Controlador del cable K+DCAN (FTDI)"; Types: completa
#endif
#if Datos == "1"
Name: "datos"; Description: "Capturas, copias de módulos y pruebas del otro portátil"; Types: completa
#endif

[Tasks]
Name: "escritorio"; Description: "Crear accesos directos en el escritorio"

[Dirs]
Name: "{app}"; Permissions: users-modify
Name: "{app}\capturas"; Permissions: users-modify; Flags: uninsneveruninstall
Name: "{app}\copias"; Permissions: users-modify; Flags: uninsneveruninstall
Name: "{app}\pruebas de banco"; Permissions: users-modify; Flags: uninsneveruninstall

[Files]
; TITÁN, sin repositorio ni datos de trabajo.
Source: "{#Titan}\*"; DestDir: "{app}"; Excludes: "\.git,\capturas,\copias,\pruebas de banco,\node_modules,__pycache__,registro-local.jsonl,registro-lanzador.txt,\TITAN.exe"; Flags: recursesubdirs createallsubdirs ignoreversion; Components: titan
Source: "{#Lanzador}"; DestDir: "{app}"; DestName: "TITAN.exe"; Flags: ignoreversion; Components: titan
; Programas BMW en sus rutas originales. No se quitan al desinstalar TITÁN.
Source: "C:\EDIABAS\*"; DestDir: "C:\EDIABAS"; Flags: recursesubdirs createallsubdirs ignoreversion uninsneveruninstall skipifsourcedoesntexist; Components: ediabas
Source: "C:\Windows\OBD.INI"; DestDir: "{win}"; Flags: ignoreversion uninsneveruninstall skipifsourcedoesntexist; Components: ediabas
Source: "C:\EC-APPS\INPA\*"; DestDir: "C:\EC-APPS\INPA"; Flags: recursesubdirs createallsubdirs ignoreversion uninsneveruninstall skipifsourcedoesntexist; Components: inpa
Source: "C:\NCSEXPER\*"; DestDir: "C:\NCSEXPER"; Flags: recursesubdirs createallsubdirs ignoreversion uninsneveruninstall skipifsourcedoesntexist; Components: ncs
Source: "C:\EC-APPS\NFS\*"; DestDir: "C:\EC-APPS\NFS"; Flags: recursesubdirs createallsubdirs ignoreversion uninsneveruninstall skipifsourcedoesntexist; Components: winkfp
#if ConControlador == "1"
Source: "{#Ftdi}\*"; DestDir: "{tmp}\ftdi"; Flags: recursesubdirs createallsubdirs deleteafterinstall skipifsourcedoesntexist; Components: ftdi
#endif
#if Datos == "1"
; Datos de trabajo: nunca sobrescriben los que ya haya ni se borran al desinstalar.
Source: "{#Repositorio}\capturas\*"; DestDir: "{app}\capturas"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall skipifsourcedoesntexist; Components: datos
Source: "{#Repositorio}\copias\*"; DestDir: "{app}\copias"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall skipifsourcedoesntexist; Components: datos
Source: "{#Repositorio}\pruebas de banco\*"; DestDir: "{app}\pruebas de banco"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall skipifsourcedoesntexist; Components: datos
Source: "{#Repositorio}\registro-local.jsonl"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall skipifsourcedoesntexist; Components: datos
#endif

[Registry]
Root: HKLM; Subkey: "SYSTEM\CurrentControlSet\Control\Session Manager\Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};C:\EDIABAS\BIN"; Check: FaltaEnPath('C:\EDIABAS\BIN'); Components: ediabas

[Icons]
Name: "{group}\TITÁN"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"
Name: "{group}\Comprobar instalación"; Filename: "{app}\instalador\Comprobar instalacion.cmd"; WorkingDir: "{app}\instalador"
Name: "{group}\Configurar cable K+DCAN"; Filename: "{app}\instalador\Configurar cable.cmd"; WorkingDir: "{app}\instalador"
Name: "{group}\INPA"; Filename: "C:\EC-APPS\INPA\BIN\INPALOAD.exe"; WorkingDir: "C:\EC-APPS\INPA\BIN"; Components: inpa
Name: "{group}\NCS Expert"; Filename: "C:\NCSEXPER\BIN\NCSEXPER.exe"; WorkingDir: "C:\NCSEXPER\BIN"; Components: ncs
Name: "{group}\Tool32"; Filename: "C:\EDIABAS\Bin\Tool32.exe"; WorkingDir: "C:\EDIABAS\Bin"; Components: ediabas
Name: "{group}\Desinstalar TITÁN"; Filename: "{uninstallexe}"
Name: "{commondesktop}\TITÁN"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"; Tasks: escritorio

[Run]
#if ConControlador == "1"
Filename: "{sys}\pnputil.exe"; Parameters: "/add-driver ""{tmp}\ftdi\*.inf"" /subdirs /install"; StatusMsg: "Instalando el controlador del cable K+DCAN..."; Flags: runhidden waituntilterminated; Components: ftdi; Check: HayControlador
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -File ""{app}\instalador\configurar-cable.ps1"""; StatusMsg: "Configurando el cable en COM1..."; Flags: runhidden waituntilterminated; Components: ftdi
#endif
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -File ""{app}\instalador\comprobar.ps1"""; Description: "Comprobar la instalación y abrir el informe"; Flags: postinstall waituntilterminated runasoriginaluser
Filename: "{app}\TITAN.exe"; Description: "Abrir TITÁN"; Flags: postinstall nowait skipifsilent unchecked runasoriginaluser

[UninstallRun]
; Cierra el lanzador y solo el Node de C:\TITAN, nunca otros procesos de Node del equipo.
Filename: "{sys}\taskkill.exe"; Parameters: "/IM TITAN.exe /F"; Flags: runhidden; RunOnceId: "CerrarLanzador"
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoProfile -Command ""Get-Process node -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like 'C:\TITAN\*' } | Stop-Process -Force"""; Flags: runhidden; RunOnceId: "CerrarServidor"

[Code]
var
  Respaldo: String;

function FaltaEnPath(Ruta: String): Boolean;
var
  Actual: String;
begin
  if not RegQueryStringValue(HKLM, 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment', 'Path', Actual) then
  begin
    Result := True;
    exit;
  end;
  Result := Pos(';' + Uppercase(Ruta) + ';', ';' + Uppercase(Actual) + ';') = 0;
end;

function HayControlador: Boolean;
var
  R: TFindRec;
begin
  Result := FindFirst(ExpandConstant('{tmp}\ftdi\*'), R);
  if Result then FindClose(R);
end;

function Reemplaza(Componente, Ruta: String): Boolean;
begin
  Result := WizardIsComponentSelected(Componente) and DirExists(Ruta);
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo, MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
var
  Lista: String;
begin
  Result := MemoTypeInfo + NewLine + NewLine + MemoComponentsInfo + NewLine + NewLine + MemoTasksInfo;
  Lista := '';
  if DirExists('C:\TITAN') then Lista := Lista + Space + 'C:\TITAN (tus capturas, copias y pruebas se conservan)' + NewLine;
  if Reemplaza('ediabas', 'C:\EDIABAS') then Lista := Lista + Space + 'C:\EDIABAS' + NewLine;
  if Reemplaza('inpa', 'C:\EC-APPS\INPA') then Lista := Lista + Space + 'C:\EC-APPS\INPA' + NewLine;
  if Reemplaza('ncs', 'C:\NCSEXPER') then Lista := Lista + Space + 'C:\NCSEXPER' + NewLine;
  if Reemplaza('winkfp', 'C:\EC-APPS\NFS') then Lista := Lista + Space + 'C:\EC-APPS\NFS' + NewLine;
  if Lista <> '' then
    Result := Result + NewLine + NewLine + 'Ya existen en este portátil. Antes de instalar se guardará una copia en C:\TITAN respaldos:' + NewLine + Lista;
end;

function Respaldar(Ruta: String): Boolean;
var
  Codigo: Integer;
  Destino: String;
begin
  Result := True;
  if not DirExists(Ruta) then exit;
  Destino := Respaldo + '\' + Copy(Ruta, 4, Length(Ruta));
  Log('Copia de seguridad de ' + Ruta + ' en ' + Destino);
  if not Exec(ExpandConstant('{sys}\robocopy.exe'), '"' + Ruta + '" "' + Destino + '" /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP',
    '', SW_HIDE, ewWaitUntilTerminated, Codigo) then
    Result := False
  else
    Result := Codigo < 8;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  Respaldo := 'C:\TITAN respaldos\' + GetDateTimeString('yyyy/mm/dd hhnn', '-', #0);
  if not Respaldar('C:\TITAN') then Result := 'C:\TITAN';
  if (Result = '') and WizardIsComponentSelected('ediabas') and not Respaldar('C:\EDIABAS') then Result := 'C:\EDIABAS';
  if (Result = '') and WizardIsComponentSelected('ediabas') and FileExists(ExpandConstant('{win}\OBD.INI')) then
  begin
    ForceDirectories(Respaldo + '\Windows');
    if not FileCopy(ExpandConstant('{win}\OBD.INI'), Respaldo + '\Windows\OBD.INI', False) then Result := 'C:\Windows\OBD.INI';
  end;
  if (Result = '') and WizardIsComponentSelected('inpa') and not Respaldar('C:\EC-APPS\INPA') then Result := 'C:\EC-APPS\INPA';
  if (Result = '') and WizardIsComponentSelected('ncs') and not Respaldar('C:\NCSEXPER') then Result := 'C:\NCSEXPER';
  if (Result = '') and WizardIsComponentSelected('winkfp') and not Respaldar('C:\EC-APPS\NFS') then Result := 'C:\EC-APPS\NFS';
  if Result <> '' then
    Result := 'No se pudo guardar la copia de seguridad de ' + Result + ' en ' + Respaldo + '. No se ha instalado nada.';
end;
