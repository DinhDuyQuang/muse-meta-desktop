# Kế hoạch triển khai Muse Desktop v0.5 → v0.11

> Đặc tả gốc: [spec.md](spec.md) (bản sao của `E:\CaNhan\docs\prompt\muse-desktop-upgrade.md`).
> Tiến độ: [progress.md](progress.md). Nhánh làm việc: `feat/muse-v0.5-upgrade` (tách từ `main` @ `1a33bc2`, bản 0.4.4).
> **Không commit, merge hay push vào `main`** cho tới khi người dùng yêu cầu.

## Quy trình chạy tiếp (đọc trước khi làm bất kỳ việc gì)

Agent ở mọi đoạn chat làm đúng thứ tự sau:

1. `git fetch origin`, `git checkout feat/muse-v0.5-upgrade`, `git pull --ff-only`.
2. `git status`. Nếu working tree chưa sạch, đối chiếu với mục **Đang dở** trong `progress.md`. Không tự xoá, reset hay stash thay đổi của người khác; nếu không khớp thì hỏi người dùng.
3. Đọc các memory: `muse-desktop-build-and-verify-gotchas`, `muse-cli-msp-capability-limits`, `wants-modern-2026-ui-not-basic`, `media-generation-must-be-free-forever`, `prefers-deterministic-code-over-ai-chat-actions`, `agent-runs-git-push-itself`.
4. Đọc `plan.md` (file này) và `progress.md`.
5. Chọn task: task `in-progress` (làm tiếp từ "Bước tiếp theo" trong **Đang dở**), nếu không có thì task `todo` đầu tiên theo thứ tự số. Task `blocked` hoặc mục trong **Chờ người dùng** chặn task hiện tại thì báo người dùng và dừng.
6. Ngay khi bắt đầu task: đặt trạng thái `in-progress` trong `progress.md` và ghi **Đang dở**.
7. Trong lúc làm: sau mỗi bước đáng kể cập nhật **Đang dở** (đã làm gì, bước tiếp theo, file đang sửa) để chat khác tiếp tục được nếu bị cắt ngang.
8. Khi xong task: chạy `npm test` (sau Task 1) và các kiểm tra ghi trong task, `npm run build` (typecheck). Đặt `done`, ghi commit và ghi chú kiểm thử, xoá **Đang dở**, rồi commit code + `progress.md` trong **một** commit và `git push`.
9. Dữ kiện CLI mới xác minh hoặc quyết định phát sinh: ghi vào **Nhật ký quyết định** của `progress.md` (và `docs/cli-compat.md` nếu là dữ kiện CLI).

Lệnh dùng ở chat mới:

```
Tiếp tục kế hoạch Muse Desktop v0.5 trong repo muse-meta-desktop: checkout nhánh feat/muse-v0.5-upgrade, đọc docs/plan-v0.5/plan.md (mục "Quy trình chạy tiếp") và docs/plan-v0.5/progress.md, rồi thực hiện task kế tiếp. Không commit vào main.
```

Thêm "chỉ làm Task N" hoặc "làm hết Phase X" ở cuối để giới hạn phạm vi.

## Quy ước làm việc

- **UI:** trước mọi task có giao diện, kích hoạt skill `ui-ux-pro-max` và tuân theo nó. Task 20 tạo design system bằng `--design-system --persist -p "Muse Desktop" --output-dir <repo>`; các task UI sau đọc `design-system/muse-desktop/MASTER.md`. Giao diện hiện đại kiểu 2026, mọi chuỗi UI bằng tiếng Việt.
- **Shell trên máy này:** dùng `npm.cmd`, `node` trực tiếp (PowerShell chặn script). Output của execute_pwsh hay mất: ghi ra file log rồi đọc; build/electron chạy bằng process nền. Commit message truyền bằng `git commit -F <file>`. Kiểm tra `git status` trước `git add -A`. Sửa JSON bằng node (tránh BOM). `build/installer.nsh` phải giữ UTF-8 BOM.
- **Quota:** lệnh tốn model/quota (benchmark, thử workflow thật, phân tích ảnh thật) chỉ chạy khi người dùng đồng ý trong chat. Kiểm thử tự động dùng `MUSE_DESKTOP_TEST_ECHO=1` + `MUSE_DESKTOP_TEST_DATA_HOME` + `MUSE_DESKTOP_USER_DATA` trỏ vào thư mục tạm.
- **Bất biến v0.4 giữ nguyên** (xem `docs/architecture.md`): policy method, không tự dùng model, không ghi file của CLI (trừ ngoại lệ có xác nhận), không đưa text tự do vào command line, file/media chỉ trong phạm vi cho phép.
- **Media miễn phí:** ảnh nền, cursor, mascot vẽ bằng SVG/CSS trong code; không dùng dịch vụ tạo ảnh trả phí.
- **Phát hành mỗi phase** (task cuối của phase): tăng `package.json` version (sửa bằng node), cập nhật `CHANGELOG.md`, `docs/architecture.md` và tài liệu người dùng, `npm run dist` (installer NSIS + portable zip), commit "Muse Desktop X.Y.0: …", tag `vX.Y.0` trên nhánh này, push nhánh và tag, `gh release create vX.Y.0 <Setup.exe> <Portable.zip> --title "Muse Desktop X.Y.0" --notes-file <md> --prerelease` (ghi chú tiếng Việt theo cấu trúc các bản trước). Đánh dấu `--latest` chỉ khi người dùng đồng ý vì bản chưa nằm trên `main`.
- **Definition of Done của mỗi task:** tiêu chí nghiệm thu trong đặc tả; unit test cho logic thuần, integration test cho IPC/MSP/storage; E2E cho luồng chính; xử lý loading/empty/error/permission denied/offline; log không chứa secret; migration hoặc cách phục hồi khi đổi schema; cập nhật tài liệu.

## Quyết định đã chốt với người dùng

