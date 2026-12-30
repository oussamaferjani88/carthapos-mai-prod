; CarthaPos Custom NSIS Installer Script
; This script ensures the data folder is created at installation time
; and sets proper permissions for non-admin users to read/write

!include LogicLib.nsh

; ---------------------------------------------------------------------------
; One till per shop
; ---------------------------------------------------------------------------
; The same installer is given to every client as "carthapos-<business>.exe" (backend
; routes/pos.js). It reads the business name back from its own file name and uses it for
; everything that must not be shared by two shops on one PC: the folder, the shortcuts, the
; line in Windows' list of programs, the registry keys and the folder of the licence
; (data\.profil, read by config/tillProfile.cjs). A build made for one client has its name
; compiled in and uses that.
; The uninstaller finds the name in resources\boutique.txt.
Var shopName

!define /ifndef CARTHA_ROOT HKLM
!define CARTHA_SHOPS "Software\CarthaPOS\Caisses"
!define CARTHA_UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall"
; The keys of a till installed before each shop had its own.
!define FORMER_KEY "Software\${APP_GUID}"
!define FORMER_UNINSTALL_KEY "${CARTHA_UNINSTALL}\${UNINSTALL_APP_KEY}"

; Read by electron-builder's own scripts, which come after this file.
!define INSTALL_REGISTRY_KEY "${CARTHA_SHOPS}\$shopName"
!define UNINSTALL_REGISTRY_KEY "${CARTHA_UNINSTALL}\CarthaPOS - $shopName"
!undef APP_FILENAME
!define APP_FILENAME "$shopName"
!undef SHORTCUT_NAME
!define SHORTCUT_NAME "$shopName"
!undef UNINSTALL_DISPLAY_NAME
!define UNINSTALL_DISPLAY_NAME "$shopName (CarthaPOS)"

; Closes the till installed in `folder`, once the person agrees. The path goes through the
; environment: a name with an apostrophe would break the PowerShell command.
!macro closeTillIn folder
  System::Call 'kernel32::SetEnvironmentVariable(t "CARTHA_TILL", t "${folder}\")'
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -C "if (@(Get-CimInstance Win32_Process | ? { $$_.Path -and $$_.Path.StartsWith($$env:CARTHA_TILL, 'CurrentCultureIgnoreCase') }).Count -gt 0) { exit 0 } else { exit 1 }"`
  Pop $R6
  ${If} $R6 == 0
    ${IfNot} ${Cmd} `MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "La caisse installée dans ${folder} est ouverte.$\r$\n$\r$\nCliquez sur OK pour la fermer et continuer." /SD IDOK IDOK`
      Abort "Installation annulée : la caisse est ouverte."
    ${EndIf}
    nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -C "$$p = { Get-CimInstance Win32_Process | ? { $$_.Path -and $$_.Path.StartsWith($$env:CARTHA_TILL, 'CurrentCultureIgnoreCase') } }; & $$p | % { (Get-Process -Id $$_.ProcessId).CloseMainWindow() }; Start-Sleep 3; & $$p | % { Stop-Process -Force -Id $$_.ProcessId }; Start-Sleep 1"`
    Pop $R6
  ${EndIf}
!macroend

!macro customCheckAppRunning
  !insertmacro closeTillIn "$INSTDIR"
!macroend

!ifdef BUILD_UNINSTALLER
  ; electron-builder's version takes the folder from the registry, under a name we only know
  ; from the folder: ours keeps the folder the uninstaller is in. It refuses any folder that
  ; is not a till's.
  !ifdef INSTALL_MODE_PER_ALL_USERS_REQUIRED
    !undef INSTALL_MODE_PER_ALL_USERS_REQUIRED
  !endif
  !macro setInstallModePerAllUsers
    StrCpy $installMode all
    SetShellVarContext all
    ${IfNot} ${UAC_IsAdmin}
      ; Started again as administrator from the folder itself, so that it keeps that folder.
      ExecShell "runas" "$INSTDIR\${UNINSTALL_FILENAME}"
      Quit
    ${EndIf}
    ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      MessageBox MB_OK|MB_ICONSTOP "La caisse n'est pas dans ce dossier :$\r$\n$INSTDIR" /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
    StrCpy $shopName "${PRODUCT_FILENAME}"
    ClearErrors
    FileOpen $R0 "$INSTDIR\resources\boutique.txt" r
    ${IfNot} ${Errors}
      FileReadUTF16LE $R0 $R1
      FileClose $R0
      ${If} $R1 != ""
        StrCpy $shopName $R1
      ${EndIf}
    ${EndIf}
  !macroend
