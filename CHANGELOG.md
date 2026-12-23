# Nhật ký thay đổi

Ghi chú của các bản trước 0.5.0: xem mục Releases trên GitHub.

## 0.11.3 (24/12/2026)

Bản vá bổ sung cho Telegram Worker.

### Sửa lỗi

- **Telegram Worker (`packages/muse-host/src/telegram.ts`):**
  - Chuyển `commandId` của `session/start`, `turn/start` và `approval/decide` từ UUIDv4 (`randomUUID()`) sang UUIDv7 (`uuidv7()`) đúng yêu cầu của Muse CLI.
  - Hỗ trợ thêm lệnh `/start` và `/help` (trả về hướng dẫn sử dụng tiếng Việt và danh sách lệnh hợp lệ).

## 0.11.2 (24/12/2026)

Bản vá lỗi giao thức MSP cho Telegram Worker (`StdioMuseBridge`).

### Sửa lỗi

- **Telegram Worker (`packages/muse-host/src/telegram.ts`):**
  - Đổi `clientInfo.name` từ `muse-host-telegram` sang `muse_host_telegram` (khớp `^[a-z0-9_]+$` theo chuẩn SS1.4.1 của Muse CLI) và gửi thông báo `initialized` sau `initialize`.
  - Bổ sung `commandId` cho `session/start`, `turn/start`, `approval/decide`; đọc đúng `session.sessionId`; lọc `item/delta` / `item/completed` theo `agentMessage`; và ánh xạ đúng `choiceId` / `requirementId` khi duyệt inline trên Telegram.

## 0.11.1 (23/12/2026)

Bản vá lỗi giao diện và lưu cấu hình cho `0.11.0`.

### Sửa lỗi

- **Lưu bền tuỳ chọn mới (`src/main/prefs.ts`):** đăng ký và kiểm tra hợp lệ đầy đủ `background`, `fonts`, `cursors`, `remote`, `telegramAutoStart`, `telegramMcpEnabled`, và `runtime: 'remote'` (trước đây bị lược bỏ khi lưu/tải lại `userSettings.json`).
- **Ảnh nền (`UI-01`):** khi bật ảnh nền (`data-has-bg="1"`), `.main` trong suốt và `.header` / `.sidebar` / `.sidepanel` / `.explorer` dùng nền bán trong suốt có blur để artwork hiển thị rõ mà vẫn giữ độ tương phản; sửa preset `grid-mesh` dùng `<pattern>` lặp đều.
- **Font theo khu vực (`UI-02`):** nối 6 nhóm biến `--font-*-*` vào stylesheet của chat, code/diff, khung soạn, sidebar, panel/cài đặt và tiêu đề; giữ `min-height: var(--hit-min)` cho `.theme-chip`.
- **Bộ con trỏ chuột (`UI-03`):** gắn `data-custom-cursor="1"` trên `.app` và áp dụng biến con trỏ cho ô nhập liệu, trạng thái `aria-busy` và thanh kéo cỡ File Explorer.
- **Bố cục Settings & Popups:** bổ sung `.settings-pad` và `.settings-actions` để các nút/thẻ trong `.settings-group` không dính sát viền; đặt `stacked` cho ô nhập "Hướng dẫn mặc định" ở tab **Cá nhân hoá**; sửa tiêu đề xác nhận khi chuyển sang **Remote**; bỏ margin âm ở `.screen-note` để popup **Workflows** không bị chồng chữ lên thanh lọc.

## 0.11.0 (23/12/2026)

Phase 6 của kế hoạch v0.5 → v0.11: cá nhân hoá giao diện (ảnh nền bảo vệ độ tương phản, font theo khu vực, bộ con trỏ chuột có vùng xem trước) và hỗ trợ build/CI Linux (`.deb`, `.rpm`). Đã kiểm thử với Muse Code CLI 1.5.1 / 1.5.4, vẫn hỗ trợ từ 1.4.28.

### Cá nhân hoá giao diện