| Chủ đề | Quyết định |
|---|---|
| Phạm vi | Task chi tiết cho cả 7 phase. Mỗi phase là một bản phát hành: Phase 0 = 0.5.0, Phase 1 = 0.6.0, … Phase 6 = 0.11.0. |
| Nhánh | Mọi việc trên `feat/muse-v0.5-upgrade`; không đụng `main`. |
| Chat chung | Mọi chat chung dùng một thư mục làm việc `<AppData>/general`. Ảnh/video CLI tạo trong chat chung nằm ở đó. |
| Sidebar | Theo hình mẫu, không có chữ "Khác". Nhóm **Dự án** có nút thu gọn, lọc/sắp xếp, `+`, icon riêng mỗi dự án (tự đoán theo loại dự án, đổi được); dự án đang mở hiện chat của nó hoặc "Không có cuộc trò chuyện nào". Nhóm **Gần đây** chứa chat chung; session của thư mục chưa ghim cũng ở đây, có badge tên thư mục và menu chuột phải "Ghim thành dự án". Lọc: sắp xếp theo tên/lần dùng gần nhất, ẩn dự án chưa có chat. |
| Thùng rác | Sau 7 ngày hoặc khi bấm "Xoá vĩnh viễn" (có hộp thoại xác nhận không khôi phục được), xoá hẳn khỏi đĩa. |
| Kiểm thử | Vitest (unit/integration) + Playwright `_electron` (E2E) + provider `echo` của CLI. |
| Context | Dùng cơ chế instruction chính thức của CLI nếu có; nếu không, Desktop chèn khối context ngắn có giới hạn token (chỉ turn đầu hoặc khi bật), có chip trên composer để xem/bỏ chọn/tắt. |
| Usage | Vòng tròn `UsageRing` cạnh composer trong khung chat (giống Codex App/Antigravity). Bỏ panel usage ở Right Sidebar. Vòng hiện % của khối gần chạm hạn mức nhất; hover/click mở popover 5 giờ + tuần. |
| Secret | Mọi secret gắn với thiết bị, lưu trong `~/.config/muse-desktop/secrets.json` (JSON), mã hoá bằng `safeStorage`; người dùng thêm secret sau qua Settings hoặc sửa file. Không commit secret/key lên GitHub, không đưa secret vào bản build. |
| Remote | Gateway chạy trên PC Ubuntu Server, truy cập qua VPN (coi như LAN). Desktop kết nối thủ công: nhập IP:port → kiểm tra (ping/health) → chỉ khi thành công mới cho Kết nối. TLS self-signed: Desktop ghim fingerprint, mã pairing in trên console server, token hạn ngắn, thu hồi được từ hai phía. |
| Telegram | Phase 4: worker chạy trên Windows. Phase 5: worker chạy trong `muse-host` trên server (mặc định), worker trên máy cá nhân là tuỳ chọn. |
| Linux | Gói server không giao diện `muse-host` (Gateway, Telegram worker, Pipeline runner): `.deb` Ubuntu Server, `.rpm` Fedora, systemd. App Desktop: `.rpm` Fedora Workstation, `.deb` Ubuntu Desktop. x64. |
| Workflow | Chỉ Muse CLI tự điều phối. Desktop hiển thị, điều khiển, chẩn đoán; không tự tạo workflow. |
| GitHub | Giống ChatGPT: bấm Kết nối → trình duyệt mở trang đăng nhập GitHub (user/pass/2FA) → Authorize → xong. OAuth web flow (loopback, PKCE, `state`) khi `secrets.json` có client secret; nếu không có thì Device flow (tự chép mã vào clipboard); PAT là dự phòng. Mặc định chỉ đọc. |
| Vercel | Chỉ đăng nhập qua trình duyệt bằng "Sign in with Vercel" (OAuth 2.0 + PKCE, client authentication `none`, không cần secret). |
| Hooks | Mặc định cài cấp người dùng qua `settings/write*`. Cấp dự án (`<dự án>/.muse/hooks.json`) chỉ khi người dùng chọn và xác nhận. |
| Môi trường | Windows đã có CLI 1.5.0 và đăng nhập; server Ubuntu sẵn sàng. Làm và kiểm thử trên Windows trước. |
| Ảnh nền, cursor, mascot | SVG/CSS trong code; có trang preview để người dùng duyệt trước khi đặt làm mặc định. |

## Bối cảnh đã khảo sát

**Mã nguồn 0.4.4:** Electron 44, React 19, Vite 8, esbuild cho main/preload, store tự viết trên `useSyncExternalStore` (`src/renderer/store.ts`, gần như toàn bộ logic). Lưu trữ bằng JSON (`~/.config/muse-desktop/userSettings.json`, `%APPDATA%\Muse Desktop\state.json`), chưa có DB, chưa có test framework (`scripts/check-units.mjs`, `e2e-echo.mjs`, `e2e-tabs.mjs`, `shots.mjs`). `npm run smoke` trỏ tới `scripts/smoke-msp.mjs` không tồn tại. `msp.d.ts` sinh từ CLI 1.4.28, không có header phiên bản. Host (`src/main/host-manager.ts`) không reconnect, không heartbeat. Dashboard là tab cố định có ô QuickStart; tab cũ được khôi phục khi mở app. Có nhóm "Khác" (`OTHER_WS = '__other__'`); session luôn cần dự án. Xoá session = chuyển thư mục vào Recycle Bin (`session-trash.ts`). Panel usage nằm ở `SidePanel.tsx`. Chưa có: git status/diff, lightbox, context menu, `safeStorage`, cấu hình Linux trong `electron-builder.yml` (chỉ `win`). Markdown dùng `react-markdown` + `remark-gfm`, không render HTML, ảnh Markdown bị thay bằng text. Temp: `voice.ts` và `cli-admin.ts` dùng `os.tmpdir()`, Docker dùng `/tmp` trong container.

**Muse CLI 1.5.0** (changelog 16/12/2026): Muse Image 2 (tạo/sửa ảnh, lưu vào dự án), Muse Video 2 (lưu vào `generated_videos/`), skill gamedev, resume/fork/rewind/compaction ổn định hơn, fork và side chat giữ approval mode. Từ 1.4.28: built-in skill thành plugin có id riêng (switch `muse-core` cũ không còn), session log có thể nằm ở thư mục tuỳ chỉnh, SDK lấy được ảnh do tool trả về (base64), SDK chấp nhận khác biệt schema dạng additive.

