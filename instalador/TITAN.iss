; Instala solo TITAN local desde un staging privado y preparado explícitamente.
; El compilador no descarga ni copia nada del sistema.
#ifndef Staging
 #error Define Staging con una ruta absoluta a la copia preparada de TITAN.
#endif
#ifndef Launcher
 #error Define Launcher con la ruta absoluta al TITAN.exe compilado y verificado.
#endif
#ifndef Output
 #error Define Output con la ruta absoluta a una carpeta de salida separada.
#endif
#if !DirExists(Staging)
 #error El staging no existe.
#endif
#if !FileExists(Launcher)
 #error El ejecutable de lanzador no existe.
#endif

#ifndef VersionTITAN
 #define VersionTITAN "8.1.0"
#endif

[Setup]
AppId={{F1C58B3B-352B-4A49-9138-0A36A3561C90}
AppName=TITAN Rev 8 Pruebas
AppVersion={#VersionTITAN}
AppPublisher=TITAN, proyecto personal
DefaultDirName={localappdata}\Programs\TITAN Rev 8 Pruebas
DefaultGroupName=TITAN Rev 8 Pruebas
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
MinVersion=10.0.22000
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir={#Output}
OutputBaseFilename=Instalar TITAN local {#VersionTITAN}
UninstallDisplayIcon={app}\TITAN.exe
RestartApplications=no
CloseApplications=no

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "agente"; Description: "Añadir también un acceso a TITÁN Agente"; Flags: unchecked

[Files]
Source: "{#Staging}\app\actualizaciones-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\actualizador.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\actualizador-win.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\firma-actualizador.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\credencial-actualizador.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\actualizaciones-config.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\actualizador-copia.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\Primeros pasos.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Staging}\Primeros pasos.pdf"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Staging}\docs\primeros-pasos.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\escritorio\primeros-pasos.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\recoger-vehiculo.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\perfil-inmovilizador.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\condiciones-escritura.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\informes.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\estilo.css"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\fuentes\inter.woff2"; DestDir: "{app}\escritorio\fuentes"; Flags: ignoreversion
Source: "{#Staging}\escritorio\fuentes\inter-ofl.txt"; DestDir: "{app}\escritorio\fuentes"; Flags: ignoreversion
Source: "{#Staging}\escritorio\fuentes\space-grotesk.woff2"; DestDir: "{app}\escritorio\fuentes"; Flags: ignoreversion
Source: "{#Staging}\escritorio\fuentes\space-grotesk-ofl.txt"; DestDir: "{app}\escritorio\fuentes"; Flags: ignoreversion
; No se empaquetan datos de usuario ni herramientas de terceros instaladas.
Source: "{#Launcher}"; DestDir: "{app}"; DestName: "TITAN.exe"; Flags: ignoreversion
Source: "{#Staging}\Abrir TITAN Agente.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Staging}\Abrir TITAN.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Staging}\paginas\banco.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\virtual-dyno.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\proyecto-e46.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\proyecto-e46.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\proyecto-e46-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\virtual-dyno.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\transmision.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\transmision-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\virtual-dyno-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\registro-conduccion.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\registro-conduccion.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\registro-conduccion-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\dme.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\evaluacion.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\hardware.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\instalacion.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\performance.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\preparacion.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\titan.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\taller.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\agente\ui.js"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\paginas\banco-analisis.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\banco-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\buscar-checksum-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\buscar-checksum.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\checksums-ms43-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\checksums-ms43.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion-plan.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion-catalogo.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion-funciones.html"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion-funciones.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\codificacion-sesion.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\dme-oem.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\dme-vista.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\agente\contrato.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\expediente-ia.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\panel.html"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\pasarela.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\planes.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\servidor-mcp.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\tandas.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\token.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\agente\virtual.cjs"; DestDir: "{app}\agente"; Flags: ignoreversion
Source: "{#Staging}\escritorio\almacen-rev6.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\copias-ncs.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\bridge.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\app\browser.cjs"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\cables.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\sesion-completa.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\preparar-cable.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\preparar-cable.ps1"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\catalogo-e46.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\catalogo-rev6.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\config.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\config.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\codificacion-simulada.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\codificacion-coche.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\componentes-coche.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\codificacion-textos.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\daten-ncs.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\app\mapas-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\mapas-grafica.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\ms4x.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\mejoras-ms4x.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\mapas-dme.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\nube.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\sesiones-mapas.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\aprendizaje-mapas.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\analisis-tiradas.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\analisis-muestreo.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\siguiente-paso.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\registro-marcha.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\aprendizaje-servicio.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\app\aprendizaje-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\banco-virtual.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\banco-servicio.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\app\banco-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\mods-e46.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\mods-e46.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\app\mods-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\trabajos-prg.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\ediabas-rev6.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\ensayos-e46.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\grupos-simulados.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\fichas-pendientes-e46.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\glosario-de.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\inpa.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\limites-mapas.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\lsz-lectura.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\dme-motor.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\ms43.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\obd.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\app\panel.html"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\escritorio\policy.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\seguridad-e46.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\simulacion-rev6.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\taller-niveles.json"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\taller-rev6.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\taller-vista.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\utilidades.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\escritorio\voltaje.cjs"; DestDir: "{app}\escritorio"; Flags: ignoreversion
Source: "{#Staging}\paginas\firmware-ms43-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\firmware-ms43.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\app\iniciar.cjs"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\paginas\mapa-bin-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\mapa-bin.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\mapas-demo.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\mapas-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\mapas.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\panel-rev5.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\preparacion-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\preparacion.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\prevuelo.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\app\averias-taller.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\plan-reparacion.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\componentes-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\sesion-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\codificacion-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\rev6-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\banco-dme.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\app\copias-ui.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "{#Staging}\paginas\taller-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\taller.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\testo-demo.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\testo-ui.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\testo.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\paginas\trazas-ncs.js"; DestDir: "{app}\paginas"; Flags: ignoreversion
Source: "{#Staging}\runtime\node.exe"; DestDir: "{app}\runtime"; Flags: ignoreversion
Source: "{#Staging}\runtime\LICENSE"; DestDir: "{app}\runtime"; Flags: ignoreversion
Source: "{#Staging}\LEEME.md"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\agente A B C.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\agente instalacion.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\agente-tandas.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\agente seguridad.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\instalador-local.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\taller-rev6.md"; DestDir: "{app}\docs"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\imagenes\titan-demo-vanos.webp"; DestDir: "{app}\docs\imagenes"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#Staging}\docs\imagenes\titan-vanos-muestra.svg"; DestDir: "{app}\docs\imagenes"; Flags: ignoreversion skipifsourcedoesntexist

Source: "{#Staging}\docs\BUSCAR-CHECKSUM.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\CHECKSUMS-MS43.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\EMULACION.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\EVALUACION-MAPAS.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\IDENTIFICAR-MS43.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\IMPORTAR-TESTO.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\LECTURA-BIN.md"; DestDir: "{app}\docs"; Flags: ignoreversion
Source: "{#Staging}\docs\fichas\inventario-ampliado.json"; DestDir: "{app}\docs\fichas"; Flags: ignoreversion
Source: "{#Staging}\docs\fichas\codificacion-preferencias-e46.json"; DestDir: "{app}\docs\fichas"; Flags: ignoreversion
Source: "{#Staging}\docs\fichas\LSZ.json"; DestDir: "{app}\docs\fichas"; Flags: ignoreversion
Source: "{#Staging}\docs\fichas\LSZ_2.json"; DestDir: "{app}\docs\fichas"; Flags: ignoreversion
Source: "{#Staging}\docs\fichas\ZKE5.json"; DestDir: "{app}\docs\fichas"; Flags: ignoreversion
Source: "{#Staging}\docs\fichas\ZKE5_S12.json"; DestDir: "{app}\docs\fichas"; Flags: ignoreversion
Source: "{#Staging}\ejemplos\Mapas candidata ficticia.json"; DestDir: "{app}\ejemplos"; Flags: ignoreversion
Source: "{#Staging}\ejemplos\Mapas serie ficticia.json"; DestDir: "{app}\ejemplos"; Flags: ignoreversion
Source: "{#Staging}\ejemplos\TestO - Muestra simulada.csv"; DestDir: "{app}\ejemplos"; Flags: ignoreversion
Source: "{#Staging}\media\BMW en el garaje.jpg"; DestDir: "{app}\media"; Flags: ignoreversion
Source: "{#Staging}\media\BMW en el garaje.mp4"; DestDir: "{app}\media"; Flags: ignoreversion
Source: "{#Staging}\README.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\TITAN"; Filename: "{app}\TITAN.exe"; WorkingDir: "{app}"
Name: "{group}\TITAN Agente"; Filename: "{app}\TITAN.exe"; Parameters: "--agente"; WorkingDir: "{app}"; Tasks: agente

Name: "{group}\Primeros pasos"; Filename: "{app}\Primeros pasos.html"; WorkingDir: "{app}"
Name: "{group}\Primeros pasos (PDF)"; Filename: "{app}\Primeros pasos.pdf"; WorkingDir: "{app}"

[Run]
Filename: "{app}\TITAN.exe"; Parameters: "--agente"; WorkingDir: "{app}"; Description: "Configurar con ayuda de la IA"; Flags: postinstall skipifsilent nowait; Check: ClaudeDetectado
Filename: "{app}\TITAN.exe"; Parameters: "--agente"; WorkingDir: "{app}"; Description: "Configurar con ayuda de la IA"; Flags: postinstall unchecked skipifsilent nowait; Check: ClaudeNoDetectado
Filename: "{app}\Primeros pasos.html"; WorkingDir: "{app}"; Description: "Ver primeros pasos"; Flags: postinstall unchecked skipifsilent shellexec nowait; Check: ClaudeDetectado
Filename: "{app}\Primeros pasos.html"; WorkingDir: "{app}"; Description: "Ver primeros pasos"; Flags: postinstall skipifsilent shellexec nowait; Check: ClaudeNoDetectado

[Code]
var
  ClaudeDesktopPresente: Boolean;

procedure InitializeWizard;
var
  Local: String;
begin
  { No ejecuta Claude ni lee su configuración. Solo reconoce las rutas locales conocidas. }
  Local := ExpandConstant('{localappdata}');
  ClaudeDesktopPresente :=
    FileExists(AddBackslash(Local) + 'AnthropicClaude\Claude.exe') or
    FileExists(AddBackslash(Local) + 'Programs\Claude\Claude.exe') or
    FileExists(AddBackslash(Local) + 'Claude\Claude.exe');
end;

function ClaudeDetectado: Boolean;
begin
  Result := ClaudeDesktopPresente;
end;

function ClaudeNoDetectado: Boolean;
begin
  Result := not ClaudeDesktopPresente;
end;
