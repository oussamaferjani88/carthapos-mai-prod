; electron-builder's `extractUsing7za` (app-builder-lib/templates/nsis/include/extractAppPackage.nsh),
; which tells the pictures how far it is. Included by customCheckAppRunning: after
; electron-builder's own, before it is used.
!macroundef extractUsing7za
!macro extractUsing7za FILE
  Push $OUTDIR
  CreateDirectory "$PLUGINSDIR\7z-out"
  ClearErrors
  SetOutPath "$PLUGINSDIR\7z-out"
  GetFunctionAddress $R9 artUnpacking
  Nsis7z::ExtractWithCallback "${FILE}" $R9
  Pop $R0
  SetOutPath $R0
  StrCpy $R1 0
  ${Do}
    IntOp $R1 $R1 + 1
    ClearErrors
    CopyFiles /SILENT "$PLUGINSDIR\7z-out\*" $OUTDIR
    ${IfNot} ${Errors}
      ${Break}
    ${EndIf}
    ${If} $R1 < 5
      Sleep 1000
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDRETRY IDRETRY +2
      Quit
      ; Last resort: over the files there, one by one.
      Nsis7z::Extract "${FILE}"
      ${Break}
    ${EndIf}
  ${Loop}
!macroend