**Tài liệu Extending:** không có `muse hooks`; hook ở `<dự án>/.muse/hooks.json`, user settings hoặc managed file; các event: SessionStart, UserPromptSubmit, PreToolUse, PermissionRequest, PostToolUse, PostToolUseFailure, PostToolBatch, PreLLMCall, PostLLMCall, PreCompact, PostCompact, SubagentStart, SubagentStop, Notification, Stop, StopFailure, SessionEnd. MCP trong khối `mcp_servers`: transport `stdio` (command/args/env, `framing`) hoặc `streamable_http` (url/headers); `enabled`, `mode` (mặc định `required`; `optional` thì bỏ qua khi lỗi); `${VAR}`; `MUSE_SESSION_ID`; `muse mcp login|logout`. CLI có observer nhắc memory từ "local project memory". `muse exec` (`--prompt-file`, `--json` JSONL, `--max-model-steps`, `--disable-approval`, `--yolo`); exit 0/1/2/130/143 chỉ phản ánh cách lượt chạy kết thúc.

**Xác thực:** GitHub web flow bắt buộc `client_secret` ở bước đổi code (kể cả có PKCE). Vercel: authorize `https://vercel.com/oauth/authorize`, token `https://api.vercel.com/login/oauth/token`, revoke `…/token/revoke`; PKCE S256 bắt buộc; `client_secret` bỏ được khi client authentication là `none`; access token 1 giờ, refresh token 30 ngày và xoay vòng; `redirect_uri` phải đăng ký trước.

**Cần xác minh ở Phase 0 (Task 2), ghi vào `docs/cli-compat.md`:**
1. Trường của `session/list` dùng làm preview (title, generatedName, firstPrompt…).
2. Định dạng image part của `turn/start`; CLI có đọc file ngoài workspace khi sandbox bật không.
3. CLI có cơ chế instruction/memory cấp người dùng chính thức không (settings key, file, method).
4. Tín hiệu capability/rollout của workflow engine.
5. Cờ của `muse exec` cho permission profile, cwd, session id.
6. Id mới của skill/plugin built-in, gồm `bundled:blender`.
7. Cấu hình thư mục session log tuỳ chỉnh (ảnh hưởng Trash).
8. Method lấy ảnh do tool trả về.
9. Schema hooks trong `settings/readSchema`.
10. Usage: định dạng `usage/refresh`, `usage/read`, `muse usage --json` trên 1.5.0.
11. Có method nào trả token in/out theo turn không (cho TOK-01).

## Kiến trúc đích

```mermaid
flowchart LR
  subgraph Desktop["Muse Desktop (Electron)"]
    R["Renderer: Home / Chat / Popups"] -->|IPC policy| M["Main services"]
    M --> HM["HostManager<br/>Transport: stdio | wss"]
    M --> DS["AppDataStore (node:sqlite, FTS5)"]
    M --> TFM["TempFileManager"]
    M --> SS["SecretStore (secrets.json + safeStorage)"]
    M --> GS["GitService"]
    M --> INT["Integrations: GitHub, Vercel"]
    M --> CC["ContextComposer"]
  end
  HM -->|stdio MSP| L["muse serve (local / docker)"]
  HM -->|WSS + pinned cert + token| GW
  subgraph Server["Ubuntu Server: muse-host (systemd)"]
    GW["Gateway"] -->|stdio MSP| RS["muse serve"]
    TW["Telegram worker"] --> RS
    PR["Pipeline runner"] -->|muse exec --json| X["CLI headless"]
  end
  TG["Telegram Bot API"] <-->|long polling| TW
```

- **Thư mục dữ liệu.** Windows: `%LOCALAPPDATA%\Muse Desktop\data\` với `db/`, `library/`, `analysis/`, `memory/`, `rag/`, `cache/`, `trash/`, `general/`, `audit/`, `backgrounds/`, `cursors/`; temp ở `%LOCALAPPDATA%\Muse Desktop\temp`. Linux: `$XDG_DATA_HOME/muse-desktop` (fallback `~/.local/share/muse-desktop`) và `$XDG_CACHE_HOME/muse-desktop/temp` (fallback `~/.cache/muse-desktop/temp`). Prefs giữ nguyên chỗ cũ. Secret: `~/.config/muse-desktop/secrets.json` (Linux `$XDG_CONFIG_HOME/muse-desktop/secrets.json`). Hook kiểm thử `MUSE_DESKTOP_USER_DATA` cô lập cả các thư mục này.
- **Database.** `node:sqlite` của Node trong Electron + FTS5, không cần native module. Thiếu FTS5 thì chuyển `better-sqlite3`. Backup trước migrate, `PRAGMA integrity_check`.
- **Màn hình.** `activeView: 'home' | 'chat'` tách khỏi `tabs`. Workflows, Tác vụ nền, Thư viện, Lịch sử, Thùng rác, Pipeline, GitHub, Vercel là popup (`Dialog` chung).
- **Transport.** `HostManager` dùng interface `Transport`: `StdioTransport` (local, Docker), `WssTransport` (Remote). Policy, capability, path mapping dùng chung.
- **ContextComposer.** Gom profile, memory, RAG, analysis trong ngân sách token; bỏ phần trùng/không đổi; chip trên composer; transcript thu gọn khối `<muse-desktop-context>`.
- **`muse-host`.** Package TypeScript `packages/muse-host/`, bundle bằng esbuild, đóng gói kèm Node runtime chính thức. Trên Windows chạy bằng `ELECTRON_RUN_AS_NODE`.
- **Thao tác rủi ro.** `confirmAction(spec)` (risk read/write/execute/deploy, details, permissions, provenance, diff) rồi `AuditLog` JSONL đã che secret.

### SecretStore (áp dụng cho toàn app)

```json
{ "schema_version": 1, "deviceId": "<sha256(machine id)>",
  "secrets": {
    "github.clientId":     { "kind": "oauth-client", "enc": "v1:…", "deviceId": "…", "createdAt": "…", "note": "" },
    "github.clientSecret": { "kind": "oauth-client", "enc": "v1:…", "deviceId": "…", "createdAt": "…" },
    "github.token":        { "kind": "oauth-token",  "enc": "v1:…", "deviceId": "…", "expiresAt": "…" }
  } }