- **Ảnh nền (`src/shared/background.ts`, `UI-01`):** 5 artwork SVG tích hợp sẵn (mặc định tắt), nhập ảnh tuỳ chọn (`png/jpg/webp` ≤ 8 MB, tự thu nhỏ ≤ 3840 px) lưu ngoài dự án, tuỳ chỉnh Fit/Position/Overlay/Blur/Opacity, tự tăng lớp phủ nền giữ độ tương phản chữ, và Khôi phục mặc định.
- **Font theo khu vực (`src/shared/fonts.ts`, `UI-02`):** tuỳ biến family, cỡ chữ, độ đậm và line-height riêng cho 6 khu vực (`chat`, `code`, `composer`, `sidebar`, `panel`, `heading`), kèm preset tối ưu tiếng Việt (`Be Vietnam Pro` + `JetBrains Mono`) và đặt lại từng khu vực.
- **Bộ con trỏ chuột (`src/shared/cursors.ts`, `UI-03`):** 5 bộ con trỏ SVG cho 6 vai trò (`default`, `pointer`, `text`, `wait`, `grab`, `resize`), mặc định tắt, có **Vùng xem trước** riêng, Áp dụng/Huỷ/Khôi phục, nhập file `png/svg/cur` ≤ 128 KB và ≤ 128×128 px chỉ áp dụng trong cửa sổ app.

### Linux & CI

- **Hỗ trợ Linux (`OS-01`):** cập nhật `cli-update.ts` chạy `.muse-launcher.sh` qua `bash` trên Linux, bổ sung target `deb` và `rpm` (`x64`) trong `electron-builder.yml`, `nfpm-rpm.yaml` cho `muse-host` trên Fedora, workflow GitHub Actions `.github/workflows/ci.yml` (Windows + Ubuntu `xvfb-run`), và ma trận kiểm thử `docs/linux-matrix.md`.

## 0.10.0 (23/12/2026)

Phase 5 của kế hoạch v0.5 → v0.11: tách lớp Transport (`StdioTransport` / `WssTransport`), WSS Gateway trong `muse-host`, kết nối Remote từ Desktop, Telegram worker trên server, Pipeline Runner và cấu hình đóng gói `.deb`. Đã kiểm thử với Muse Code CLI 1.5.1 / 1.5.4, vẫn hỗ trợ từ 1.4.28.

### Transport & Gateway (`packages/muse-host`)

- **Tách lớp `MspTransport` (`src/main/msp-transport.ts`, `packages/muse-host/src/ws.ts`):** `MspClient` hỗ trợ cả `StdioTransport` (cục bộ/Docker) và `WssTransport` (TLS pinned SHA-256 fingerprint + RFC 6455 WebSocket).
- **`muse-host` Gateway (`packages/muse-host/src/gateway.ts`, `cert.ts`):** sinh chứng chỉ X.509 self-signed thuần Node, `/health` không auth trả version + fingerprint, ghép nối mã 6 số (`/pair`), access/refresh token xoay vòng & thu hồi (`/auth/refresh`, `/auth/revoke`), rate limit + nonce chống replay, endpoint chỉ đọc (`/api/fs/list`, `/api/git/status`, `/api/git/diff`, `/api/media`) giới hạn trong `allowedRoots`, và `HostSecrets` AES-256-GCM (`0600`).

### Remote Desktop & Telegram trên Server

- **Cài đặt ▸ Runtime ▸ Remote (`RemoteManager`):** kiểm tra `IP:port` (độ trễ + SHA-256 fingerprint), ghép nối lưu token vào `SecretStore`, thu hồi kết nối, kết nối `HostManager` qua WSS.
- **Telegram trên Remote Host (`Cài đặt ▸ Kết nối`):** tự khởi động Telegram worker mặc định trên `muse-host serve`, quản lý trạng thái (trực tuyến/ngoại tuyến), Pause/Resume, Pair và Thu hồi chat qua Gateway.

### Pipeline Runner & Đóng gói `.deb`

- **Pipeline Runner (`src/main/pipeline-runner.ts`, `PipelinePopup.tsx`):** chạy `muse exec --json` kèm lệnh gate (`npm test`/lint), stream log đã redact, huỷ job giữa chừng, lưu lịch sử theo retention ngoài thư mục dự án, không mở tab chat.
- **Đóng gói `.deb` (`packages/muse-host/packaging/`):** cấu hình `nfpm.yaml`, `muse-host.service` (user `muse-host`, `UMask=0077`), `postinstall.sh` và tài liệu `docs/muse-host.md`.

## 0.9.0 (23/12/2026)

Phase 4 của kế hoạch v0.5 → v0.11: SecretStore gắn thiết bị, tích hợp GitHub & Vercel, Catalog Plugins/MCP/Hooks và Telegram Worker + Telegram MCP tuỳ chọn trên Windows. Đã kiểm thử với Muse Code CLI 1.5.1 / 1.5.4, vẫn hỗ trợ từ 1.4.28.

