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
| `src/main/host-manager.ts` | Sở hữu một `muse serve`; handshake `initialize`/`initialized`; kiểm tra policy cho mọi lệnh; nhật ký 500 dòng (lỗi đã che secret); timeout theo method; heartbeat khi rảnh; tự kết nối lại khi host chết (trạng thái `reconnecting`); request mất kết nối không gửi lại |
| `src/main/msp-client.ts` | Truyền frame JSON-RPC, khớp response theo `id` (response trễ hoặc id lạ bị bỏ); lỗi không có câu trả lời là `TransportError` (`notSent`/`lost`/`timeout`); stderr lưu bản đã che secret; `kill()` cho host treo; dừng có trật tự (đóng stdin, sau 6 s `taskkill /T /F`) |
| `src/shared/host-health.ts` | Thuần, có kiểm tra đơn vị: backoff kết nối lại 1, 2, 4, 8, 16, 30 giây (6 lần), heartbeat `usage/read` (đọc bộ nhớ của host, không tốn quota) khi không có request đang chờ và không có frame nào trong 30 giây, 2 lần không trả lời trong 10 giây thì coi là treo; `methodTimeoutMs` (đọc trong bộ nhớ 15 s, đọc khác 60 s, `session/read`/`view/page` 120 s, `session/resume|fork|sideChat` 180 s, `account/loginStart` 300 s, ghi 120 s); `lostRequestError` (đọc → `transport`, ghi → `outcomeUnknown`) |
| `src/shared/redact.ts` | `redact()` che `Authorization`, `Bearer`, `?token=`/`access_token=`/`code=`…, cặp `key: value` và JSON (`token`, `secret`, `password`, `api_key`…), biến môi trường `*_TOKEN`/`*_SECRET`, mật khẩu trong URL, token GitHub/`sk-`/Slack/JWT/Telegram; idempotent; áp cho stderr, nhật ký hoạt động, thông báo lỗi và log của `HostState` |
| `src/renderer/components/ReconnectBanner.tsx` | Thanh trạng thái dưới thanh tab khi host `reconnecting` (lần thử, đếm ngược, "Kết nối lại ngay") |
| `src/main/cli-locator.ts` | Tìm CLI: override → PATH (đọc mới từ registry) → `%MUSE_INSTALL_DIR%` / `%LOCALAPPDATA%\Programs\muse` |
| `src/main/cli-update.ts` | Đọc manifest kênh `api.meta.ai/muse-code/channels/<kênh>`; cập nhật qua `.muse-launcher.ps1` với `MUSE_INTERNAL_UPDATE=1` |
| `src/main/cli-commands.ts` | Mở terminal (allow-list tham số), `muse export`, đọc nhánh git |
| `src/main/session-trash.ts` | Xoá session = chuyển thư mục session vào Thùng rác |
| `src/main/prefs.ts` | Cài đặt của app: `~/.config/muse-desktop/userSettings.json` (sửa tay được, có theo dõi file) + `%APPDATA%\Muse Desktop\state.json` (trạng thái UI); ghi atomic; chuyển dữ liệu từ `desktop-prefs.json` cũ |
| `src/main/cli-files.ts` | Đọc `settings.json` của CLI (chỉ đọc); với `auth.json` chỉ kiểm tra tồn tại |
| `src/main/cli-run.ts` | Chạy lệnh một lần của CLI (`muse skills|mcp|plugins …`): gọi thẳng binary, không qua shell |
| `src/main/cli-admin.ts` | Skills (gồm cài từ GitHub), MCP (đọc file, ghi qua `muse mcp add-json/remove`), plugins, hooks; không cần session |
| `src/main/files.ts` | File Explorer: `listDir(root, rel, pinned)` (root phải là dự án ghim, `rel` tương đối không `..`, realpath phải nằm trong dự án, ẩn `.git`/`node_modules`, lọc `.gitignore` bằng `git check-ignore --stdin` khi là git repo, tối đa 2000 mục) và `searchFiles(root, query, pinned)` (chỉ mục file của dự án từ `git ls-files -co --exclude-standard` hoặc duyệt thư mục, tối đa 60 000 file, lưu 20 giây; `rankPaths` xếp hạng, tối đa 200 kết quả); không import `electron`, có kiểm tra đơn vị |
| `src/renderer/components/FileExplorer.tsx` | Sidebar File Explorer bên phải khung chat (`ExplorerPanel`): cây theo dự án của tab, ô tìm, tag nhanh @, chọn nhiều, đổi độ rộng |
| `src/main/voice.ts` | `muse voice transcribe <file>`: nhận WAV (kiểm tra header `RIFF…WAVE`, ≤ 25 MB), ghi file tạm do main đặt tên, luôn xoá sau khi chạy |
| `src/main/media.ts` | Video đính kèm (mp4/mov ≤ 50 MB, đăng ký theo token, `media/upload` từng phần 1 MiB khi bấm Gửi); scheme `muse-media:` phục vụ ảnh/video của session (có Range); `media:resolve`, `media:saveAs` |
| `src/main/docker.ts` | Runtime Docker: tìm `docker.exe`, `dockerStatus()` (`docker version`, `docker inspect`: `docker-missing / engine-down / container-missing / container-stopped / running`), mount hiện có (đích `/host/…` của `docker inspect`), chép thư mục `docker/` đi kèm, ghi `docker-compose.override.yml`, `docker compose up -d`, `copyIntoContainer` (`docker cp` vào `/tmp`, dọn bằng `-u root rm -rf`) |
| `src/shared/path-map.ts` | Chuyển đường dẫn Windows ↔ container (`E:\x` ↔ `/host/e/x`), `mapOutboundParams` (thư mục dự án phải đã mount, bỏ `sourcePath`, không quét base64), `mapInboundValue`, `composeOverrideYaml`; thuần, có kiểm tra đơn vị |
| `docker/` | `Dockerfile` (Debian, user `muse`, `install.sh`), `docker-compose.yml` (container `muse-cli`, volume `muse-config`, `muse-data`); đóng gói qua `extraResources` |
| `src/renderer/components/Extensions.tsx` | Màn hình Skills, MCP, Plugins, Hooks trong Cài đặt; thẻ "Tạo video bằng Blender" bật skill `bundled:blender` |
| `src/renderer/components/Workflows.tsx`, `src/renderer/workflow-actions.ts` | Màn hình Workflows (lọc, tiến độ, bước, subagent); lệnh pause/resume/cancel/childControl từ thao tác bấm |
| `src/renderer/components/FileExplorer.tsx` | Cây thư mục đọc từng cấp, chọn nhiều file/thư mục, "Tag vào chat" (`tagIntoChat` → chip `@path` trong khung soạn) |
| `src/renderer/audio.ts`, `src/renderer/speech.ts` | Ghi âm (MediaRecorder → WAV 16 kHz mono); đọc to bằng Web Speech (giọng Windows, ưu tiên tiếng Việt) |
| `src/renderer/components/MediaPreview.tsx`, `src/renderer/media-paths.ts` | Ảnh/video inline có nút Tải về; tách đường dẫn media từ text (thuần, có kiểm tra đơn vị) |
| `src/renderer/auto-model.ts`, `src/shared/auto-model.ts` | Chế độ "Tự động": `classify` (video > ảnh > giọng nói > code > tin nhắn), `pick` (model theo luật, rơi về `defaultModel`); mặc định và `sanitizeAutoModel` dùng chung với main |
| `src/preload/index.ts` | Đưa `window.muse` (kiểu `MuseApi`) sang renderer qua `contextBridge` |
| `src/shared/ipc.ts` | Hợp đồng IPC (`MuseApi`, `DesktopPrefs`, `HostState`…) |
| `src/shared/method-policy.ts` | Bảng phân loại method MSP |
| `src/shared/capabilities.ts`, `src/renderer/capabilities.ts` | Registry capability: cổng phiên bản (tối thiểu 1.4.28, đã kiểm thử 1.5.1), `METHOD_SINCE` (method chưa có ở 1.4.28), `METHOD_REQUIRES` (quyền kết nối cần có), `buildCapabilities` khi host `ready`, `noteMethodNotFound` thu hẹp khi CLI trả `-32601` (ghi `data.gate`); `useCapability(method)` cho nút disabled kèm lý do; thuần, có kiểm tra đơn vị (đối chiếu `MspMethod` của `msp.d.ts` và fixture 1.4.28) |
| `src/shared/msp/msp.d.ts` | Kiểu MSP sinh từ CLI (`npm run gen:msp`) |
| `src/renderer/store.ts` | Store tự viết trên `useSyncExternalStore`; chứa gần như toàn bộ logic nghiệp vụ. `screen` chọn màn hình chính (`dashboard` khi mở app, `chat`, `workflows`, `tasks`, `files`); `recentIds` (session gần đây, một `session/list`); `quickStart` cho ô bắt đầu nhanh |
| `src/shared/themes.ts` | Bảng màu (7 họ Muse sáng/tối, 24 theme TUI), `ACCENTS`, `THEME_PAIRS`, `resolveTheme({ theme, colorMode, accent, systemDark, tuiTheme })`; dùng chung cho renderer và main (nền cửa sổ, `nativeTheme`) |
| `src/renderer/themes.ts` | `applyPalette`: biến CSS màu + `data-light/density/radius/chat-width/motion` trên `<html>` |
| `src/renderer/tasks.ts` | Tác vụ nền của mọi session: `task/list` của view live + `toolCall` chạy nền; poll 5 giây khi cửa sổ hiện, chỉ đọc; giữ `State.taskRows` |
| `src/renderer/workflows.ts` | `collectWorkflows(views, sessions)`: mọi item `workflow` (tiến độ bước, subagent theo `workflowRunId`), memo theo identity; thuần, có kiểm tra đơn vị |
| `src/renderer/styles/` | CSS theo token: `tokens.css` (màu, bóng, bo góc, mật độ, độ rộng chat, thời lượng chuyển động), rồi base, controls, layout, sidebar, tabs, dashboard, chat, panels, modal, settings, extensions, startup, toasts |
| `src/renderer/components/Dashboard.tsx`, `Screens.tsx` | Dashboard; màn hình Tác vụ nền (Screens.tsx cũng xuất Workflows) |
| `src/renderer/components/Profile.tsx`, `AccountSection.tsx` | Hộp thoại Hồ sơ; phần đăng nhập dùng chung với Cài đặt ▸ Tài khoản |
| `src/renderer/components/ui.tsx`, `Logo.tsx` | Control dùng chung (`Segmented`, `Switch`, `StatusChip`, `Card`, `Kpi`, `Field`); logo B |
| `src/renderer/commands.ts` | Danh sách lệnh slash của TUI |
| `src/renderer/components/` | Giao diện React |
| `build/` | Script NSIS, `check-muse.ps1` (bộ cài kiểm tra CLI, chỉ đọc) |
| `tests/unit/` | Vitest (`npm test`, `npm run check`; cấu hình `vitest.config.mts`, môi trường `node`, file component dùng `// @vitest-environment jsdom`): độ tương phản theme/màu nhấn, `resolveTheme`, `collectWorkflows`/bộ lọc, `rankPaths` và `listDir` với junction và `.gitignore`, tách đường dẫn media, `classify`/`pick` của chế độ Tự động, chuyển đường dẫn Docker và override compose, `withProvider`, `msp-diff`, registry capability, `foldEvent` với field/event lạ, `redact`, `host-health` (backoff, heartbeat, timeout, lỗi mất kết nối), `MspClient` với host giả `tests/fixtures/fake-msp-server.mjs` (khớp response theo id, response trễ, mất kết nối, stderr đã che) |
| `tests/e2e/` | Playwright `_electron` (`npm run e2e` build main + renderer rồi chạy; cấu hình `playwright.config.ts`, một worker). `launch.ts`: `launchApp()` tạo `MUSE_DESKTOP_USER_DATA` và `MUSE_DESKTOP_TEST_DATA_HOME` ở thư mục tạm, bật `MUSE_DESKTOP_TEST_ECHO=1`, xoá thư mục khi đóng; `waitForHostReady`, `mspRead` (gọi qua `window.muse` như renderer), `childCommandLines`. `startup.spec.ts`: host `ready`, `muse serve --provider echo`, `museHome` nằm trong data home tạm. `capabilities.spec.ts`: registry theo CLI thật (`bundledSkills/list` tắt vì thiếu quyền, `plugin/list` không `sessionId` tắt khi gate `tui_plugins` tắt), Chẩn đoán liệt kê method bị tắt, `MUSE_DESKTOP_TEST_DISABLE_METHODS` làm nút Gửi phản hồi disabled kèm lý do. `reconnect.spec.ts`: kill `muse serve` ngay sau `turn/start` của một lượt echo → thanh "Đang kết nối lại", host `ready` trên tiến trình mới, chỉ một `turn/start`, prompt được CLI ghi tối đa một lần (nếu không thì còn trong khung soạn); `host.stop()` không bị tự khởi động lại |
| `scripts/` | Build, sinh icon (`make-icon.mjs` vẽ logo B), `smoke-msp.mjs` (`npm run smoke`: tìm CLI như app, `muse serve --provider echo --no-session-log` với `XDG_DATA_HOME` tạm, handshake + `session/list`; không gồm runtime Docker), e2e chụp màn hình bằng provider `echo` (`e2e-echo.mjs`, `e2e-tabs.mjs`); `shots.mjs <thư mục> [kịch bản…]` (chụp Dashboard, chat, Cài đặt, Hồ sơ, Workflows, File Explorer + chip tag, nút micro/đọc to, chip Tự động, ảnh inline, thử `media/upload` ở chế độ sáng và tối, hồ sơ cô lập + provider echo, báo lỗi console của renderer) |

