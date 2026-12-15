# Kiến trúc Muse Desktop (v0.4, đang phát triển)

Tài liệu mô tả mã nguồn hiện tại. Mọi chi tiết giao thức ở đây đã được đối chiếu với `src/shared/msp/msp.d.ts` (sinh từ Muse Code CLI 1.4.x).

## Tổng quan

Muse Desktop là lớp giao diện Electron cho Muse Code CLI. CLI là thành phần thực thi duy nhất: app chạy một tiến trình `muse serve` và nói chuyện với nó bằng JSON-RPC 2.0, mỗi frame một dòng JSON trên stdin/stdout (Muse Session Protocol, MSP v1). Cấu hình, đăng nhập và session dùng chung với TUI trong terminal.

```
Renderer (React, sandbox)  --IPC-->  Main (Electron, Node)  --stdio JSON-RPC-->  muse serve
  store.ts, components/              host-manager.ts                            (CLI chính thức)
  window.muse (preload)              method-policy.ts (chặn/cho phép)
```

## Thư mục

| Đường dẫn | Nội dung |
|---|---|
| `src/main/index.ts` | Tạo cửa sổ, đăng ký toàn bộ IPC handler, single-instance, hook chụp màn hình để kiểm thử |
| `src/main/host-manager.ts` | Sở hữu một `muse serve`; handshake `initialize`/`initialized`; kiểm tra policy cho mọi lệnh; nhật ký 500 dòng |
| `src/main/msp-client.ts` | Truyền frame JSON-RPC; timeout mặc định 120 s; dừng có trật tự (đóng stdin, sau 6 s `taskkill /T /F`) |
| `src/main/cli-locator.ts` | Tìm CLI: override → PATH (đọc mới từ registry) → `%MUSE_INSTALL_DIR%` / `%LOCALAPPDATA%\Programs\muse` |
| `src/main/cli-update.ts` | Đọc manifest kênh `api.meta.ai/muse-code/channels/<kênh>`; cập nhật qua `.muse-launcher.ps1` với `MUSE_INTERNAL_UPDATE=1` |
| `src/main/cli-commands.ts` | Mở terminal (allow-list tham số), `muse export`, đọc nhánh git |
| `src/main/session-trash.ts` | Xoá session = chuyển thư mục session vào Thùng rác |
| `src/main/prefs.ts` | Cài đặt của app: `~/.config/muse-desktop/userSettings.json` (sửa tay được, có theo dõi file) + `%APPDATA%\Muse Desktop\state.json` (trạng thái UI); ghi atomic; chuyển dữ liệu từ `desktop-prefs.json` cũ |
| `src/main/cli-files.ts` | Đọc `settings.json` của CLI (chỉ đọc); với `auth.json` chỉ kiểm tra tồn tại |
| `src/main/cli-run.ts` | Chạy lệnh một lần của CLI (`muse skills|mcp|plugins …`): gọi thẳng binary, không qua shell |
| `src/main/cli-admin.ts` | Skills (gồm cài từ GitHub), MCP (đọc file, ghi qua `muse mcp add-json/remove`), plugins, hooks; không cần session |
| `src/renderer/components/Extensions.tsx` | Màn hình Skills, MCP, Plugins, Hooks trong Cài đặt |
| `src/preload/index.ts` | Đưa `window.muse` (kiểu `MuseApi`) sang renderer qua `contextBridge` |
| `src/shared/ipc.ts` | Hợp đồng IPC (`MuseApi`, `DesktopPrefs`, `HostState`…) |
| `src/shared/method-policy.ts` | Bảng phân loại method MSP |
| `src/shared/msp/msp.d.ts` | Kiểu MSP sinh từ CLI (`npm run gen:msp`) |
| `src/renderer/store.ts` | Store tự viết trên `useSyncExternalStore`; chứa gần như toàn bộ logic nghiệp vụ. `screen` chọn màn hình chính (`dashboard` khi mở app, `chat`, `workflows`, `tasks`, `files`); `recentIds` (session gần đây, một `session/list`); `quickStart` cho ô bắt đầu nhanh |
| `src/shared/themes.ts` | Bảng màu (7 họ Muse sáng/tối, 24 theme TUI), `ACCENTS`, `THEME_PAIRS`, `resolveTheme({ theme, colorMode, accent, systemDark, tuiTheme })`; dùng chung cho renderer và main (nền cửa sổ, `nativeTheme`) |
| `src/renderer/themes.ts` | `applyPalette`: biến CSS màu + `data-light/density/radius/chat-width/motion` trên `<html>` |
| `src/renderer/tasks.ts` | Tác vụ nền của mọi session: `task/list` của view live + `toolCall` chạy nền; poll 5 giây khi cửa sổ hiện, chỉ đọc; giữ `State.taskRows` |
| `src/renderer/workflows.ts` | `collectWorkflows(views, sessions)`: mọi item `workflow` (tiến độ bước, subagent theo `workflowRunId`), memo theo identity; thuần, có kiểm tra đơn vị |
| `src/renderer/styles/` | CSS theo token: `tokens.css` (màu, bóng, bo góc, mật độ, độ rộng chat, thời lượng chuyển động), rồi base, controls, layout, sidebar, tabs, dashboard, chat, panels, modal, settings, extensions, startup, toasts |
| `src/renderer/components/Dashboard.tsx`, `Screens.tsx` | Dashboard; màn hình Tác vụ nền và trang chờ Workflows/File Explorer |
| `src/renderer/components/Profile.tsx`, `AccountSection.tsx` | Hộp thoại Hồ sơ; phần đăng nhập dùng chung với Cài đặt ▸ Tài khoản |
| `src/renderer/components/ui.tsx`, `Logo.tsx` | Control dùng chung (`Segmented`, `Switch`, `StatusChip`, `Card`, `Kpi`, `Field`); logo B |
| `src/renderer/commands.ts` | Danh sách lệnh slash của TUI |
| `src/renderer/components/` | Giao diện React |
| `build/` | Script NSIS, `check-muse.ps1` (bộ cài kiểm tra CLI, chỉ đọc) |
| `scripts/` | Build, sinh icon (`make-icon.mjs` vẽ logo B), e2e bằng provider `echo`; `check-units.mjs` (`npm run check`: độ tương phản theme/màu nhấn, `resolveTheme`, `collectWorkflows`); `shots.mjs <thư mục>` (chụp Dashboard, chat, Cài đặt, Hồ sơ ở chế độ sáng và tối, hồ sơ cô lập + provider echo, báo lỗi console của renderer) |

