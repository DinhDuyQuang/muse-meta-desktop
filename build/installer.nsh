; Muse Desktop installer hooks (electron-builder NSIS include).
;
; Wizard (assisted installer):
;   1. Welcome
;   2. "Kiểm tra Muse Code CLI"  <- custom page, runs check-muse.ps1 (read-only).
;      If the CLI is missing it shows the official install command (never runs
;      it) and keeps "Tiếp" disabled until "Kiểm tra lại" finds the CLI.
;      Nothing has been written to the machine at this point.
;   3. Install directory   4. Install (progress)   5. Finish
;   (per-user install; the install-mode page is skipped, see customInstallMode)
;
;      No CLI on the machine but Docker Desktop installed ("DOCKER|…"): the
;      page enables "Tiếp" too; Muse Desktop then runs the CLI in a container
;      (it switches to the Docker runtime by itself on first start).
;
; Silent installs (/S) run the same check in .onInit and quit if it fails.
; customInstall re-checks after files are copied; if the CLI vanished in
; between, it rolls back exactly what THIS run installed by running the
; uninstaller it just wrote. User data, Muse CLI config, sessions and the CLI
; itself are never touched.

!include LogicLib.nsh
!include WordFunc.nsh

!macro museCheckCli
  InitPluginsDir
  File /oname=$PLUGINSDIR\check-muse.ps1 "${BUILD_RESOURCES_DIR}\check-muse.ps1"
  nsExec::ExecToStack '"$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\check-muse.ps1"'
  Pop $R8 ; exit code (or "error")
  Pop $R9 ; output: FOUND|<path>|<version>|<onPath>  or  MISSING|<reason>
!macroend

!macro museMissingMessage
  MessageBox MB_ICONSTOP|MB_OK "Không tìm thấy Muse Code CLI trên máy này.$\r$\n$\r$\nMuse Desktop là giao diện cho Muse Code CLI, nên cần cài Muse Code CLI trước (hoặc cài Docker Desktop để chạy CLI trong container). Mở PowerShell và chạy:$\r$\n$\r$\n    irm https://dev.meta.ai/install.ps1 | iex$\r$\n$\r$\nCài đặt Muse Desktop đã dừng. Bộ cài không thay đổi gì trên máy." /SD IDOK
!macroend