```

- Giá trị mã hoá bằng `safeStorage` (DPAPI/libsecret), gắn `deviceId`. File chép sang máy khác không giải mã được → app báo "Secret của thiết bị khác, hãy nhập lại".
- Thêm secret sau: Settings ▸ Bí mật (Thêm/Sửa/Xoá/Kiểm tra, xem tính năng nào dùng, giá trị luôn bị che sau khi lưu) hoặc sửa file với `"value": "…"`; lần đọc sau app tự mã hoá thành `enc` và xoá plaintext.
- Ghi atomic, theo dõi thay đổi, quyền 0600 trên Linux. Renderer không bao giờ nhận giá trị; secret không vào log, audit, prompt.
- Dùng cho: GitHub client id/secret/token, Vercel client id/token, Telegram bot token, token và fingerprint Remote Gateway, secret của MCP (truyền qua env khi spawn `muse serve` để CLI nội suy `${VAR}`).
- `muse-host` trên server: `/etc/muse-host/secrets.json` cùng định dạng, AES-256-GCM với khoá trong file 0600 kết hợp `/etc/machine-id`; `muse-host secret add|list|rm <tên>`.

## Danh sách task

Ký hiệu: **MT** mục tiêu, **HD** hướng dẫn, **T** kiểm thử, **D** demo.

### Phase 0 — Tương thích và an toàn (bản 0.5.0)

**Task 0: Nhánh và tài liệu kế hoạch** — Tạo `feat/muse-v0.5-upgrade`, commit `docs/plan-v0.5/{plan,progress,spec}.md`, push nhánh.

**Task 1: Hạ tầng kiểm thử**
- MT: `npm test` (Vitest) và `npm run e2e` (Playwright) chạy được.
- HD: thêm devDependency `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test`. Chuyển các assertion của `check-units.mjs` sang `*.test.ts` (giữ `npm run check` gọi Vitest). Helper `tests/e2e/launch.ts` dùng `_electron.launch` với `MUSE_DESKTOP_TEST_ECHO=1`, `MUSE_DESKTOP_USER_DATA`, `MUSE_DESKTOP_TEST_DATA_HOME` ở thư mục tạm. Sửa `npm run smoke` (tạo `scripts/smoke-msp.mjs` handshake + `session/list` với echo, hoặc xoá script).
- T: mọi kiểm tra cũ pass trên Vitest; E2E đầu tiên: app khởi động, host `ready` với provider echo.
- D: `npm test`, `npm run e2e` xanh.

**Task 2: Khảo sát CLI 1.5.0 và ma trận tương thích**
- MT: biết chính xác 1.5.0 khác 1.4.28 ở đâu.
- HD: lưu bản `msp.d.ts` cũ làm fixture, `npm run gen:msp` với 1.5.0, thêm header phiên bản CLI vào file sinh. `scripts/msp-diff.mjs` so method/notification/type, phân loại breaking/additive. Chạy lệnh chỉ đọc (`muse --version`, `--help` các lệnh con, `skills list --json`, `plugins list`, `usage --json`, `settings/readSchema` qua echo host) để trả lời 11 mục "Cần xác minh". Viết `docs/cli-compat.md`: ma trận 1.4.28/1.5.0, dữ kiện đã xác minh, method mới/mất.
- T: unit test bộ so sánh của `msp-diff` với fixture.
- D: `docs/cli-compat.md` và báo cáo khác biệt.

**Task 3: Registry capability và chặn method không hỗ trợ**
- MT: method CLI không có thì disabled kèm lý do; field lạ không làm crash.
- HD: `src/shared/capabilities.ts`: tập method theo phiên bản CLI + schema lúc gen, cập nhật khi gọi nhận `-32601`. IPC trả capability cho renderer; hook `useCapability(method)`; nút disabled có tooltip lý do. Cổng phiên bản: tối thiểu 1.4.28, đã kiểm thử 1.5.0 (dưới tối thiểu thì cảnh báo trong Chẩn đoán). Cập nhật `METHOD_POLICY` cho method mới của 1.5.0 (phân loại đúng class). Chuyển id skill/plugin cũ (`bundled:blender`) sang id mới theo Task 2. Parser event bỏ qua field lạ.
- T: unit test registry; E2E: method không hỗ trợ → nút disabled.
- D: Chẩn đoán hiện phiên bản CLI, capability, method bị tắt.

**Task 4: Host chạy ổn định**
- MT: CLI chết thì tự kết nối lại, không mất và không nhân đôi prompt.
- HD: timeout theo method; heartbeat bằng một lệnh `read` rẻ mỗi 30 giây khi rảnh (không tốn quota); restart với backoff 1→30 giây, tối đa 6 lần, rồi hướng dẫn; trạng thái `reconnecting` trong `HostState`. Request ghi đang chờ khi mất kết nối → đánh dấu "không rõ kết quả", **không tự gửi lại**; sau reconnect các view về `read`. Không reconnect khi người dùng chủ động stop. `redact()` che token/secret/Authorization/`?token=` trong stderr, activity log, thông báo lỗi.
- T: unit test backoff, redact, correlation; E2E kill tiến trình `muse` giữa turn echo → tự reconnect, không gửi trùng.
- D: kill `muse serve`, app báo đang kết nối lại rồi về ready.

**Task 5: Nền tảng bảo mật và an toàn extension (CORE-03, EXT-04)**
- MT: quyền hiển thị rõ, thao tác rủi ro luôn xác nhận và ghi audit.
- HD: panel "Quyền & Sandbox" theo runtime và dự án (`trustWorkspace`, `disableSandbox`, `sandboxNetwork`); tắt sandbox phải tick ô xác nhận rủi ro. Migration giữ nguyên lựa chọn cũ; không có auto-approve. `confirmAction(spec)` + `src/main/audit-log.ts` (JSONL đã redact, xoay vòng 5×1 MB). Chuyển các xác nhận hiện có (cài skill/MCP/plugin, xoá session, cập nhật CLI, mở terminal) sang framework này; hiện provenance/version/quyền cho extension.
- T: unit test audit + redact; E2E tắt sandbox phải xác nhận.
- D: xem audit log trong Chẩn đoán.

**Task 6: Usage đúng và vòng tròn trong khung chat (USG-01)**
- MT: số 5 giờ và tuần khớp CLI; hiển thị bằng vòng tròn cạnh composer.
- HD: selector `usageModel` dùng chung (Dashboard, `UsageRing`, popover). Ưu tiên % và `resetsAt` do CLI trả; không tự giả định ngày đầu tuần/múi giờ; hiện `fetchedAt`, múi giờ, nhãn "dữ liệu cũ". Fixture lấy từ `muse usage --json` và `usage/refresh` thật. Component `UsageRing` cạnh composer: % của khối gần chạm hạn mức nhất, ngưỡng màu <70% thường / ≥70% cảnh báo / ≥90% nguy hiểm, `aria-label`. Hover/click mở popover: khối 5 giờ và tuần (thanh %, giờ reset theo múi giờ người dùng), thời điểm lấy, nút Làm mới. Bỏ panel `usage` khỏi `SidePanel`; `/usage` mở popover.
- T: fixture null/0/100%, rollover, reset, UTC/+07, lỗi mạng, cache cũ; unit test chọn khối và ngưỡng màu; E2E popover mở và Right Sidebar không còn panel usage.
- D: vòng tròn và Dashboard cùng số với `muse usage`.

**Task 7: Chẩn đoán Workflows (FLOW-01)**
- MT: biết rõ workflow engine có/không và vì sao.
- HD: mục "Workflows" trong Chẩn đoán (capability, rollout, lý do). Rà `collectWorkflows` và `workflow-actions.ts` cho event gap, `stale_attempt`, phục hồi sau restart. CLI chưa bật workflow → UI báo lý do, không tạo workflow giả. Checklist kiểm thử CLI thật (thành công, lỗi, pause/resume, cancel, resume sau restart) — **chỉ chạy khi người dùng đồng ý**.
- T: unit test gap/stale; kết quả chạy thật ghi vào `docs/cli-compat.md`.
- D: Chẩn đoán hiện "khả dụng" hoặc lý do.

**Task 8: Phát hành 0.5.0** — theo quy ước phát hành.

### Phase 1 — Điều hướng và nền dữ liệu (bản 0.6.0)

**Task 9: AppDataStore** — MT: SQLite ngoài mọi dự án. HD: `src/main/app-paths.ts` (đường dẫn theo OS, tôn trọng hook kiểm thử); `src/main/db.ts` với `node:sqlite`, bảng `migrations`, backup trước migrate, `integrity_check`; kiểm tra FTS5 (thiếu thì `better-sqlite3`); DB lỗi → màn hình báo lỗi có "Khôi phục từ backup". T: migrate/rollback/integrity, đường dẫn Windows/Linux. D: Chẩn đoán hiện đường dẫn và trạng thái DB.

**Task 10: TempFileManager (TEMP-01)** — MT: một temp root. HD: `createTask(owner)` → `<task-id>/{manifest.json,input,working,output}`, `release()`, TTL; chống symlink/traversal; không xoá file còn tiến trình dùng (pid trong manifest + thử rename); chuyển `voice.ts`, `cli-admin.ts`, `copyIntoContainer` (Docker dùng `/tmp/muse-desktop/<task-id>` có manifest) sang manager; test cấm `os.tmpdir()`/`mkdtemp` ngoài manager; dọn TTL khi khởi động và theo lịch. T: unit test manager; E2E quét dự án mẫu không có temp. D: danh sách temp trong Chẩn đoán.

**Task 11: Home và vòng đời tab (NAV-01, NAV-02)** — MT: mở app luôn vào Home, Home không là tab. HD: `activeView` thay `Screen`; không khôi phục `openTabs` (migration bỏ qua, giữ dữ liệu); bỏ tab Dashboard khỏi `TabBar`; bỏ QuickStart, thay bằng "Cuộc trò chuyện mới" + lối tắt + usage + trạng thái runtime; tạo chat → ẩn Home; đóng tab cuối → Home; không có trạng thái không có view. T: unit test reducer; E2E khởi động/tạo chat/đóng tab cuối. D: mở app vào Home, không có ô chat.

**Task 12: Mô hình cuộc trò chuyện (NAV-03)** — MT: chat chung, bỏ "Khác". HD: tạo `<data>/general` khi cần (Docker: thêm vào mount override); tab có `scope: 'general' | {project}`; popover "Cuộc trò chuyện mới" có bộ chọn dự án, mặc định không chọn; hàm thuần `groupSessions()` → `projects` (đã ghim) và `recent` (chat chung + thư mục chưa ghim có badge); preview lấy `title`/`generatedName` hoặc đoạn đầu prompt đầu (cache DB); xoá ô tìm session và `OTHER_WS`. T: unit test `groupSessions`; E2E chat không dự án nằm ở Gần đây, chat có dự án nằm trong nhóm dự án. D: chat chung chạy trong `general`.

**Task 13: Sidebar mới và hệ popup (NAV-04, NAV-05)** — MT: sidebar theo hình mẫu; Workflows/Tác vụ nền/Lịch sử là popup. HD: `Dialog` chung (nút đóng, ESC, focus trap, giữ trạng thái, chính sách bấm ngoài); Left menu: Cuộc trò chuyện mới, Thư viện, Workflows, Tác vụ nền, Thùng rác, Lịch sử, khu Dự án (thu gọn, lọc/sắp xếp, `+`), khu Gần đây; `detectProjectIcon()` theo `package.json`/`pyproject.toml`/`Cargo.toml`/`go.mod`…, đổi được; chuột phải "Ghim thành dự án"; bỏ File Explorer khỏi Left menu (Right Sidebar giữ). T: unit test detectIcon/lọc; E2E popup (ESC, focus) và sidebar. D: sidebar mới; Workflows mở popup.

**Task 14: Thùng rác (STORE-01)** — MT: xoá mềm, restore, tự xoá sau 7 ngày. HD: chuyển thư mục session (đúng thư mục session log, kể cả tuỳ chỉnh) và `.msp-view-*` vào `<data>/trash/<id>/` + manifest (`deletedAt`, `expiresAt`, đường dẫn gốc, scope); khác ổ thì copy-verify-delete; restore về chỗ cũ (nếu CLI cần dựng index thì báo và restart host khi rảnh); "Xoá vĩnh viễn" có xác nhận; job dọn lúc khởi động và mỗi 6 giờ, bỏ qua session active; popup Thùng rác. T: đồng hồ giả, restart giữa chừng, restore giữ scope. D: popup Thùng rác.

**Task 15: Library (LIB-01)** — MT: kho file độc lập. HD: blob theo sha256 `library/blobs/ab/…`; bảng `library_items` (tên, MIME, size, tag, nguồn, ngày); thumbnail `nativeImage`; popup Thư viện: tìm/lọc loại, ngày, tag, dung lượng; preview; xoá có kiểm tra tham chiếu. T: chống trùng hash, đếm tham chiếu; E2E còn sau restart, không vào `git status`. D: thêm và xem file.

**Task 16: Đính kèm lại từ Library (LIB-02)** — MT: chọn file Library gửi kèm chat không upload lại. HD: message tham chiếu `attachmentId`; khi gửi mới tạo payload (ảnh → image part, video → `media/upload`, loại khác theo Task 2 hoặc báo lý do); kiểm tra lại file lúc gửi; file người dùng đính kèm tự vào Library. T: builder payload, refcount; E2E echo. D: đính kèm ảnh Library vào chat mới.

**Task 17: Phân tích file đính kèm (LIB-03)** — MT: lưu phân tích theo phiên bản. HD: bảng `analysis` (hash, version, nội dung, model/CLI version, prompt, trạng thái, nguồn); "Phân tích"/"Phân tích lại" có xác nhận quota, chạy trong session riêng gắn tag ẩn; hash đổi → stale; chỉ vào prompt khi người dùng chọn (Task 30 nối vào ContextComposer). T: versioning, stale. D: lịch sử phiên bản phân tích.

**Task 18: Trang Storage (STORE-02)** — MT: xem/dọn dung lượng từng nhóm. HD: Settings ▸ Storage: Library, Memory, RAG, Cache, Trash, Temp, DB; nhãn "tái tạo được"/"dữ liệu gốc"; liệt kê chính xác thứ bị xoá trước khi dọn; export/backup DB, integrity check. T: dọn Cache không đụng Library/chat/Memory. D: trang Storage có số thật.

**Task 19: Phát hành 0.6.0**

### Phase 2 — Chat và trải nghiệm dev (bản 0.7.0)

**Task 20: Design tokens và mật độ (UI-04)** — MT: gọn hơn, vẫn dễ bấm. HD: `ui-ux-pro-max --design-system --persist` hướng "desktop AI coding tool modern 2026"; rà token control height/spacing/padding/row height/sidebar width; hai mức Comfortable/Compact; mặc định gọn hơn hiện tại, vùng bấm ≥32px, giữ focus ring. T: Playwright chụp 100/125/150%. D: chuyển mật độ.

**Task 21: Markdown renderer (CHAT-02)** — HD: `rehype-highlight`; `stabilizeStreaming()` đóng tạm fence/bảng dở; style bảng, blockquote, heading, nút copy code; không render raw HTML; link qua `shell.openExternal`, chỉ https. T: `stabilizeStreaming`, XSS/unsafe URL. D: câu trả lời dài ổn định khi stream.

**Task 22: Context menu (CHAT-01)** — HD: menu tự vẽ (tái dùng `Menu.tsx`); composer: Cut/Copy/Paste/Select All/dán ảnh; tin nhắn: Copy text; code block: Copy code; ảnh: Copy ảnh/Lưu ảnh (main `clipboard.writeImage`); vùng read-only không có Paste. T: E2E từng vùng. D: chuột phải các vùng.

**Task 23: Xem và sửa ảnh (CHAT-03)** — HD: lightbox zoom/pan/fit/actual size, phím tắt; "Chỉnh sửa" mở turn có ảnh đính kèm + yêu cầu sửa (xác nhận quota) theo cơ chế Task 2; bảng `image_versions` (nguồn, kết quả, prompt), không ghi đè gốc; CLI không hỗ trợ → "chưa hỗ trợ". T: chuỗi phiên bản; E2E lightbox. D: sửa ảnh rồi quay lại gốc.

**Task 24: Artifact do CLI tạo (CHAT-05)** — HD: mở rộng `extractMediaPaths` (dấu cách, ngoặc kép/backtick, link Markdown, `generated_videos/`); đọc đường dẫn từ kết quả tool; ảnh do tool trả về qua method 1.5.0; GLB/FBX/USDZ có nút Mở/Tải; workspace `general` cũng được phục vụ media. T: parser, traversal, symlink. D: video Muse Video 2 phát trong chat.

**Task 25: Mascot (CHAT-04)** — HD: SVG + CSS animation ở chat mới trống, không che composer; dừng khi `prefers-reduced-motion` hoặc Reduce Motion; logo app giữ nguyên. T: E2E reduce motion. D: mascot ở chat mới.

**Task 26: Right Sidebar có tab và file thay đổi (DEV-01)** — HD: tab Cây thư mục / Thay đổi; `GitService` main: `git status --porcelain=v2 -z --untracked-files=all`, nhóm Added/Modified/Deleted/Renamed/Untracked/Staged; refresh, tự refresh khi turn xong, trạng thái Git không khả dụng; đánh dấu file session hiện tại đã sửa. T: parser porcelain (dấu cách, rename), integration repo tạm. D: tab Thay đổi cập nhật sau khi Muse sửa code.

**Task 27: Diff Viewer (DEV-02)** — HD: unified + side-by-side, highlight, số dòng, nhảy file, tổng +/-; base HEAD/index/working tree, untracked dùng `--no-index`; binary chỉ hiện thông tin; chỉ đọc. T: parser unified diff, khớp `git diff`. D: bấm file trong Thay đổi mở diff.

**Task 28: Phát hành 0.7.0**

### Phase 3 — Context và quota (bản 0.8.0)

**Task 29: Đo lường token và benchmark (TOK-01 phần 1)** — HD: telemetry cục bộ mỗi turn (token in/out nếu MSP trả, số call, retry, latency); `scripts/bench/` chạy `muse exec --json` trên repo fixture với bộ prompt chuẩn (chat, code, debug, media), ghi token/calls/test pass; **chỉ chạy khi người dùng đồng ý**. T: bộ tổng hợp. D: báo cáo baseline.

**Task 30: ContextComposer và Cá nhân hoá (MEM-01)** — HD: Settings ▸ Cá nhân hoá (xem/sửa/tắt/reset); có cơ chế CLI chính thức → ghi qua đó (config-write, xác nhận); không có → `ContextComposer` chèn `<muse-desktop-context>` ở turn đầu, giới hạn token, chip composer, transcript thu gọn; không ghi đè policy/bảo mật của CLI. T: giới hạn token, bỏ trùng; E2E echo profile có ở turn đầu. D: chip context ở chat mới.

**Task 31: Memory (MEM-02)** — HD: bảng `memories` (scope Global/Project/General Chat, nguồn, ghim, loại trừ, bật/tắt); popup quản lý; chọn theo scope + FTS + ghim trong ngân sách token; không tự lưu khi người dùng chưa tạo/chấp nhận. T: memory dự án A không vào dự án B. D: memory hiện trong chip.

**Task 32: RAG (MEM-03)** — HD: FTS5 `unicode61 remove_diacritics 2`, namespace global/project/conversation; index bằng `session/read`, không gọi model, khi mở chat hoặc bấm Rebuild; chunk kèm nguồn; top-k + độ mới + ngân sách token; exclude/delete/rebuild; mỗi đoạn truy ngược nguồn. T: namespace, top-k, ngân sách. D: chip hiện đoạn RAG có link nguồn.

**Task 33: Quản lý cache (CACHE-01)** — HD: cache có phạm vi (project/chat chung) và dung lượng; tóm tắt dự án tất định (cây, manifest, README, hash, thời điểm); tóm tắt AI chỉ khi đồng ý, có ước tính quota; dọn theo dự án không ảnh hưởng dự án khác. T: dọn theo phạm vi, stale summary. D: Storage ▸ Cache theo dự án.

**Task 34: Tối ưu token và so sánh baseline (TOK-01 phần 2)** — HD: không gửi lại attachment/analysis không đổi; ưu tiên diff khi tag nhiều file; retry có ngân sách; không việc nền khi chưa có trigger; chạy lại benchmark (khi đồng ý), ghi `docs/token-report.md` kể cả đánh đổi chất lượng. D: báo cáo trước/sau.

**Task 35: Phát hành 0.8.0**

### Phase 4 — Extensions và tích hợp, trên Windows (bản 0.9.0)

**Task 36: SecretStore và khung tích hợp** — MT: secret gắn thiết bị trong `secrets.json`, khung kết nối chung. HD: `src/main/secret-store.ts` theo mục SecretStore ở trên (safeStorage, deviceId, tự mã hoá plaintext, ghi atomic, watch, 0600); Settings ▸ Bí mật; panel "Kết nối" (trạng thái, log, ngắt); helper OAuth loopback (`127.0.0.1`, cổng ngẫu nhiên hoặc cố định theo provider, PKCE, `state`, timeout, trang báo đóng tab); env secret cho MCP khi spawn host. T: mã hoá/giải mã, file từ máy khác, tự mã hoá plaintext, redact; PKCE, state. D: Settings ▸ Bí mật và panel Kết nối.

**Task 37: Kết nối GitHub (INT-01 phần 1)** — HD: bấm Kết nối → mở trình duyệt → GitHub lo đăng nhập/2FA → Authorize → app nhận token. Có `github.clientSecret` trong `secrets.json` → web flow loopback; không có → Device flow (tự chép mã vào clipboard); PAT dự phòng. Scope mặc định chỉ đọc; nâng scope ghi phải xác nhận; hết hạn → luồng kết nối lại. **Người dùng cần:** đăng ký GitHub OAuth App (callback `http://127.0.0.1/callback`), bật Device Flow, nhập Client ID/Secret vào Settings ▸ Bí mật. T: server OAuth giả. D: kết nối/ngắt GitHub.

