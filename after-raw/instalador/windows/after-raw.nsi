; Instalador de After RAW para Windows (se arma con makensis; ver construir-exe.sh)
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!define NOMBRE "After RAW"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define CLAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\AfterRAW"

Name "${NOMBRE}"
Caption "Instalar ${NOMBRE}"
OutFile "AfterRAW-Instalador.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\AfterRAW"
BrandingText "After RAW · Editor para Lightroom Classic"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=0 "ProductName" "${NOMBRE}"
VIAddVersionKey /LANG=0 "FileDescription" "Instalador de ${NOMBRE}"
VIAddVersionKey /LANG=0 "CompanyName" "After RAW"
VIAddVersionKey /LANG=0 "LegalCopyright" "After RAW"
VIAddVersionKey /LANG=0 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=0 "ProductVersion" "${VERSION}"

!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ICON "arte\after-raw.ico"
!define MUI_UNICON "arte\after-raw.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "arte\lateral.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "arte\lateral.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "arte\cabecera.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "arte\cabecera.bmp"
!define MUI_ABORTWARNING
!define MUI_ABORTWARNING_TEXT "¿Seguro que querés cancelar la instalación de After RAW?"

!define MUI_WELCOMEPAGE_TITLE "Bienvenido a After RAW"
!define MUI_WELCOMEPAGE_TEXT "After RAW edita tus sesiones completas en Lightroom Classic con un clic: corrige la temperatura, el tinte y la exposición de cada foto y aprende de tus propias ediciones.$\r$\n$\r$\nAntes de seguir, cerrá Lightroom.$\r$\n$\r$\nTocá Instalar para continuar."
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_HEADER_TEXT "Instalando After RAW"
!define MUI_PAGE_HEADER_SUBTEXT "Esto tarda uno o dos minutos."
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Instalación terminada"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "After RAW quedó instalado."
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "¡Listo! After RAW está instalado"
!define MUI_FINISHPAGE_TEXT "Abrí Lightroom Classic y elegí tus fotos.$\r$\n$\r$\nDespués andá a:$\r$\nArchivo > Extras de plugin > Editar con After RAW$\r$\n$\r$\nLa primera vez te va a pedir que entres con el mail y la clave de tu cuenta de After RAW."
!define MUI_FINISHPAGE_LINK "Ver cómo se usa"
!define MUI_FINISHPAGE_LINK_LOCATION "https://afterraw.app"
!insertmacro MUI_PAGE_FINISH

!define MUI_WELCOMEPAGE_TITLE "Desinstalar After RAW"
!define MUI_WELCOMEPAGE_TEXT "Se va a quitar After RAW de Lightroom Classic.$\r$\n$\r$\nLo que aprendió de tus ediciones queda guardado, por si lo volvés a instalar.$\r$\n$\r$\nAntes de seguir, cerrá Lightroom."
!insertmacro MUI_UNPAGE_WELCOME
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "Spanish"

!define PLUGIN "$APPDATA\Adobe\Lightroom\Modules\AfterRAW.lrplugin"

; Lightroom abierto: se avisa hasta que lo cierren (tasklist corre oculto, sin ventana)
!macro EsperarLightroom
  StrCpy $4 0
  ${Do}
    nsExec::ExecToStack 'tasklist /FI "IMAGENAME eq Lightroom.exe" /NH'
    Pop $0
    Pop $1
    StrCpy $2 0
    ${Do}
      StrCpy $3 $1 13 $2
      ${If} $3 == ""
        ${ExitDo}
      ${EndIf}
      ${If} $3 == "Lightroom.exe"
        ${ExitDo}
      ${EndIf}
      IntOp $2 $2 + 1
    ${Loop}
    ${If} $3 != "Lightroom.exe"
      ${ExitDo}
    ${EndIf}
    ; ya se le pidio a Lightroom que cierre: se espera (guarda el catalogo y puede preguntar por el respaldo)
    ${If} $4 > 0
      IntOp $4 $4 - 1
      Sleep 2000
      ${Continue}
    ${EndIf}
    ; Pablo, 14/12: que el instalador ofrezca cerrar Lightroom en vez de solo pedirlo
    MessageBox MB_YESNOCANCEL|MB_ICONEXCLAMATION "Lightroom está abierto.$\r$\n$\r$\nSí: cerrar Lightroom y seguir (Lightroom guarda el catálogo al cerrarse).$\r$\nNo: lo cierro yo y reintento.$\r$\nCancelar: salir del instalador." IDYES cerrarLr IDNO reintentarLr
    Quit
    cerrarLr:
    nsExec::Exec 'taskkill /IM Lightroom.exe'
    Pop $0
    StrCpy $4 60
    reintentarLr:
  ${Loop}
!macroend

Function .onInit
  !insertmacro EsperarLightroom
FunctionEnd

Function un.onInit
  !insertmacro EsperarLightroom
FunctionEnd

Section "After RAW" SecPrincipal
  SectionIn RO
  SetDetailsPrint both
  DetailPrint "Quitando la versión anterior..."
  RMDir /r "$APPDATA\Adobe\Lightroom\Modules\EditarComoJanos.lrplugin"
  RMDir /r "${PLUGIN}"
  RMDir /r "$LOCALAPPDATA\AfterRAW\python"

  DetailPrint "Copiando After RAW a Lightroom (puede tardar un minuto)..."
  SetDetailsPrint listonly
  SetOutPath "${PLUGIN}"
  File /r "payload\AfterRAW.lrplugin\*.*"
  SetDetailsPrint both

  DetailPrint "Instalando los ajustes preestablecidos..."
  SetOutPath "$APPDATA\Adobe\CameraRaw\Settings"
  SetOverwrite off
  File "payload\presets\*.xmp"
  SetOverwrite on

  SetOutPath "$INSTDIR"
  File "arte\after-raw.ico"
  WriteUninstaller "$INSTDIR\Desinstalar After RAW.exe"
  WriteRegStr HKCU "${CLAVE}" "DisplayName" "${NOMBRE}"
  WriteRegStr HKCU "${CLAVE}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${CLAVE}" "Publisher" "After RAW"
  WriteRegStr HKCU "${CLAVE}" "DisplayIcon" "$INSTDIR\after-raw.ico"
  WriteRegStr HKCU "${CLAVE}" "URLInfoAbout" "https://afterraw.app"
  WriteRegStr HKCU "${CLAVE}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${CLAVE}" "UninstallString" '"$INSTDIR\Desinstalar After RAW.exe"'
  WriteRegStr HKCU "${CLAVE}" "QuietUninstallString" '"$INSTDIR\Desinstalar After RAW.exe" /S'
  WriteRegDWORD HKCU "${CLAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CLAVE}" "NoRepair" 1
  WriteRegDWORD HKCU "${CLAVE}" "EstimatedSize" ${TAMANO_KB}
  DetailPrint "Listo."
SectionEnd

Section "Uninstall"
  DetailPrint "Quitando After RAW de Lightroom..."
  RMDir /r "${PLUGIN}"
  RMDir /r "$INSTDIR\python"
  Delete "$INSTDIR\after-raw.ico"
  Delete "$INSTDIR\Desinstalar After RAW.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${CLAVE}"
SectionEnd