## Quy tắc vận hành (bất biến)

1. **Policy method.** Method không có trong `METHOD_POLICY` bị từ chối. Mọi nhóm khác `read` (`session`, `config-write`, `model-usage`, `local-exec`) phải kèm `userGesture: true`. Renderer dùng `read()` và `act()` trong `api.ts`. `session/promptHint` bị chặn. `media/upload` (`session`) chỉ được main gửi cho video người dùng đính kèm, khi bấm Gửi. `workflow/childControl` là `model-usage` (`retry` chạy lại bước; `skip` dùng chung method) và luôn hỏi xác nhận. Method mà registry capability đánh dấu tắt (CLI cũ hơn, thiếu quyền kết nối, hoặc CLI đã trả `-32601` trong lần chạy host này) bị main từ chối với `data.kind: 'methodUnavailable'` mà không gọi CLI; registry dựng lại mỗi lần host `ready` (IPC `host:capabilities`).
2. **Không tự dùng model.** Khởi động chỉ handshake. Tab khôi phục mở bằng `session/read` (không lease, không ghi). Lệnh tốn usage phải hỏi xác nhận.
3. **Không ghi file của CLI.** Thay đổi cài đặt CLI đi qua `settings/write*` hoặc lệnh một lần của chính CLI (`muse mcp add-json`, `muse skills install`…). Ngoại lệ duy nhất: cài skill cấp dự án chép thư mục vào `<dự án>/.agents/skills/` (CLI không có lệnh này). Không đọc nội dung credential.
4. **Không đưa text tự do vào command line.** Tham số terminal theo allow-list, session id theo UUID, đường dẫn có `"`/`%` bị từ chối.
5. **Môi trường cho CLI:** xoá `ELECTRON_*`; chế độ `direct` export `MUSE_RELEASE_INFO` như launcher.
6. **File và media chỉ trong dự án.** `fs:listDir` chỉ đọc bên trong dự án đã ghim; `muse-media:` và `media:resolve`/`media:saveAs` chỉ phục vụ file ảnh/video có realpath nằm trong `workspaceRoot` của session (lấy bằng `session/read` trong main). CSP: `img-src`/`media-src` thêm `muse-media:`.
7. **Quyền của Chromium.** Chỉ cấp `media` dạng audio (micro) cho trang của app; mọi quyền khác bị từ chối.
8. **Runtime Docker** (`runtime: 'docker'`, [docker.md](docker.md)). Host là `docker exec -i -w /home/muse <container> muse serve …` (không shell, tên container theo regex trong prefs). Trước khi spawn, `dockerStatus()` phải là `running`, nếu không host ở trạng thái `error` với hướng dẫn tiếng Việt. Khi đang chạy trên Docker, `HostManager.call` chuyển đường dẫn tham số đi (`mapOutboundParams`; `session/start`/`turn/start` trong dự án chưa mount bị từ chối với `reason: notMounted`) và kết quả, notification, server request về (`mapInboundValue`). Lệnh một lần (`runMuse`) chạy `docker exec -w <cwd đã chuyển> <container> muse …`; tham số là đường dẫn Windows phải nằm trong dự án đã mount. `settings.json` của CLI đọc bằng `docker exec cat`, `auth.json` chỉ `test -f`. Bị khoá trên Docker: xoá session, cập nhật CLI, sandbox Windows.
9. **Hook kiểm thử** (app không tự bật): `MUSE_DESKTOP_TEST_ECHO`, `MUSE_DESKTOP_USER_DATA`, `MUSE_DESKTOP_TEST_DATA_HOME`, `MUSE_DESKTOP_TEST_DISABLE_METHODS` (danh sách method cách nhau bằng dấu phẩy, coi như CLI không hỗ trợ), `MUSE_DESKTOP_SCREENSHOT*`.