**Task 38: Quản lý GitHub (INT-01 phần 2)** — HD: popup GitHub: repo, branch, commit, PR, issue, checks/actions; clone vào thư mục người dùng chọn hoặc mở repo thành dự án; ghi (merge/close/delete) qua `confirmAction` + audit. T: client API với fixture. D: xem PR và checks.

**Task 39: Kết nối và quản lý Vercel (INT-02)** — HD: Sign in with Vercel (client auth `none`, PKCE, `redirect_uri` loopback cố định đã đăng ký), refresh token xoay vòng lưu SecretStore. **Bước đầu tiên:** kiểm tra access token gọi được REST API projects/deployments; không được thì dừng, ghi `blocked` và hỏi người dùng. Hiển thị teams, projects, deployments, log, domains; env var không bao giờ plaintext; deploy/rollback/env mutation có xác nhận. **Người dùng cần:** đăng ký app Sign in with Vercel, nhập Client ID vào Settings ▸ Bí mật. D: lịch sử deployment, redeploy có xác nhận.

**Task 40: Catalog Plugins (EXT-01)** — HD: lệnh marketplace chính thức của CLI 1.5.0; nguồn, publisher, version, quyền, dependencies, thay đổi; nguồn lạ cảnh báo; không tự bật nếu cần xác nhận; update hiện thay đổi quyền trước. T: parser output CLI. D: cài rồi gỡ plugin.