### Bảo mật & Kết nối (SecretStore, OAuth, GitHub, Vercel)

- **SecretStore (`src/main/secret-store.ts`):** mã hoá bằng Electron `safeStorage` gắn `deviceId` trong `<data>/secrets.json` (tự mã hoá plaintext, ghi atomic, watch thay đổi); không bao giờ trả plaintext sang renderer. Tự động truyền `mcp.env.<VAR>` và `TELEGRAM_BOT_TOKEN` khi spawn `muse serve`. Quản lý tại **Cài đặt ▸ Bí mật & Kết nối**.
- **OAuth Loopback (`src/main/oauth-loopback.ts`):** PKCE S256, `state` chống CSRF, lắng nghe `127.0.0.1` với trang đóng tab.
- **GitHub (`GitHubService` & `GitHubPopup.tsx`):** hỗ trợ OAuth Web Flow, Device Flow (tự chép mã), và PAT dự phòng; mặc định scope chỉ đọc, nâng scope ghi có xác nhận; xem repo, branch, commit, PR, issue, checks; clone về máy và merge/close qua `confirmAction` + audit log.
- **Vercel (`VercelService` & `VercelPopup.tsx`):** Sign in with Vercel (PKCE S256 không client secret, xoay vòng refresh token), kiểm tra REST API ngay khi kết nối, xem teams, projects, deployments, logs, domains, env vars (che `maskedValue`), redeploy/rollback/upsert env có xác nhận.

### Extensions Catalog (Plugins, MCP, Hook Recipes)

- **Catalog Plugins (EXT-01):** hiển thị nhà phát hành, phiên bản, quyền, phụ thuộc, cảnh báo nguồn lạ/marketplace chưa cấu hình; mặc định không tự bật sau khi cài; xem thay đổi quyền trước khi cập nhật.
- **Catalog MCP (EXT-02):** danh mục MCP curated (mặc định `mode: optional`), lọc theo tên/nhóm/transport (`stdio`, `streamable_http`), kiểm tra schema & tham chiếu `${VAR}` từ SecretStore, che secret inline; hỗ trợ Bật/Tắt, Kiểm tra kết nối, và `muse mcp login`.
- **Hook Recipes (EXT-03):** danh mục recipe chuẩn (`format-on-edit`, `lint-check`, `notify-on-stop`, `git-push-guard`), bắt buộc xem trước lệnh shell & cấu hình JSON (không chạy lệnh khi preview) và xác nhận rủi ro trước khi ghi vào `settings.json` (toàn cục) hoặc `.muse/hooks.json` (dự án).

### Telegram trên Windows (`packages/muse-host`)

- **Telegram Worker (TG-01):** long-polling chạy bằng `ELECTRON_RUN_AS_NODE=1` (`dist/muse-host/index.js`), mở `muse serve` riêng không dùng `--yolo`; ghép nối qua mã 6 số (`/pair`), thu hồi quyền tức thì, chống `update_id` trùng, rate limit, allow-list lệnh (`/status`, `/pause`, `/resume`, `/stop`, `/new`), phê duyệt tool qua nút inline, audit log đã che token; tự khởi động cùng Windows chỉ khi bật.
- **Telegram MCP tuỳ chọn (TG-03):** stdio MCP server (`dist/muse-host/telegram-mcp.js`) với `send_message` và `get_chat` dùng `${TELEGRAM_BOT_TOKEN}`; chỉ hiện nút cài đặt khi bật tuỳ chọn trong **Cài đặt ▸ Kết nối**, gỡ MCP không ảnh hưởng Telegram worker.

## 0.8.0 (23/12/2026)

Phase 3 của kế hoạch v0.5 → v0.11: đo lường token, `ContextComposer`, Cá nhân hoá, Memory, RAG cục bộ và quản lý Cache. Đã kiểm thử với Muse Code CLI 1.5.1 / 1.5.4, vẫn hỗ trợ từ 1.4.28.

### Đo lường token và tối ưu

- **Đo lường token cục bộ (`turn_telemetry` v6):** tự động ghi nhận `promptTokens`, `outputTokens`, `cachedTokens`, `reasoningTokens`, số lần gọi model, retry và độ trễ theo từng lượt từ `muse serve`, xem tổng quan và lịch sử gần đây tại **Cài đặt ▸ Chẩn đoán ▸ Đo lường token**.
- **Bộ benchmark (`scripts/bench/`):** chạy `muse exec --json` trên repo mẫu `fixture/` với 4 kịch bản (`chat`, `code`, `debug`, `media`) kèm test gate; đã ghi nhận baseline model thật tại `docs/bench-baseline/bench-real.md` và báo cáo tối ưu tại `docs/token-report.md`.
- **Không gửi lại phân tích không đổi:** `SentAttachmentTracker` ghi nhận `(sessionId, attachmentId, sha256:version)` để các lượt sau trong cùng session không lặp lại `<muse-desktop-analysis>` nếu file và phiên bản phân tích chưa đổi.

