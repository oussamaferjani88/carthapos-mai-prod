; The look of the installer: the pictures drawn by frontend/scripts/installer/art.mjs.
; The installer is sharp on every screen (DPI aware); its pictures are twice their size and
; GDI+ scales them. Where GDI+ fails a page simply has no picture.

!include WinMessages.nsh
ManifestDPIAware true

!define ART "${PROJECT_DIR}\installer"

!ifndef BUILD_UNINSTALLER
Var artLang
Var artSlide      ; the picture under the progress bar (0: none)
Var artStep
Var artBitmap
Var artDone
Var artTotal

; $0 = file, $1 $2 = size in pixels; gives a bitmap in $0 (0: failed).
Function artLoad
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  StrCpy $7 0
  System::Call '*(i 1, p 0, i 0, i 0) p .r3'
  System::Call 'gdiplus::GdiplusStartup(*p .r4, p r3, p 0) i .r5'
  System::Free $3
  ${If} $5 == 0
    System::Call 'gdiplus::GdipCreateBitmapFromFile(w r0, *p .r3) i .r5'
    ${If} $5 == 0
      ; 0x21808: 24 bits, without transparency. 7: the best scaling.
      System::Call 'gdiplus::GdipCreateBitmapFromScan0(i r1, i r2, i 0, i 0x21808, p 0, *p .r5)'
      System::Call 'gdiplus::GdipGetImageGraphicsContext(p r5, *p .r6)'
      System::Call 'gdiplus::GdipSetInterpolationMode(p r6, i 7)'
      System::Call 'gdiplus::GdipSetPixelOffsetMode(p r6, i 2)'
      ; One pixel larger all around: its edges would be half see-through.
      IntOp $1 $1 + 2
      IntOp $2 $2 + 2
      System::Call 'gdiplus::GdipDrawImageRectI(p r6, p r3, i -1, i -1, i r1, i r2)'
      IntOp $1 $1 - 2
      IntOp $2 $2 - 2
      System::Call 'gdiplus::GdipDeleteGraphics(p r6)'
      System::Call 'gdiplus::GdipCreateHBITMAPFromBitmap(p r5, *p .r7, i 0xFFFFFFFF)'
      System::Call 'gdiplus::GdipDisposeImage(p r5)'
      System::Call 'gdiplus::GdipDisposeImage(p r3)'
    ${EndIf}
    System::Call 'gdiplus::GdiplusShutdown(p r4)'
  ${EndIf}
  StrCpy $0 $7
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
FunctionEnd

; The size of window $0, in $1 and $2.
!macro artSizeOf
  System::Call '*(i, i, i, i) p .r3'
  System::Call 'user32::GetClientRect(p r0, p r3)'
  System::Call '*$3(i, i, i .r1, i .r2)'
  System::Free $3
!macroend

; The logo in the header of the pages, instead of the plain bitmap.
!define MUI_CUSTOMFUNCTION_GUIINIT artStart
Function artStart
  StrCpy $artLang "en"
  ${If} $LANGUAGE == 1036
    StrCpy $artLang "fr"
  ${EndIf}
  StrCpy $artSlide 0
  InitPluginsDir
  SetOutPath $PLUGINSDIR
  File "${ART}\*.jpg"
  File "${ART}\header.png"
  GetDlgItem $4 $HWNDPARENT 1046
  ${If} $4 <> 0
    StrCpy $0 $4
    !insertmacro artSizeOf
    StrCpy $0 "$PLUGINSDIR\header.png"
    Call artLoad
    ${If} $0 <> 0
      SendMessage $4 ${STM_SETIMAGE} 0 $0
    ${EndIf}
  ${EndIf}
FunctionEnd

; A picture over a whole welcome or finish page, except its last `strip` pixels (at 96 dpi).
!macro artPage page name strip
  ShowWindow $mui.${page}Page.Image 0
  ShowWindow $mui.${page}Page.Title 0
  ShowWindow $mui.${page}Page.Text 0
  ; The page itself has no size before it is shown: its place in the window has.
  GetDlgItem $0 $HWNDPARENT 1044
  !insertmacro artSizeOf
  System::Call 'user32::GetDC(p 0) p .r3'
  System::Call 'gdi32::GetDeviceCaps(p r3, i 88) i .r4'
  System::Call 'user32::ReleaseDC(p 0, p r3)'
  IntOp $4 $4 * ${strip}
  IntOp $4 $4 / 96
  IntOp $2 $2 - $4
  StrCpy $0 "$PLUGINSDIR\${name}-$artLang.jpg"
  Call artLoad
  ${If} $0 == 0
    ShowWindow $mui.${page}Page.Image 5
    ShowWindow $mui.${page}Page.Title 5
    ShowWindow $mui.${page}Page.Text 5
  ${Else}
    System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5000000E, i 0, i 0, i r1, i r2, p $mui.${page}Page, p 0, p 0, p 0) p .r5'
    SendMessage $5 ${STM_SETIMAGE} 0 $0
  ${EndIf}