**Task 41: Catalog MCP (EXT-02)** — HD: lọc tên/category/transport (`stdio`, `streamable_http`); validate schema, env, `${VAR}`, che secret (secret lấy từ SecretStore); Connect/Test, Enable/Disable, Remove; catalog mặc định `mode: optional`; `muse mcp login`. T: config hợp lệ/không hợp lệ. D: thêm MCP optional và test.

**Task 42: Danh mục hook recipe (EXT-03)** — HD: recipe đã kiểm tra (event, command, cấu hình sẽ ghi); bắt buộc xem command trước khi bật; preview không chạy command; mặc định cấp người dùng qua `settings/write*`; cấp dự án là lựa chọn riêng có xác nhận; disable/remove; cảnh báo trust/permission. T: merge cấu hình. D: cài hook format rồi gỡ.

**Task 43: Telegram worker trên Windows (TG-01)** — HD: package `packages/muse-host/` module `telegram`: long polling, chat/thread ↔ session riêng, allow-list qua mã pairing, rate limit, allow-list lệnh, approval thành nút inline, pause/stop, audit, chống update trùng; worker tự chạy `muse serve` riêng (Desktop mở các session đó ở chế độ read, không tranh lease); chạy bằng `ELECTRON_RUN_AS_NODE`; tự khởi động cùng Windows chỉ khi đồng ý; token trong SecretStore; không `--yolo`. T: Bot API giả (người lạ bị từ chối, revoke, update trùng). D: đóng cửa sổ Desktop, Telegram vẫn trả lời.