### ContextComposer, Cá nhân hoá, Memory và RAG

- **Cài đặt ▸ Cá nhân hoá:** bật/tắt hồ sơ, nhập hướng dẫn mặc định và chọn ngân sách token (600–4000), lưu trong `userSettings.json` (và tuỳ chọn áp dụng toàn cục vào `run.system_prompt_append` của Muse CLI có xác nhận). `ContextComposer` ghép ngữ cảnh theo độ ưu tiên, bỏ trùng, thoát thẻ đóng `</muse-desktop-context>` và chỉ chèn ở lượt đầu của chat mới, có chip bật/tắt và xem trước trên khung soạn, thu gọn `<details>` trong transcript.
- **Memory dài hạn:** lưu trong AppData SQLite (`memories` + FTS5 `unicode61 remove_diacritics 2`), tách biệt tuyệt đối phạm vi **Toàn cục / từng Dự án / Chat chung** (Memory dự án A không rò rỉ sang dự án B hay Chat chung). Quản lý trong popup **Memory** trên sidebar trái (tạo, tìm không dấu, ghim, bật/tắt, loại trừ, xoá).
- **RAG cục bộ trên lịch sử chat:** tự động chunk và lập chỉ mục khi mở session hoặc xong lượt (`rag_chunks` + FTS5, không gọi model, bỏ qua `<muse-desktop-context>`), tách biệt theo namespace dự án/Chat chung, truy xuất top-k trong ngân sách token kèm link mở session nguồn; tab **RAG (Chỉ mục hội thoại)** trong popup Memory cho phép loại trừ, xoá hoặc dựng lại chỉ mục.

### Quản lý Cache theo dự án

- **Cài đặt ▸ Lưu trữ:** mục **Cache theo dự án & Chat chung** tạo tóm tắt dự án tất định (`summary.json`, 0 quota, nằm ngoài thư mục dự án), phát hiện `stale` qua `inputHash` và dọn cache riêng từng dự án không ảnh hưởng tới dự án khác hay Thư viện/Memory/RAG.

### Cho nhà phát triển

- `npm test`: 46 file, 715 test. `npm run e2e`: 40 test (provider `echo`, không tốn hạn mức).

### Đã biết

- `muse exec --json` ở Muse Code 1.5.4 không xuất sự kiện token ra stdout JSONL nên bộ benchmark headless ghi nhận token bằng 0; số liệu token đầy đủ theo lượt được thu qua `muse serve` (MSP) trong `turn_telemetry`.

## 0.7.0 (23/12/2026)

Phase 2 của kế hoạch v0.5 → v0.11: trải nghiệm chat, xem/sửa ảnh, artifact do CLI tạo, Git Thay đổi và Diff Viewer. Đã kiểm thử với Muse Code CLI 1.5.1 / 1.5.4, vẫn hỗ trợ từ 1.4.28.

### Mật độ giao diện và Markdown

- Hai mức mật độ giao diện trong Cài đặt ▸ Giao diện: **Thoải mái** (mặc định, gọn hơn 0.6: thanh tab 46 px, sidebar 256 px, control 34 px) và **Gọn** (32 px), giữ vùng bấm tối thiểu 32 px và viền focus `:focus-visible` ở mức thu phóng 100/125/150%.
- **Markdown trong chat:** tô sáng cú pháp với `rehype-highlight` / `lowlight` (hỗ trợ cả Dockerfile và PowerShell), nút **Sao chép mã** chép đúng text gốc, giữ bố cục bảng và khối mã ổn định khi đang stream (`stabilizeStreaming`), chặn HTML thô và chỉ mở liên kết `https://` qua trình duyệt hệ thống.
- **Menu chuột phải theo vùng:** dùng clipboard bất đồng bộ của Electron 44. Khung soạn hỗ trợ Cắt / Sao chép / Dán / Dán ảnh (lưu vào Thư viện) / Chọn tất cả; tin nhắn, khối mã và ảnh ở chế độ chỉ đọc (Sao chép mã, Sao chép ảnh, Lưu ảnh…).