## Luồng nghiệp vụ chính

- **Host:** `idle → starting → ready | cli-missing | error`. Host dừng thì mọi view `live` về `read`, approval/input đang chờ bị xoá.
- **Kết nối lại:** host đang `ready` mà tự thoát (hoặc bị heartbeat coi là treo và kill) thì chuyển `reconnecting` và khởi động lại sau 1, 2, 4, 8, 16, 30 giây; hết 6 lần thì `error` kèm hướng dẫn. `stop()` (người dùng dừng, thoát app, `restart()`) huỷ vòng kết nối lại và không bao giờ bị tự khởi động lại. Trong lúc `reconnecting`, tab và transcript vẫn hiện (chỉ đọc), mọi lệnh nhận `hostReconnecting`. Request đang chờ khi mất kết nối không được gửi lại: đọc trả `transport`, ghi (gồm `turn/start`) trả `outcomeUnknown` ("không rõ kết quả"); prompt chưa gửi được ở lại khung soạn. Khi `ready` lại, mọi view đã mở được đọc lại bằng `session/read` để hiện đúng những gì CLI đã ghi.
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
- `muse voice transcribe <file>` chuyển file âm thanh (wav, m4a) thành chữ, in ra stdout (có trong 1.4.28, `muse voice --help` chỉ có lệnh con `transcribe`).
- `media/upload` (MSP): `{commandId, uploadId (UUIDv7 do client tạo), sessionId, mediaType: video/mp4 | video/quicktime, totalBytes, chunkCount, chunkIndex, chunkBase64}`; phần `video` của `turn/start` mang `uploadId` (và `sourcePath` tuỳ chọn). Không gọi model.
- `workflow/pause|resume|cancel` nhận `{commandId, sessionId, workflowRunId}`; `workflow/childControl` thêm `{childId, attempt, action: skip|retry}`, `attempt` phải là lần chạy hiện tại (sai thì lỗi `stale_attempt`). Kết quả chỉ là "đã nhận"; trạng thái đi qua view event của item `workflow`.
- Mention file trong prompt là text `@relative/path` (không có kiểu part `mention`).
- Skill `blender` có sẵn: id `bundled:blender`, mặc định `off`; bật bằng `muse skills enable bundled:blender --scope built-in`.
- `skill/import` chỉ nhập từ hệ `claude` hoặc `codex`, không nhận URL.
- `plugin/marketplaceAdd` nhận `owner/repo`, git URL, `file://` hoặc đường dẫn local; `plugin/install` cài theo marketplace hoặc thư mục local.
- `usage/read` trả cửa sổ hiện tại (`windowDurationMins`, thường 5 giờ) và khối tuần. Không có hạn mức tháng.
- `ApprovalMode`: `allowAll | promptUnmatched | onRequest | denyUnmatched`.
- `TurnInputPartType`: `text | image | skill | video` (video cần `media/upload`). Không có kiểu audio.
- Item kind có `workflow` (kèm danh sách con) và `subagent`.
- Có bản cài Linux: `https://dev.meta.ai/install.sh` (đọc mã nguồn): cần `bash`, `curl`, `mktemp`; cài launcher vào `${MUSE_INSTALL_DIR:-~/.local/bin}/muse` (tải `https://api.meta.ai/muse-launcher.sh`, kiểm tra sha256 khi máy chủ gửi `x-content-sha256`), rồi chạy launcher với `MUSE_LAUNCHER_INSTALL=1` để tải binary `~/.local/bin/muse-bin-<phiên bản>` (`.muse-version`, `.muse-release-info.json` cùng thư mục; launcher cần thêm `date`, `uname`, `wc`, `sha256sum`). `~/.local/bin` đã có trong `PATH` thì không sửa profile shell. Manifest phát hành (`lookaside.facebook.com/…&file=manifest.json`) công khai, có bản `x86_linux` và `aarch64_linux`; launcher chỉ đăng nhập để tải khi bị từ chối (401/403/404) và có TTY, `MUSE_LOGIN=0` tắt hẳn. `MUSE_NO_AUTO_UPDATE=1` tắt tự cập nhật của launcher.
- `muse serve` không có cờ chạy từ xa hay container; runtime Docker dùng `docker exec -i` với stdio. Đóng stdin (dừng có trật tự) cũng kết thúc `muse serve` trong container.
- Docker Desktop backend WSL2 không có cài đặt chia sẻ ổ đĩa; bind mount đường dẫn Windows hoạt động trực tiếp (đã chạy: `docker inspect` cho thấy `Source: /run/desktop/mnt/host/c/…`, nên Desktop đọc mount theo `Destination`). Image Debian bookworm-slim + `install.sh` cho `Muse Code 1.4.28 (1.4.28-R10562.1)`, binary `~/.local/bin/muse-bin-1.4.28-R10562.1` (~470 MB); `muse skills list` và `muse serve --provider echo` chạy được khi chưa đăng nhập.
