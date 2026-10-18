; Fotos en vivo — instalador para Windows (Inno Setup 6)
; No se compila a mano: lo arma uploader/instalador/armar.ps1, que primero prepara build\app
; (Node portable + programa + dependencias) y después llama a ISCC con /DVersion=...

#ifndef Version
  #define Version "1.0.0"
#endif

[Setup]
AppId={{6B3E0C55-7F0B-4D3A-9B1F-FE5A1D0C2E71}
AppName=Fotos en vivo
AppVersion={#Version}
AppPublisher=Fotos en vivo
DefaultDirName={localappdata}\Programs\FotosEnVivo
DefaultGroupName=Fotos en vivo
DisableProgramGroupPage=yes
DisableDirPage=yes
; Se instala para el usuario: no pide permisos de administrador
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=build
OutputBaseFilename=FotosEnVivo-Setup
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Fotos en vivo
SetupIconFile=fotosenvivo.ico
UninstallDisplayIcon={app}\fotosenvivo.ico

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Files]
Source: "build\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "fotosenvivo.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autodesktop}\Fotos en vivo"; Filename: "{app}\node.exe"; Parameters: """{app}\fotosenvivo.mjs"""; WorkingDir: "{app}"; IconFilename: "{app}\fotosenvivo.ico"
Name: "{group}\Fotos en vivo"; Filename: "{app}\node.exe"; Parameters: """{app}\fotosenvivo.mjs"""; WorkingDir: "{app}"; IconFilename: "{app}\fotosenvivo.ico"

[Run]
Filename: "{app}\node.exe"; Parameters: """{app}\fotosenvivo.mjs"""; WorkingDir: "{app}"; Description: "Abrir Fotos en vivo ahora"; Flags: postinstall nowait skipifsilent