### Xem/sửa ảnh, Artifact CLI và Linh vật

- **Trình xem & sửa ảnh:** bấm ảnh trong chat để mở lightbox (zoom, kéo di chuyển, Vừa khung, 100%, phím tắt `0`/`1`/`+`/`-`/`Esc`). Khi CLI hỗ trợ Muse Image 2 (`turn/start`), nút **Sửa ảnh…** (có xác nhận "Dùng model") tạo phiên bản mới không ghi đè bản gốc và giữ chuỗi lịch sử để quay lại bản gốc bất kỳ lúc nào.
- **Artifact do CLI tạo:** nhận diện đường dẫn có dấu cách (trong nháy/backtick, link Markdown, `file:///`, đường dẫn tuyệt đối), tra tên video trần trong `generated_videos/` (Muse Video 2) và phục vụ media cho cả thư mục chat chung (`<data>/general`). File 3D (`.glb`, `.fbx`, `.usdz`) hiện thẻ có nút **Mở** (bằng ứng dụng mặc định trên Windows) và **Tải về**; ảnh công cụ trả về (`modelVisibleContent`) hiển thị trực tiếp qua `item/readOutput`.
- **Linh vật Muse:** linh vật SVG có hoạt ảnh CSS nhẹ ở trạng thái chat mới trống (không che khung soạn, giữ nguyên logo app), tự dừng khi bật **Giảm chuyển động** hoặc `prefers-reduced-motion: reduce`.

### Right Sidebar Thay đổi và Diff Viewer

- Right Sidebar (`Ctrl+Shift+E`) có hai tab **Cây thư mục** và **Thay đổi**. Tab **Thay đổi** nhóm trạng thái Git (`Đã stage`, `Xung đột`, `Đã sửa`, `Thêm mới`, `Đã xoá`, `Đổi tên`, `Chưa theo dõi`), tự làm mới sau mỗi lượt chat, gắn nhãn `Session này` cho file được sửa trong phiên hiện tại và báo rõ khi thư mục chưa ghim, không phải kho Git hoặc thiếu Git.
- **Diff Viewer:** bấm vào file ở tab **Thay đổi** để mở trình so sánh chỉ đọc dạng **Gộp** hoặc **Song song**, có tô sáng cú pháp, số dòng, tổng `+/-`, chuyển nhanh giữa các file, đổi mốc **Working tree / Index / HEAD**, hỗ trợ file chưa theo dõi (`--no-index`) và nhận diện file nhị phân.

### Cho nhà phát triển

- `npm test`: 40 file, 696 test. `npm run e2e`: 35 test (provider `echo`, không tốn hạn mức).

### Đã biết

- Sửa ảnh bằng model thật (Muse Image 2), lượt Muse Video 2 thật và ảnh công cụ trả về thật chưa chạy trong kỳ này (người dùng chọn chưa chạy để tiết kiệm hạn mức; kiểm thử tự động dùng `echo` và host giả).
- Đường chạy trên Docker mới kiểm tra qua typecheck và unit test, chưa chạy với container thật.

## 0.6.0 (22/12/2026)

Phase 1 của kế hoạch v0.5 → v0.11: điều hướng mới và nền dữ liệu riêng của Desktop. Đã kiểm thử với Muse Code CLI 1.5.1, vẫn hỗ trợ từ 1.4.28.

### Trang chủ và tab

- App luôn mở ở **Trang chủ**, không mở lại tab của lần trước và không có ô chat. Trang chủ có "Cuộc trò chuyện mới", hạn mức 5 giờ/tuần, lối tắt Workflows/Tác vụ nền, trạng thái runtime (phiên bản CLI, máy này hay Docker, sandbox, tự động cho phép) và cuộc trò chuyện gần đây.
- Trang chủ không phải tab: nút **Trang chủ** đầu thanh tab và logo ở sidebar đưa về Trang chủ mà không đóng tab nào. Đóng tab cuối thì tự về Trang chủ. Bỏ tab Dashboard và ô bắt đầu nhanh.
- Danh sách tab của bản cũ trong `state.json` được giữ nguyên trong file nhưng không còn được mở lại.

### Chat chung, Dự án và Gần đây