!else
  ; The shop's name, before anything asks for the folder.
  !macro preInit
    StrCpy $shopName "${PRODUCT_FILENAME}"
    StrCpy $R1 $EXEFILE 10
    StrCpy $R2 $EXEFILE 16
    ${If} $shopName == "CarthaPOS"
    ${AndIf} $R1 == "carthapos-"
    ${AndIf} $R2 != "CarthaPOS-Setup-"
      StrCpy $R0 $EXEFILE -4
      StrCpy $R0 $R0 "" 10
      ; A second download is "carthapos-Shop (1).exe".
      StrCpy $R1 $R0 1 -1
      ${If} $R1 == ")"
        StrCpy $R2 -2
        ${Do}
          StrCpy $R1 $R0 1 $R2
          ${If} $R1 == "("
            ${If} $R2 < -2
              StrCpy $R0 $R0 $R2
            ${EndIf}
            ${Break}
          ${EndIf}
          ${If} $R1 S< "0"
          ${OrIf} $R1 S> "9"
            ${Break}
          ${EndIf}
          IntOp $R2 $R2 - 1
        ${Loop}
      ${EndIf}
      ${Do}
        StrCpy $R1 $R0 1 -1
        ${If} $R1 != " "
        ${AndIf} $R1 != "."
          ${Break}
        ${EndIf}
        StrCpy $R0 $R0 -1
      ${Loop}
      ${If} $R0 != ""
        StrCpy $shopName $R0
      ${EndIf}
    ${EndIf}
  !macroend

  Var keptData
  Var otherFolder        ; the till this one takes the place of, "" when none
  Var otherKey
  Var otherUninstallKey
  Var otherProfile

  ; Another till is on this PC under another name: the same shop with a new name (or
  ; installed before the folder had its name), or another shop? Only the owner knows. "Non"
  ; leaves it untouched and installs this one beside it.
  !macro askAboutTill name key uninstallKey profile
    ${If} $otherFolder == ""
      ReadRegStr $R9 ${CARTHA_ROOT} "${key}" InstallLocation
      ${If} $R9 != ""
      ${AndIf} ${FileExists} "$R9\*.*"
        ClearErrors
        ${GetParameters} $R6
        ${GetOptions} $R6 "/remplace" $R7
        ${IfNot} ${Errors}
        ${OrIf} ${Cmd} `MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Une caisse est déjà installée sur ce PC : « ${name} »$\r$\n($R9)$\r$\n$\r$\nEst-ce le même commerce que « $shopName » ?$\r$\n$\r$\nOui : elle est remplacée, ses ventes, produits et réglages sont gardés.$\r$\nNon : les deux caisses restent sur ce PC, chacune avec ses données." /SD IDNO IDYES`
          StrCpy $otherFolder $R9
          StrCpy $otherKey "${key}"
          StrCpy $otherUninstallKey "${uninstallKey}"
          StrCpy $otherProfile "${profile}"
        ${EndIf}
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customInit
    StrCpy $otherFolder ""
    ReadRegStr $R9 ${CARTHA_ROOT} "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R9 == ""
    ${AndIfNot} ${FileExists} "$INSTDIR\data\*.db"
      !insertmacro askAboutTill "${PRODUCT_NAME}" "${FORMER_KEY}" "${FORMER_UNINSTALL_KEY}" "CarthaPOS"
      StrCpy $R5 0
      ${Do}
        EnumRegKey $R4 ${CARTHA_ROOT} "${CARTHA_SHOPS}" $R5
        ${If} $R4 == ""
          ${Break}
        ${EndIf}
        !insertmacro askAboutTill "$R4" "${CARTHA_SHOPS}\$R4" "${CARTHA_UNINSTALL}\CarthaPOS - $R4" "CarthaPOS - $R4"
        IntOp $R5 $R5 + 1
      ${Loop}
    ${EndIf}
  !macroend