**Task 44: Telegram MCP tuỳ chọn (TG-03)** — HD: MCP stdio nhỏ (`send_message`, `get_chat`); nút "Cài đặt MCP Telegram" chỉ hiện khi bật tính năng; token qua `${TELEGRAM_BOT_TOKEN}` do host đặt từ SecretStore; gỡ MCP không ảnh hưởng worker. D: agent gửi tin Telegram từ session.

**Task 45: Phát hành 0.9.0**

### Phase 5 — Remote và Pipeline (bản 0.10.0)

**Task 46: Tách lớp Transport** — HD: tách `StdioTransport` khỏi `MspClient`; interface `WssTransport`; policy/capability/path mapping dùng chung. T: test cũ pass, transport giả. D: hành vi không đổi.

**Task 47: Gateway trong `muse-host`** — HD: `muse-host init` (chứng chỉ self-signed, cấu hình root được phép), `muse-host pair` (mã 6 số, hạn 5 phút), `muse-host secret add|list|rm`; WSS: `/health` không auth trả version + fingerprint; bridge MSP ↔ `muse serve` stdio; token hạn ngắn + refresh, thu hồi, chống replay, giới hạn request, heartbeat, thứ tự event; endpoint chỉ đọc fs/git/media trong root cho phép; không tự approve; secret server theo mục SecretStore; chạy được trên Windows để dev. T: integration localhost (sai token, sai fingerprint, mã hết hạn). D: Gateway cục bộ, `/health` trả kết quả.