- **Cuộc trò chuyện mới** mở popover chọn nơi chat chạy. Mặc định "Không chọn dự án (chat chung)": Muse CLI làm việc trong `%LOCALAPPDATA%\Muse Desktop\data\general`, không đụng tới dự án nào. Hoặc chọn một dự án đã ghim, hoặc "Thêm dự án…".
- Sidebar mới: logo, Cuộc trò chuyện mới, Workflows, Tác vụ nền, Lịch sử, Thư viện, Thùng rác (kèm số mục), nhóm **Dự án**, nhóm **Gần đây**. Không còn nhóm "Khác", ô tìm session theo tên và mục File Explorer (File Explorer vẫn ở bên phải, `Ctrl+Shift+E`).
- **Dự án:** thu gọn được, sắp xếp theo lần dùng gần nhất hoặc theo tên, ẩn dự án chưa có chat, nút `+` để ghim thư mục. Mỗi dự án có biểu tượng tự nhận ra theo loại (Node.js, TypeScript, Python, Rust, Go, Java, .NET, Flutter, Ruby, PHP, C/C++, Docker); chuột phải ▸ **Đổi biểu tượng…** để chọn khác.
- **Gần đây:** chat chung và chat ở thư mục chưa ghim (có nhãn tên thư mục). Chuột phải ▸ **Ghim thành dự án** chuyển cả thư mục vào nhóm Dự án. Session cũ ở thư mục chưa ghim nay nằm ở đây.
- Tiêu đề dòng chat lấy từ tên/tiêu đề/tin nhắn đầu tiên mà Muse CLI trả, được lưu tạm trong cơ sở dữ liệu của Desktop để lần sau hiện ngay.
- Menu chuột phải chung (cả `Shift+F10`), đi bằng phím mũi tên, Esc trả focus.

### Popup

- Workflows, Tác vụ nền, **Lịch sử**, Thư viện và Thùng rác mở dạng popup: nút Đóng, Esc, bấm ra ngoài để đóng; Tab chỉ đi trong popup; mở lại giữ bộ lọc và vị trí cuộn.
- **Lịch sử:** mọi cuộc trò chuyện, mới nhất trước, lọc theo Tất cả / Chat chung / từng dự án, "Tải thêm".

### Thùng rác

- Xoá một chat chuyển thư mục của nó vào Thùng rác của Muse Desktop (`%LOCALAPPDATA%\Muse Desktop\data\trash`), không còn dùng Thùng rác của Windows. Tự xoá vĩnh viễn sau 7 ngày (kiểm tra lúc mở app và mỗi 6 giờ, bỏ qua chat Muse CLI đang mở).
- Popup Thùng rác: tiêu đề, phạm vi (Chat chung / dự án / thư mục), thời điểm xoá, số ngày còn lại. **Khôi phục** đưa chat về đúng chỗ cũ. **Xoá vĩnh viễn** và **Dọn sạch thùng rác** luôn hỏi lại.
- Chuyển giữa hai ổ đĩa thì chép, kiểm tra từng file rồi mới xoá bản gốc; app bị tắt giữa chừng thì lần mở sau hoàn tất hoặc quay lại, không mất chat.

### Thư viện

- Popup **Thư viện** giữ file trong `%LOCALAPPDATA%\Muse Desktop\data\library`, không nằm trong dự án nào nên không hiện trong `git status`. Cùng nội dung chỉ lưu một lần (sha256), kể cả khi tên khác.
- Thêm file bằng nút, kéo thả hoặc dán; ảnh thu nhỏ; tìm theo tên (không cần gõ dấu), lọc theo loại, ngày, tag, dung lượng; xem trước ảnh/video; đổi tên, gắn tag; xoá có xác nhận (file đang được chat dùng thì không xoá được).
- Mọi file đính kèm (dán, kéo thả, "Từ máy tính…") vào Thư viện trước. Nút kẹp giấy ▸ **Từ Thư viện…** gửi lại file đã có vào chat bất kỳ mà không chọn lại file gốc. Desktop băm lại file trước khi gửi.
- Muse CLI 1.5.1 chỉ nhận ảnh (png, jpg, gif, webp ≤ 8 MB) và video (mp4, mov ≤ 50 MB) trong một lượt chat. File loại khác vẫn lưu được trong Thư viện nhưng bị tắt khi chọn để gửi, kèm lý do; Desktop không chép chúng vào dự án.

### Phân tích file