; Page functions use MUI/nsDialogs macros, which are only available after
; installer.nsi includes MUI2.nsh, so they are emitted from customWelcomePage.
!macro museCliPageFunctions
  !include nsDialogs.nsh
  Var museDlg
  Var museStatus
  Var museDetail
  Var museCmdLabel
  Var museCmdBox
  Var museRecheck
  Var museFound

  Function museCliRefresh
    !insertmacro museCheckCli
    GetDlgItem $0 $HWNDPARENT 1 ; "Tiếp" button
    StrCpy $5 $R9 7
    ${If} $R8 == 0
    ${AndIf} $5 == "DOCKER|"
      ; No CLI on this machine, Docker Desktop installed: Desktop runs the CLI in a container.
      StrCpy $museFound 1
      ${WordFind} "$R9" "|" "+2" $1 ; state
      ${WordFind} "$R9" "|" "+3" $2 ; container
      ${If} $1 == "running"
        StrCpy $4 "Container $2 đang chạy. Muse Desktop sẽ tự chuyển sang chế độ CLI trên Docker khi mở lần đầu."
      ${ElseIf} $1 == "container-stopped"
        StrCpy $4 "Container $2 đang dừng. Muse Desktop sẽ chuyển sang CLI trên Docker; khởi động container (docker start $2) trước khi dùng."
      ${ElseIf} $1 == "container-missing"
        StrCpy $4 "Chưa có container $2. Sau khi cài, mở Muse Desktop ▸ Dùng Muse CLI trên Docker, rồi Cài đặt ▸ CLI/Runtime ▸ Cập nhật mount theo dự án đã ghim để tạo container."
      ${Else}
        StrCpy $4 "Docker Desktop chưa chạy nên chưa kiểm tra được container. Mở Docker Desktop trước khi mở Muse Desktop."
      ${EndIf}
      ${NSD_SetText} $museStatus "✓  Dùng Muse CLI trên Docker Desktop"
      ${NSD_SetText} $museDetail "Máy này chưa cài Muse Code CLI nhưng có Docker Desktop, nên có thể cài Muse Desktop và chạy CLI trong container.$\r$\n$4$\r$\n$\r$\nBấm Tiếp để cài. Muốn dùng CLI trên máy thay vì Docker: chạy lệnh bên dưới rồi bấm Kiểm tra lại."
      ShowWindow $museCmdLabel ${SW_SHOW}
      ShowWindow $museCmdBox ${SW_SHOW}
      ShowWindow $museRecheck ${SW_SHOW}
      EnableWindow $0 1
    ${ElseIf} $R8 == 0
      StrCpy $museFound 1
      ${WordFind} "$R9" "|" "+2" $1 ; path
      ${WordFind} "$R9" "|" "+3" $2 ; version
      ${WordFind} "$R9" "|" "+4" $3 ; on PATH
      StrCpy $3 $3 1
      ${If} $3 == "1"
        StrCpy $4 "Có trong PATH: chạy được lệnh muse từ CMD/PowerShell."
      ${Else}
        StrCpy $4 "Thư mục cài chưa có trong PATH của terminal đang mở; mở terminal mới để dùng lệnh muse. Muse Desktop vẫn tự tìm thấy CLI."
      ${EndIf}
      ${NSD_SetText} $museStatus "✓  Đã tìm thấy Muse Code CLI"
      ${NSD_SetText} $museDetail "Phiên bản: $2$\r$\nVị trí: $1$\r$\n$4$\r$\n$\r$\nCấu hình, session và dữ liệu hiện có của Muse Code CLI sẽ được giữ nguyên. Bấm Tiếp để tiếp tục."
      ShowWindow $museCmdLabel ${SW_HIDE}
      ShowWindow $museCmdBox ${SW_HIDE}
      ShowWindow $museRecheck ${SW_HIDE}
      EnableWindow $0 1
    ${Else}
      StrCpy $museFound 0
      StrCpy $1 $R9 31
      ${If} $1 == "MISSING|launcher-without-binary"
        StrCpy $2 "Đã thấy launcher của Muse Code CLI nhưng CLI chưa cài xong (chưa có binary chạy được). Chạy lại lệnh cài bên dưới, hoặc chạy muse một lần trong terminal."
      ${Else}
        StrCpy $2 "Muse Desktop chỉ là giao diện; mọi thao tác vẫn do Muse Code CLI thực hiện, nên cần cài CLI trên máy, hoặc cài Docker Desktop để chạy CLI trong container."
      ${EndIf}
      ${NSD_SetText} $museStatus "✗  Chưa tìm thấy Muse Code CLI"
      ${NSD_SetText} $museDetail "$2$\r$\n$\r$\nHãy tự chạy lệnh cài đặt bên dưới (bộ cài không tự chạy lệnh này và chưa thay đổi gì trên máy). Cài xong, bấm Kiểm tra lại."
      ShowWindow $museCmdLabel ${SW_SHOW}
      ShowWindow $museCmdBox ${SW_SHOW}
      ShowWindow $museRecheck ${SW_SHOW}
      EnableWindow $0 0
    ${EndIf}
  FunctionEnd

  ; Runs once the page is painted, so the user sees "Đang kiểm tra…" instead of
  ; a frozen blank page while PowerShell starts.
  Function museCliTimer
    ${NSD_KillTimer} museCliTimer
    EnableWindow $museRecheck 0
    Call museCliRefresh
    EnableWindow $museRecheck 1
  FunctionEnd

  Function museCliRecheck
    Pop $0 ; clicked control
    ${NSD_SetText} $museStatus "Đang kiểm tra Muse Code CLI…"
    ${NSD_SetText} $museDetail ""
    ${NSD_CreateTimer} museCliTimer 150
  FunctionEnd

  Function museCliPageCreate
    !insertmacro MUI_HEADER_TEXT "Kiểm tra Muse Code CLI" "Muse Desktop dùng Muse Code CLI trên máy hoặc trên Docker Desktop làm lõi thực thi."
    nsDialogs::Create 1018
    Pop $museDlg
    ${If} $museDlg == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 14u ""
    Pop $museStatus
    CreateFont $1 "Segoe UI" 11 700
    SendMessage $museStatus ${WM_SETFONT} $1 0
    ${NSD_CreateLabel} 0 18u 100% 62u ""
    Pop $museDetail
    ${NSD_CreateLabel} 0 84u 100% 10u "Lệnh cài đặt chính thức (theo Meta Dashboard), chạy trong PowerShell:"
    Pop $museCmdLabel
    ${NSD_CreateText} 0 96u 100% 13u "irm https://dev.meta.ai/install.ps1 | iex"
    Pop $museCmdBox
    SendMessage $museCmdBox ${EM_SETREADONLY} 1 0
    CreateFont $2 "Consolas" 10 400
    SendMessage $museCmdBox ${WM_SETFONT} $2 0
    ${NSD_CreateButton} 0 116u 80u 16u "Kiểm tra lại"
    Pop $museRecheck
    ${NSD_OnClick} $museRecheck museCliRecheck
    StrCpy $museFound 0
    ${NSD_SetText} $museStatus "Đang kiểm tra Muse Code CLI…"
    ${NSD_SetText} $museDetail "Tìm Muse Code CLI trong PATH, thư mục cài đặt mặc định và Docker Desktop (chỉ đọc, không thay đổi gì trên máy)."
    ShowWindow $museCmdLabel ${SW_HIDE}
    ShowWindow $museCmdBox ${SW_HIDE}
    ShowWindow $museRecheck ${SW_HIDE}
    GetDlgItem $0 $HWNDPARENT 1
    EnableWindow $0 0
    ${NSD_CreateTimer} museCliTimer 300
    nsDialogs::Show
  FunctionEnd

  Function museCliPageLeave
    ${If} $museFound != 1
      MessageBox MB_ICONEXCLAMATION|MB_OK "Cần cài Muse Code CLI (hoặc Docker Desktop) trước khi tiếp tục. Chạy lệnh cài trong PowerShell rồi bấm Kiểm tra lại, hoặc bấm Huỷ để thoát."
      Abort
    ${EndIf}
  FunctionEnd