!macroend

; Under the progress bar: the pictures, one after the other while the files are unpacked.
Function artInstall
  FindWindow $6 "#32770" "" $HWNDPARENT
  GetDlgItem $0 $6 1016
  ShowWindow $0 0
  GetDlgItem $0 $6 1006
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$(artInstalling)"
  ; A black bar: Windows' own style only knows green.
  GetDlgItem $0 $6 1004
  System::Call 'uxtheme::SetWindowTheme(p r0, w " ", w " ")'
  SendMessage $0 ${PBM_SETBARCOLOR} 0 0x0E0C0B
  SendMessage $0 ${PBM_SETBKCOLOR} 0 0xE3E0DD
  StrCpy $0 $6
  !insertmacro artSizeOf
  StrCpy $7 $2
  ; The list of details is where the pictures go.
  GetDlgItem $0 $6 1016
  System::Call '*(i, i, i, i) p .r3'
  System::Call 'user32::GetWindowRect(p r0, p r3)'
  System::Call 'user32::MapWindowPoints(p 0, p r6, p r3, i 2)'
  System::Call '*$3(i, i .r4, i, i)'
  System::Free $3
  IntOp $2 $7 - $4
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5000000E, i 0, i r4, i r1, i r2, p r6, p 0, p 0, p 0) p .s'
  Pop $artSlide
  StrCpy $artStep 0
  StrCpy $artBitmap 0
  Push 1
  Call artShow
FunctionEnd

; Shows picture number (top of the stack), once.
Function artShow
  Exch $R0
  ${If} $artSlide <> 0
  ${AndIf} $R0 > $artStep
  ${AndIf} $R0 <= 4
    StrCpy $artStep $R0
    Push $0
    Push $1
    Push $2
    Push $3
    StrCpy $0 $artSlide
    !insertmacro artSizeOf
    StrCpy $0 "$PLUGINSDIR\slide$R0-$artLang.jpg"
    Call artLoad
    ${If} $0 <> 0
      SendMessage $artSlide ${STM_SETIMAGE} 0 $0
      ${If} $artBitmap <> 0
        System::Call 'gdi32::DeleteObject(p $artBitmap)'
      ${EndIf}
      StrCpy $artBitmap $0
    ${EndIf}
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  ${EndIf}
  Pop $R0
FunctionEnd

; Called by the unpacker with what is done and the whole.
Function artUnpacking
  Pop $artDone
  Pop $artTotal
  Push $R0
  System::Int64Op $artDone * 4
  Pop $R0
  System::Int64Op $R0 / $artTotal
  Pop $R0
  IntOp $R0 $R0 + 1
  Push $R0
  Call artShow
  Pop $R0
FunctionEnd

!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW artWelcome
  !insertmacro MUI_PAGE_WELCOME
  ; After the page, which declares the variables it reads.
  Function artWelcome
    !insertmacro artPage Welcome welcome 0
  FunctionEnd
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW artInstall
!macroend

!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      ${If} ${isUpdated}
        StrCpy $1 "--updated"
      ${Else}
        StrCpy $1 ""
      ${EndIf}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd
    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_TEXT "$(artOpen)"
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW artFinish
  !insertmacro MUI_PAGE_FINISH
  Function artFinish
    !insertmacro artPage Finish finish 40
    ; The « open » box, in the white strip under the picture.
    !ifndef HIDE_RUN_AFTER_FINISH
      ${If} $0 <> 0
        IntOp $2 $2 + 10
        System::Call 'user32::SetWindowPos(p $mui.FinishPage.Run, p 0, i 24, i r2, i 0, i 0, i 0x0015)'
      ${EndIf}
    !endif
  FunctionEnd
!macroend

!macro artTexts
  LangString artOpen 1033 "Open my POS now"
  LangString artOpen 1036 "Ouvrir ma caisse maintenant"
  LangString artInstalling 1033 "Getting your POS ready..."
  LangString artInstalling 1036 "Nous préparons votre caisse..."
!macroend
!endif