- **Phân tích** ảnh/video trong Thư viện (hỏi xác nhận, nhãn "Dùng model"): Desktop gửi file kèm một yêu cầu cố định trong một cuộc trò chuyện riêng (không hiện ở sidebar, Lịch sử, Trang chủ) và lưu câu trả lời thành phiên bản. **Phân tích lại** tạo phiên bản mới; **Lịch sử phân tích** giữ mọi phiên bản.
- **Thay file…** đổi nội dung của mục (giữ tên, tag); bản phân tích cũ có nhãn "Cũ: file đã đổi".
- Đính kèm file có bản phân tích hiện hành vào chat: nút **Kèm phân tích** trên chip (mặc định tắt) thêm nội dung phân tích vào tin nhắn.

### Lưu trữ và dữ liệu của Desktop

- Cơ sở dữ liệu riêng (SQLite có sẵn trong Electron, `%LOCALAPPDATA%\Muse Desktop\data\db\app.db`), tự sao lưu trước mỗi lần nâng cấp schema (giữ 5 bản). DB hỏng thì màn hình lỗi có **Khôi phục từ backup** và **Tạo cơ sở dữ liệu mới**; file cũ được đổi tên, không bị xoá.
- Cài đặt ▸ **Lưu trữ**: dung lượng và số file của Thư viện, Memory, RAG, Cache, Thùng rác, File tạm, cơ sở dữ liệu; nhãn "dữ liệu gốc"/"tái tạo được"; **Dọn…** liệt kê chính xác từng mục trước khi xoá; **Sao lưu ngay**, **Xuất bản sao lưu…**, **Kiểm tra toàn vẹn**.
- Mọi file tạm nằm trong một thư mục (`%LOCALAPPDATA%\Muse Desktop\temp`), mỗi tác vụ có manifest, dọn khi mở app và mỗi giờ, không xoá file đang dùng. Desktop không còn tạo file tạm trong dự án; trong container Docker chỉ dùng `/tmp/muse-desktop/<tác vụ>`.
- Cài đặt ▸ Chẩn đoán có thêm **Dữ liệu ứng dụng** (đường dẫn, trạng thái DB, bản sao lưu) và **File tạm**.

### Cho nhà phát triển

- `npm test`: 32 file, 607 test. `npm run e2e`: 26 test (provider `echo`, không tốn hạn mức).
- Không thêm dependency native: `node:sqlite` của Electron 44 có FTS5, nên không cần `better-sqlite3`.

### Đã biết

- "Phân tích" mới kiểm thử bằng provider `echo`, chưa chạy với model thật nên chất lượng câu trả lời của yêu cầu phân tích chưa được đánh giá.
- Đường chạy trên Docker (mount thư mục chat chung, file tạm trong container) mới kiểm tra bằng typecheck và unit test, chưa chạy với container thật.
- Memory, RAG và Cache chưa có dữ liệu (Phase 3); trang Lưu trữ hiện 0 cho tới khi các tính năng đó có.
- Điều khiển workflow vẫn chưa chạy với workflow thật của Muse CLI (như 0.5.0).

## 0.5.0 (22/12/2026)

Bản đầu tiên của kế hoạch v0.5 → v0.11 (Phase 0: tương thích và an toàn). Đã kiểm thử với Muse Code CLI 1.5.1, vẫn hỗ trợ từ 1.4.28.

### Hạn mức trong khung chat

- Vòng tròn hạn mức nằm cạnh nút Gửi: hiện % của khối gần chạm hạn mức nhất (5 giờ hoặc tuần), đổi màu ở 70 % và 90 %.
- Di chuột lên vòng tròn để xem nhanh, bấm (hoặc gõ `/usage`) để ghim popover: khối 5 giờ và tuần, giờ đặt lại theo múi giờ của bạn (kèm UTC±hh:mm), thời điểm lấy số liệu, nhãn "Dữ liệu cũ", nút Làm mới. Esc hoặc bấm ra ngoài để đóng.
- Bỏ panel Usage ở sidebar phải, nút đồng hồ và thanh "5h/Tuần" trên header. Token, chi phí và ngữ cảnh của session chuyển sang bảng Trạng thái.
- Số liệu đúng như Muse CLI trả: % trên 100 không bị cắt, tên gói lấy `tierName`, tài khoản không có gói hiện "không có gói" thay vì "chưa có số liệu", lỗi mạng và giới hạn tần suất có thông báo riêng. Sửa lỗi hiện "1 giờ 60 phút".

### Kết nối ổn định hơn