## Quy tắc vận hành (bất biến)

1. **Policy method.** Method không có trong `METHOD_POLICY` bị từ chối. Mọi nhóm khác `read` (`session`, `config-write`, `model-usage`, `local-exec`) phải kèm `userGesture: true`. Renderer dùng `read()` và `act()` trong `api.ts`. `session/promptHint`, `media/upload` bị chặn.
2. **Không tự dùng model.** Khởi động chỉ handshake. Tab khôi phục mở bằng `session/read` (không lease, không ghi). Lệnh tốn usage phải hỏi xác nhận.
3. **Không ghi file của CLI.** Thay đổi cài đặt CLI đi qua `settings/write*` hoặc lệnh một lần của chính CLI (`muse mcp add-json`, `muse skills install`…). Ngoại lệ duy nhất: cài skill cấp dự án chép thư mục vào `<dự án>/.agents/skills/` (CLI không có lệnh này). Không đọc nội dung credential.
4. **Không đưa text tự do vào command line.** Tham số terminal theo allow-list, session id theo UUID, đường dẫn có `"`/`%` bị từ chối.
5. **Môi trường cho CLI:** xoá `ELECTRON_*`; chế độ `direct` export `MUSE_RELEASE_INFO` như launcher.
6. **Hook kiểm thử** (app không tự bật): `MUSE_DESKTOP_TEST_ECHO`, `MUSE_DESKTOP_USER_DATA`, `MUSE_DESKTOP_TEST_DATA_HOME`, `MUSE_DESKTOP_SCREENSHOT*`.

## Luồng nghiệp vụ chính