**Task 48: Kết nối Remote từ Desktop (REMOTE-01)** — HD: dialog IP:port → "Kiểm tra" (TCP + `/health`, độ trễ) → hiện fingerprint → nhập mã pairing → Kết nối; danh sách host được phép, Thu hồi; runtime "Remote" trong Settings; dự án remote `hostId:path`; Explorer/Diff/media qua Gateway; kiểm tra version/capability khi bắt tay. T: E2E Gateway cục bộ + echo, reconnect, chứng chỉ sai bị từ chối. D: chat với Muse trên Ubuntu Server từ Windows.

**Task 49: Telegram worker trên server** — HD: module telegram trong `muse-host` là mặc định; Desktop quản lý worker remote qua Gateway (trạng thái, allow-list, pause); offline hiển thị rõ. D: tắt máy Windows, Telegram vẫn trả lời.

**Task 50: Pipeline Runner (REMOTE-02)** — HD: job (prompt, dự án/repo, branch, timeout, `--max-model-steps`, permission profile, lệnh gate test/lint, retention artifact); runner `muse exec --json`, stream log, cancel; kết quả theo lệnh gate; popup Pipeline, không mở tab chat; chạy local hoặc trên server. T: state machine job, integration echo. D: tạo/xem log/huỷ job.

**Task 51: Gói `.deb` `muse-host` và phát hành 0.10.0** — HD: `nfpm` kèm Node runtime; systemd unit dưới user `muse-host`; secret 0600; `docs/muse-host.md`; kiểm thử trên server thật của người dùng. D: `systemctl status muse-host` chạy, Desktop kết nối được.

### Phase 6 — Cá nhân hoá và Linux (bản 0.11.0)

**Task 52: Ảnh nền (UI-01)** — HD: 5 artwork SVG; Settings preview, cover/contain, vị trí, overlay, blur, opacity, tự tăng overlay giữ contrast; custom png/jpg/webp ≤8 MB, thu nhỏ ≤3840px, lưu `<data>/backgrounds`; Reset. **Dừng để người dùng duyệt** trước khi đặt mặc định. T: contrast. D: trang preview.

**Task 53: Font theo khu vực (UI-02)** — HD: biến CSS cho Chat, Code, Composer, Sidebar, Panel, Heading (family, size, weight, line-height), preset, reset từng khu vực; đóng gói font OFL hỗ trợ tiếng Việt (Be Vietnam Pro, Inter, JetBrains Mono) + font hệ thống. T: không tràn layout. D: đổi font khu vực Code.

**Task 54: Bộ cursor (UI-03)** — HD: 5 bộ SVG (default, pointer, text, wait, grab, resize); preview chỉ trong vùng xem trước; Apply/Cancel/Reset; import png/svg/cur ≤128 KB, ≤128px, hotspot; chỉ trong cửa sổ app; mặc định chưa bật. **Dừng để người dùng duyệt.** D: preview rồi Apply.

**Task 55: Bản build Linux (OS-01)** — HD: tách phần phụ thuộc OS (đường dẫn, spawn/kill thay `taskkill`, libsecret, file picker, Docker, cập nhật CLI qua `muse-launcher.sh`); `electron-builder` target `deb` + `rpm` x64; `.rpm` `muse-host` cho Fedora; GitHub Actions: build, unit test, E2E echo dưới xvfb. T: CI xanh; cài trong container Ubuntu và Fedora. D: `.deb`, `.rpm` trong artifact CI.

**Task 56: Kiểm thử Linux và phát hành 0.11.0** — HD: `docs/linux-matrix.md`; kiểm tra trên Fedora Workstation và Ubuntu Desktop (máy ảo): cài/gỡ, CLI login/serve, chat, file picker, media, clipboard, Docker, temp, trash, secret. D: 0.11.0 trên Windows và Linux.

## Rủi ro đã biết

- Token "Sign in with Vercel" có thể không gọi được REST API quản lý (Task 39 kiểm tra trước).
- CLI có thể không đọc file Library ngoài workspace khi sandbox bật (Task 2 xác minh; phương án: chép vào `general/` hoặc temp của task trước khi gửi).
- Restore từ Thùng rác có thể cần restart host để CLI dựng lại index.
- GitHub client secret do người dùng tự nhập nên nằm trên máy họ (đã mã hoá theo thiết bị); token chỉ về loopback.
- `node:sqlite` trong Electron 44 có thể thiếu FTS5 (Task 9 kiểm tra; phương án `better-sqlite3`).