- Muse CLI (`muse serve`) thoát hoặc treo thì Desktop tự kết nối lại sau 1, 2, 4, 8, 16, 30 giây (tối đa 6 lần). Thanh "Mất kết nối với Muse CLI. Đang kết nối lại" có đếm ngược và nút "Kết nối lại ngay".
- Desktop không tự gửi lại yêu cầu nào. Lệnh đang chờ lúc mất kết nối được báo "không rõ kết quả"; prompt chưa gửi được nằm lại trong khung soạn. Khi kết nối lại xong, các tab đang mở được đọc lại để hiện đúng những gì CLI đã ghi.
- Kiểm tra định kỳ khi rảnh (không dùng model, không tốn hạn mức) để phát hiện CLI bị treo.
- Token, mật khẩu, header `Authorization` và các secret khác bị che trong nhật ký, stderr và thông báo lỗi.

### Quyền và an toàn

- Cài đặt ▸ **Quyền & Sandbox**: trạng thái sandbox, tin cậy dự án, phê duyệt, mạng trong sandbox theo runtime, và bảng theo từng dự án đã ghim.
- Mọi thay đổi mở rộng quyền đều hỏi xác nhận. Tắt sandbox và bật "Tự động cho phép" phải tick ô "Tôi hiểu rủi ro…". Thu hẹp quyền áp dụng ngay.
- Một hộp thoại xác nhận chung cho cài skill/MCP/plugin, xoá session, cập nhật CLI, mở terminal, đổi runtime: hiện nguồn, phiên bản, quyền, cảnh báo và thay đổi (secret đã che). Hộp thoại hiện chồng lên Cài đặt nên không mất tiến trình đang cài.
- Nhật ký kiểm toán ở `%LOCALAPPDATA%\Muse Desktop\data\audit\audit.jsonl` (đã che secret, xoay vòng 5 file × 1 MB), xem ở Cài đặt ▸ Chẩn đoán ▸ Nhật ký kiểm toán.
- Chuyển dữ liệu từ `desktop-prefs.json` cũ giữ nguyên lựa chọn tin cậy và sandbox đã lưu (0.4 ép về "tin cậy mọi dự án, tắt sandbox"). Mặc định của bản cài mới không đổi.

### Tương thích Muse CLI

- Cài đặt ▸ Chẩn đoán hiện phiên bản CLI, phiên bản tối thiểu (1.4.28) và đã kiểm thử (1.5.1), quyền được cấp và bảng "Phương thức bị tắt" kèm lý do.
- Chức năng CLI không hỗ trợ (CLI cũ hơn, thiếu quyền, hoặc CLI trả "không có phương thức này") bị tắt kèm lý do: Rẽ nhánh, Side chat, Đổi tên session, Gửi phản hồi, lệnh `!` shell.
- Field hoặc event lạ từ CLI bản mới không làm hỏng khung chat.

### Workflows

- Cài đặt ▸ Chẩn đoán ▸ **Workflows**: workflow engine có khả dụng không và vì sao (chế độ `run.workflow_trigger_mode`, các method `workflow/*`). Màn hình Workflows báo lý do khi workflow tắt hoặc không khả dụng; Desktop không tạo workflow giả.
- Tạm dừng và Huỷ không còn để CLI tự chạy tiếp lượt bị gián đoạn (không dùng model).
- Bỏ qua/Chạy lại bước kiểm lại lần chạy hiện tại ngay trước khi gửi; run không có id riêng không còn nút điều khiển; run của session chưa nạp có nhãn "Chưa nạp".

### Sửa lỗi

- Sự kiện bị thiếu (`view/gap`) được lấp đúng thứ tự: thẻ workflow không còn kẹt "đang chạy", chữ không bị lặp, thẻ phê duyệt đang chờ không biến mất khi đọc lại session.

### Cho nhà phát triển

- `npm test` (Vitest, 466 test) và `npm run e2e` (Playwright `_electron`, 10 test, provider `echo` của CLI, không tốn hạn mức). `npm run smoke` hoạt động lại.
- `src/shared/msp/msp.d.ts` sinh từ CLI 1.5.1, có header phiên bản. `npm run msp:diff` so sánh schema; ma trận tương thích ở [docs/cli-compat.md](docs/cli-compat.md).

### Đã biết

- Điều khiển workflow (tạm dừng, tiếp tục, huỷ, chạy lại, phục hồi sau khi CLI khởi động lại) mới kiểm thử bằng unit test và host `echo`, chưa chạy với workflow thật của Muse CLI.
- Máy kiểm thử chưa nhận được số liệu hạn mức từ máy chủ (`server_sent_no_usage`); hiển thị khi có số liệu được kiểm tra bằng dữ liệu mẫu theo schema của CLI.