- **Host:** `idle → starting → ready | cli-missing | error`. Host dừng thì mọi view `live` về `read`, approval/input đang chờ bị xoá.
- **Session view:** `read` (`session/read`) hoặc `live` (`session/resume`, chỉ khi người dùng thao tác qua `ensureLive`). Lịch sử: `inline`, `snapshot`, `anchoredSnapshot`; `none` thì phân trang `view/page` (tối đa 30×1000 event).
- **Gộp event:** item cập nhật theo `revision`; `item/delta` nối vào trường theo đường dẫn có dấu chấm; `view/gap` lấp bằng `fillGap`; `settledPrompts` chặn thẻ approval/input đã xử lý hiện lại.
- **Turn:** đang có turn thì gửi với `ifBusy: 'queue'`; có `turn/steer`, `turn/interrupt`, `turn/unqueue`. Tab nháp thành session thật (`session/start`) khi gửi tin đầu tiên.
- **Màn hình:** app luôn mở ở Dashboard (tab cố định, không đóng được); tab cũ được khôi phục nhưng không được chọn. Bấm tab session hoặc mở session thì `screen = 'chat'`. Ctrl+W chỉ đóng tab session đang hiện.
- **Sidebar:** workspace ghim → `session/list` lọc `workspaceRoot`, 40 dòng/trang; nhóm "Khác" phân trang danh sách không lọc. Tối đa 30 tab, lưu trong prefs.
- **Xoá session:** CLI không có lệnh xoá. App chuyển `<museHome>\sessions\YYYY\MM\DD\<id>\` và `.msp-view-*\<id>` vào Thùng rác, sau khi kiểm tra đường dẫn và thử rename (20×400 ms) để phát hiện session đang mở ở nơi khác.
- **Mở trong terminal:** nếu Desktop đang giữ session `live`, app restart host để nhả lease rồi chạy `muse resume <id>`.

## Dữ kiện về Muse CLI đã xác minh

- Dữ liệu CLI: `~/.config/muse/` (`settings.json`, `auth.json`, `trust.json`, `approval-policy.json`) và `~/.local/share/muse/` (`sessions/`, `skills/bundled/`, `plugins/`, `model-catalog/`, `session-index.db`).
- `skill/list`, `hook/list`, `plugin/list`, `task/list` bắt buộc `sessionId` của session đã nạp trên host. Vì vậy Desktop dùng lệnh một lần của CLI cho Skills/MCP/Plugins (không cần session): `muse skills list --source all --workspace <p> --json`, `muse mcp list|get|add-json|remove`, `muse plugins list|install|marketplace …`.
- Skill toàn cục: `~/.config/muse/skills/<id>/`; skill dự án: `<dự án>/.agents/skills/<id>/`. MCP toàn cục: khoá `mcpServers` của `~/.config/muse/settings.json`; MCP dự án: `<gốc repo>/.mcp.json`.
- `muse mcp add-json` từ chối ghi đè tên đã có và từ chối cấu hình sai ("file unchanged"); thay đổi MCP áp dụng cho session mới.
- `usage/refresh` (CLI 1.4.28) trả hạn mức của cả tài khoản, không cần session, không gọi model. `muse usage --json` là bản dòng lệnh.
- `muse voice transcribe <file>` chuyển file âm thanh (wav, m4a) thành chữ.
- `skill/import` chỉ nhập từ hệ `claude` hoặc `codex`, không nhận URL.
- `plugin/marketplaceAdd` nhận `owner/repo`, git URL, `file://` hoặc đường dẫn local; `plugin/install` cài theo marketplace hoặc thư mục local.
- `usage/read` trả cửa sổ hiện tại (`windowDurationMins`, thường 5 giờ) và khối tuần. Không có hạn mức tháng.
- `ApprovalMode`: `allowAll | promptUnmatched | onRequest | denyUnmatched`.
- `TurnInputPartType`: `text | image | skill | video` (video cần `media/upload`). Không có kiểu audio.
- Item kind có `workflow` (kèm danh sách con) và `subagent`; có `workflow/childControl` (skip/retry).
- Có bản cài Linux: `https://dev.meta.ai/install.sh` (cài vào `~/.local/bin`).