!macroend

!macro customWelcomePage
  !insertmacro museCliPageFunctions
  !define MUI_WELCOMEPAGE_TITLE "Chào mừng đến với Muse Desktop"
  !define MUI_WELCOMEPAGE_TEXT "Trình cài đặt sẽ hướng dẫn bạn cài Muse Desktop, ứng dụng giao diện cho Muse Code CLI.$\r$\n$\r$\nMuse Desktop không thay thế CLI: mọi thao tác vẫn do Muse Code CLI thực hiện, dùng chung cấu hình và session hiện có. Bạn vẫn chạy muse trực tiếp trong CMD/PowerShell được như trước.$\r$\n$\r$\nBước tiếp theo sẽ kiểm tra Muse Code CLI trên máy, hoặc Docker Desktop nếu bạn chạy CLI trong container.$\r$\n$\r$\nBấm Tiếp để bắt đầu."
  !insertmacro MUI_PAGE_WELCOME
  Page custom museCliPageCreate museCliPageLeave
!macroend

; Muse Code CLI is a per-user install (%LOCALAPPDATA%), so Muse Desktop is too:
; skip the "all users / only me" page (no admin rights needed, like Codex/Claude).
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customPageAfterChangeDir
  !define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Đã cài xong"
  !define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "Muse Desktop đã được cài đặt thành công."
  !define MUI_INSTFILESPAGE_ABORTHEADER_TEXT "Cài đặt thất bại"
  !define MUI_INSTFILESPAGE_ABORTHEADER_SUBTEXT "Muse Desktop chưa được cài đặt. Các thay đổi của lần cài này đã được hoàn tác."
  !define MUI_FINISHPAGE_TITLE "Cài đặt Muse Desktop thành công"
  !define MUI_FINISHPAGE_TEXT "Muse Desktop đã được cài đặt và sẽ dùng Muse Code CLI trên máy hoặc trên Docker Desktop.$\r$\n$\r$\nCấu hình, session và dữ liệu của Muse Code CLI được giữ nguyên. Bạn vẫn có thể chạy muse trực tiếp trong CMD/PowerShell như trước."
  !define MUI_FINISHPAGE_RUN_TEXT "Mở Muse Desktop"
!macroend

!macro customInit
  ; Interactive installs check on the wizard page; silent installs check here.
  ${If} ${Silent}
    !insertmacro museCheckCli
    ${If} $R8 != 0
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
!macroend

!macro customInstall
  !insertmacro museCheckCli
  ${If} $R8 != 0
    DetailPrint "Không còn nhận diện được Muse Code CLI hoặc Docker Desktop. Đang hoàn tác các thay đổi của lần cài này…"
    ; Undo only what this run created: the uninstaller removes app files,
    ; shortcuts and its own registry entry; app data is kept.
    ExecWait '"$INSTDIR\${UNINSTALL_FILENAME}" /S _?=$INSTDIR' $R6
    Delete "$INSTDIR\${UNINSTALL_FILENAME}"
    RMDir "$INSTDIR"
    !insertmacro museMissingMessage
    SetErrorLevel 2
    Quit
  ${EndIf}
  DetailPrint "Muse Code CLI: $R9"
  ; Visible way to uninstall besides Windows Settings > Apps.
  CreateShortCut "$SMPROGRAMS\Gỡ cài đặt Muse Desktop.lnk" "$INSTDIR\${UNINSTALL_FILENAME}" "/currentuser" "$INSTDIR\uninstallerIcon.ico" 0 "" "" "Gỡ Muse Desktop khỏi máy (không ảnh hưởng Muse Code CLI)"
  ClearErrors
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Gỡ cài đặt Muse Desktop.lnk"
!macroend
