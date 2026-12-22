; CarthaPos Custom NSIS Installer Script
; This script ensures the data folder is created at installation time
; and sets proper permissions for non-admin users to read/write

; The shop's data lives in $INSTDIR\data. electron-builder's uninstaller deletes the whole
; $INSTDIR, and installing an update runs the uninstaller of the version already there: the
; three pieces below keep the data through both.
;   1. before anything else, the installer moves the data next to the folder (an older
;      version's uninstaller, which would delete it, finds nothing);
;   2. once the new files are in place it moves it back;
;   3. the uninstaller removes the program and leaves the data.
!include LogicLib.nsh

!macro keepDataOf folder
  ${If} ${FileExists} "${folder}\data\*.*"
    ${Do}
      ClearErrors
      Rename "${folder}\data" "${folder}-donnees"
      ${IfNot} ${Errors}
        StrCpy $keptData "${folder}-donnees"
        ${Break}
      ${EndIf}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "La caisse est encore ouverte, ou ses données sont utilisées par un autre programme.$\r$\n$\r$\nFermez la caisse puis cliquez sur Réessayer. Rien n'a été modifié." /SD IDCANCEL IDRETRY +2
      Abort "Installation annulée : les données de la caisse n'ont pas été modifiées."
    ${Loop}
  ${ElseIf} ${FileExists} "${folder}-donnees\*.*"
    ; An installation was interrupted after step 1.
    StrCpy $keptData "${folder}-donnees"
  ${EndIf}
!macroend

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    Var keptData

    Section "-keepShopData"
      StrCpy $keptData ""
      !insertmacro keepDataOf "$INSTDIR"
      ReadRegStr $R9 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $R9 == ""
        ReadRegStr $R9 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${EndIf}
      ${If} $R9 != ""
      ${AndIf} $R9 != $INSTDIR
        ; Installed elsewhere until now. Its data follows, unless the chosen folder has its
        ; own: then it stays next to the old folder, out of the old uninstaller's way.
        StrCpy $R8 $keptData
        !insertmacro keepDataOf "$R9"
        ${If} $R8 != ""
          StrCpy $keptData $R8
        ${EndIf}
      ${EndIf}
    SectionEnd
  !endif
!macroend

!macro customInstall
  ${If} $keptData != ""
    ClearErrors
    Rename "$keptData" "$INSTDIR\data"
    ${If} ${Errors}
      ; Another disk: copied, and the original is left where it is.
      ClearErrors
      CreateDirectory "$INSTDIR\data"
      CopyFiles /SILENT "$keptData\*.*" "$INSTDIR\data"
      ${If} ${Errors}
        MessageBox MB_OK|MB_ICONSTOP "Les données de la caisse n'ont pas pu être remises en place. Elles sont dans :$\r$\n$keptData" /SD IDOK
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ; Create the 'data' folder in the installation directory
  CreateDirectory "$INSTDIR\data"
  CreateDirectory "$INSTDIR\data\backups"
  CreateDirectory "$INSTDIR\data\logs"
  
  DetailPrint "✅ Creating application data folders..."
  DetailPrint "  📁 Data folder: $INSTDIR\data\"
  DetailPrint "  📁 Backups folder: $INSTDIR\data\backups\"
  DetailPrint "  📁 Logs folder: $INSTDIR\data\logs\"
  
  ; ⚠️ CRITICAL: Set folder permissions to make data folder writable by all users
  ; This allows non-admin users to create/modify database files
  ;
  ; nsExec::Exec properly pushes exit code to stack (unlike ExecWait).
  ; Uses $SYSDIR\icacls.exe to avoid 32-bit→64-bit Wow64 redirection issues.
  ; /grant:r replaces existing permissions, (OI)=files inherit, (CI)=folders inherit, F=Full Control.
  DetailPrint "🔐 Setting folder permissions for database access..."
  
  DetailPrint "  INSTDIR: $INSTDIR"
  DetailPrint "  SYSDIR: $SYSDIR"
  
  ; Try 1: BUILTIN\Users (exists on ALL Windows systems, all locales)
  ClearErrors
  nsExec::Exec '"$SYSDIR\icacls.exe" "$INSTDIR\data" /grant:r "BUILTIN\Users:(OI)(CI)F" /T'
  Pop $0
  DetailPrint "icacls Users exit code: $0"
  ${If} $0 == 0
    DetailPrint "✅ Granted BUILTIN\\Users full access"
    Goto done_permissions
  ${EndIf}
  
  ; Try 2: Everyone (if BUILTIN\Users fails)
  ClearErrors
  nsExec::Exec '"$SYSDIR\icacls.exe" "$INSTDIR\data" /grant:r "Everyone:(OI)(CI)F" /T'
  Pop $1
  DetailPrint "icacls Everyone exit code: $1"
  ${If} $1 == 0
    DetailPrint "✅ Granted Everyone full access"
    Goto done_permissions
  ${EndIf}
  
  ; Try 3: Fallback without /grant:r (adds instead of replaces)
  ClearErrors
  nsExec::Exec '"$SYSDIR\icacls.exe" "$INSTDIR\data" /grant "Users:(OI)(CI)F" /T'
  Pop $2
  DetailPrint "icacls Users (append) exit code: $2"
  ${If} $2 == 0
    DetailPrint "✅ Granted Users full access (appended)"
    Goto done_permissions
  ${EndIf}
  
  DetailPrint "⚠️  WARNING: All icacls attempts failed."
  DetailPrint "   The app will attempt to fix permissions via UAC prompt at first launch."
  
  done_permissions:
!macroend

; Everything but the data.
!macro customRemoveFiles
  SetOutPath $TEMP
  ${If} ${FileExists} "$INSTDIR\data\*.*"
    FindFirst $R7 $R8 "$INSTDIR\*.*"
    ${DoWhile} $R8 != ""
      ${If} $R8 != "."
      ${AndIf} $R8 != ".."
      ${AndIf} $R8 != "data"
        ${If} ${FileExists} "$INSTDIR\$R8\*.*"
          RMDir /r "$INSTDIR\$R8"
        ${Else}
          Delete "$INSTDIR\$R8"
        ${EndIf}
      ${EndIf}
      FindNext $R7 $R8
    ${Loop}
    FindClose $R7
    DetailPrint "Données de la caisse conservées : $INSTDIR\data"
  ${Else}
    RMDir /r "$INSTDIR"
  ${EndIf}
!macroend