!endif

; ---------------------------------------------------------------------------
; The shop's data
; ---------------------------------------------------------------------------
; The shop's data lives in $INSTDIR\data. electron-builder's uninstaller deletes the whole
; $INSTDIR, and installing an update runs the uninstaller of the version already there: the
; three pieces below keep the data through both.
;   1. before anything else, the installer moves the data next to the folder (an older
;      version's uninstaller, which would delete it, finds nothing);
;   2. once the new files are in place it moves it back;
;   3. the uninstaller removes the program and leaves the data.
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
    Section "-keepShopData"
      StrCpy $keptData ""
      !insertmacro closeTillIn "$INSTDIR"
      !insertmacro keepDataOf "$INSTDIR"
      ${If} $otherFolder != ""
      ${AndIf} $keptData != ""
      ${AndIf} $otherFolder != $INSTDIR
        ; The chosen folder already has a shop's data: the two are never mixed.
        MessageBox MB_OK|MB_ICONINFORMATION "Le dossier choisi contient déjà les données d'une caisse : elles sont gardées. L'autre caisse reste où elle est, avec les siennes." /SD IDOK
        StrCpy $otherFolder ""
      ${EndIf}
      ${If} $otherFolder != ""
        ; Its data comes here, then its own uninstaller takes the program off.
        ${If} $otherFolder != $INSTDIR
          !insertmacro closeTillIn "$otherFolder"
          !insertmacro keepDataOf "$otherFolder"
        ${EndIf}
        ReadRegStr $R9 ${CARTHA_ROOT} "$otherUninstallKey" UninstallString
        ${If} $R9 != ""
          Push $R9
          Call GetInQuotes
          Pop $R9
          InitPluginsDir
          CopyFiles /SILENT "$R9" "$PLUGINSDIR\autre-caisse.exe"
          ExecWait '"$PLUGINSDIR\autre-caisse.exe" /S /KEEP_APP_DATA /allusers --updated _?=$otherFolder' $R8
          DetailPrint "Ancienne caisse retirée ($R8) : $otherFolder"
        ${EndIf}
        DeleteRegKey ${CARTHA_ROOT} "$otherUninstallKey"
        DeleteRegKey ${CARTHA_ROOT} "$otherKey"
        ClearErrors
      ${Else}
        ReadRegStr $R9 ${CARTHA_ROOT} "${INSTALL_REGISTRY_KEY}" InstallLocation
        ${If} $R9 != ""
        ${AndIf} $R9 != $INSTDIR
          ; This shop's till, in another folder until now. Its data follows, unless the chosen
          ; folder has its own: then it stays next to the old folder, out of the old
          ; uninstaller's way.
          StrCpy $R8 $keptData
          !insertmacro closeTillIn "$R9"
          !insertmacro keepDataOf "$R9"
          ${If} $R8 != ""
            StrCpy $keptData $R8
          ${EndIf}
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

  ; What this till is called (for its uninstaller), and the folder of its licence (for the
  ; till). An existing .profil came with the data and stays: the licence is there.
  FileOpen $R0 "$INSTDIR\resources\boutique.txt" w
  FileWriteUTF16LE /BOM $R0 "$shopName"
  FileClose $R0
  CreateDirectory "$INSTDIR\data"
  ${IfNot} ${FileExists} "$INSTDIR\data\.profil"
    ${If} $otherFolder != ""
      StrCpy $R1 $otherProfile
    ${ElseIf} $shopName == "CarthaPOS"
      StrCpy $R1 "CarthaPOS"
    ${Else}
      StrCpy $R1 "CarthaPOS - $shopName"
    ${EndIf}
    FileOpen $R0 "$INSTDIR\data\.profil" w
    FileWriteUTF16LE /BOM $R0 "$R1"
    FileClose $R0
  ${EndIf}
  ClearErrors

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
