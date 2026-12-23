# muse-meta-desktop

Muse Desktop là ứng dụng giao diện (Windows & Linux) cho **Muse Code CLI**. CLI vẫn là thành phần thực thi chính; ứng dụng chỉ thêm lớp giao diện và dùng chung cấu hình, session với CLI. Bạn vẫn chạy `muse` trong CMD/PowerShell/Terminal như trước.

Phiên bản mục tiêu trên nhánh nâng cấp: **0.11.0** (đã kiểm thử với Muse Code CLI 1.5.1 / 1.5.4, hỗ trợ từ 1.4.28). Thay đổi từng bản: [CHANGELOG.md](CHANGELOG.md). Kế hoạch v0.5 → v0.11 và tiến độ: [docs/plan-v0.5/](docs/plan-v0.5/plan.md).

## Cài đặt

1. Cài Muse Code CLI trước (theo hướng dẫn của Meta Dashboard), trong PowerShell:
   ```powershell
   irm https://dev.meta.ai/install.ps1 | iex
   ```
2. Tải `MuseDesktop-Setup-<version>.exe` ở mục **Releases** và chạy. Bộ cài kiểm tra Muse Code CLI trước khi cài; nếu chưa có, nó hiển thị lệnh trên và không thay đổi gì trên máy.

Dùng Muse CLI trên Docker Desktop thay vì cài CLI trên máy: bộ cài cũng cho phép cài khi máy chưa có CLI nhưng đã có Docker Desktop. Lần mở đầu, nếu không có CLI trên máy mà có container `muse-cli`, Muse Desktop tự chuyển sang "CLI trên Docker"; nếu chưa có container, màn hình khởi động có nút "Dùng Muse CLI trên Docker" ([docs/docker.md](docs/docker.md)).

Gỡ cài đặt: Start Menu ▸ "Gỡ cài đặt Muse Desktop", hoặc Settings ▸ Apps ▸ Installed apps.

### Bản portable (không cần cài)

Cho máy không cho phép cài phần mềm: tải `MuseDesktop-Portable-<version>-x64.zip`, giải nén vào một thư mục bất kỳ (ví dụ `D:\Apps\MuseDesktop`) rồi chạy `MuseDesktop.exe`. Bản này không ghi registry, không tạo shortcut, không có bước kiểm tra như bộ cài.

- Vẫn cần Muse Code CLI trên máy (lệnh cài ở trên chỉ ghi vào thư mục người dùng, không cần quyền admin) hoặc Muse CLI trên Docker Desktop. Không có CLI trên máy mà có container `muse-cli` thì app tự dùng Docker, giống bản cài.
- Cài đặt, trạng thái và dữ liệu (Thư viện, Thùng rác, cơ sở dữ liệu) dùng chung với bản cài (`%USERPROFILE%\.config\muse-desktop\`, `%APPDATA%\Muse Desktop\`, `%LOCALAPPDATA%\Muse Desktop\`).
- Windows có thể hiện cảnh báo SmartScreen vì file tải từ Internet và chưa ký số: chọn "More info" ▸ "Run anyway", hoặc chuột phải file zip ▸ Properties ▸ Unblock trước khi giải nén.
- Gỡ: thoát app và xoá thư mục đã giải nén.

## Tính năng

- App luôn mở ở Trang chủ: "Cuộc trò chuyện mới", hạn mức 5 giờ/tuần của cả tài khoản, lối tắt Workflows/Tác vụ nền, trạng thái runtime, cuộc trò chuyện gần đây. Tab của lần trước không mở lại; đóng tab cuối thì về Trang chủ.
- Chat chung (không cần chọn dự án) chạy trong thư mục riêng của Desktop; hoặc chọn một dự án đã ghim.
- Sidebar: nhóm **Dự án** (thu gọn, sắp xếp/lọc, biểu tượng theo loại dự án, đổi được) và **Gần đây** (chat chung và chat ở thư mục chưa ghim, chuột phải ▸ "Ghim thành dự án"); Workflows, Tác vụ nền, Lịch sử, Thư viện, Thùng rác mở dạng popup. Mở nhiều session cùng lúc thành tab.
- Chat với Muse qua `muse serve` (Muse Session Protocol): streaming, tool call, phê duyệt, câu hỏi, subagent, todo, goal.
- Lệnh slash của TUI, skills, `!lệnh` để chạy shell; chức năng chỉ có trong TUI có nút "Mở trong terminal".
- Hạn mức (`/usage`) từ dữ liệu CLI, không gửi yêu cầu thêm tới model: vòng tròn cạnh nút Gửi hiện % của khối gần chạm hạn mức nhất; popover có cửa sổ 5 giờ và hạn mức tuần (% đã dùng, giờ đặt lại theo múi giờ của bạn, thời điểm lấy số liệu).
- Tự kết nối lại khi Muse CLI thoát hoặc treo, không gửi lại yêu cầu nào.
- Cài đặt ▸ Quyền & Sandbox: trạng thái sandbox và tin cậy theo runtime và dự án; mở rộng quyền luôn hỏi xác nhận; nhật ký kiểm toán (đã che secret) ở Cài đặt ▸ Chẩn đoán.
- Cài đặt ▸ Chẩn đoán: phiên bản CLI, tương thích, phương thức bị tắt kèm lý do, trạng thái workflow engine.
- Kiểm tra và cập nhật Muse Code CLI (Cài đặt ▸ CLI/Runtime, hoặc bảng Trạng thái): đọc manifest kênh phát hành, cập nhật bằng chính launcher chính thức (`.muse-launcher.ps1`).
- Cài đặt Muse CLI (ghi qua chính CLI, có xác nhận), tài khoản, quyền, MCP/plugins/hooks, 24 theme giống TUI.
- Xoá session: chuyển thư mục session vào Thùng rác của Muse Desktop, khôi phục được trong 7 ngày rồi tự xoá vĩnh viễn (CLI không có lệnh xoá).
- Thư viện: file lưu một lần theo nội dung (sha256) trong thư mục dữ liệu của Desktop, không bao giờ trong dự án; tìm, lọc, tag, xem trước; đính kèm lại vào chat bất kỳ mà không chọn lại file gốc. "Phân tích" ảnh/video (có xác nhận, dùng model) lưu theo phiên bản, đánh dấu cũ khi file đổi.
- Cài đặt ▸ Lưu trữ: dung lượng từng nhóm dữ liệu (Thư viện, Cache, Thùng rác, File tạm, cơ sở dữ liệu…), nhãn "dữ liệu gốc"/"tái tạo được", dọn từng nhóm sau khi xem danh sách chính xác; sao lưu, xuất và kiểm tra toàn vẹn cơ sở dữ liệu (SQLite).
- Workflows: theo dõi nhiều workflow cùng lúc, tạm dừng/tiếp tục/huỷ, bỏ qua hoặc chạy lại từng bước; báo lý do khi Muse CLI tắt workflow.
- File Explorer của dự án, chọn nhiều file/thư mục và tag vào chat (`@đường/dẫn`).
- Giọng nói: nút micro (chuyển thành chữ bằng `muse voice transcribe`) và nút đọc to câu trả lời.
- Ảnh và video: dán/kéo ảnh, đính kèm video mp4/mov (mọi file đính kèm vào Thư viện trước), xem ảnh/video Muse tạo ngay trong chat và tải về; tạo video bằng skill `blender`.
- Chế độ model "Tự động": chọn model và mức suy luận theo loại yêu cầu (tin nhắn, code, ảnh, video, giọng nói).
- Tuỳ chọn giao diện: sáng/tối/theo hệ thống, 7 họ theme Muse (hồng, xanh dương, xanh lá), màu nhấn, mật độ (Thoải mái/Gọn, vùng bấm ≥ 32 px), bo góc, độ rộng khung chat, cỡ chữ, giảm chuyển động, ảnh nền (5 mẫu SVG hoặc ảnh tuỳ chọn tự giữ tương phản), font chữ riêng cho 6 khu vực (có preset `Be Vietnam Pro` tối ưu tiếng Việt), và 5 bộ con trỏ chuột có vùng xem trước.
- Trải nghiệm chat & dev: Markdown có highlight + streaming ổn định, Context Menu theo từng vùng, trình xem & sửa ảnh theo phiên bản (không ghi đè gốc), phát video/mở mô hình 3D/ảnh công cụ do CLI tạo, mascot SVG ở chat mới trống, Right Sidebar có tab **Cây thư mục / Thay đổi** và **Diff Viewer** chỉ đọc (Unified & Side-by-side).
- Ngữ cảnh & tối ưu quota: đo lường token cục bộ theo lượt (`turn_telemetry`), **Cài đặt ▸ Cá nhân hoá** (`ContextComposer` chỉ chèn ở lượt đầu), **Memory** dài hạn (FTS5 phân tách Toàn cục / Dự án / Chat chung), **RAG** cục bộ trên lịch sử chat, và **Cache** tóm tắt dự án tất định (0 quota).
- Bí mật & Tích hợp: **SecretStore** mã hoá gắn thiết bị (`safeStorage` + `deviceId`), kết nối **GitHub** (OAuth/Device/PAT + popup quản lý repo/PR/issue/checks), **Vercel** (Sign in with Vercel PKCE + popup deployments/logs/env), **Catalog Plugins / MCP / Hook Recipes** có xem trước quyền & lệnh, **Telegram Worker** trên Windows và **Telegram MCP** tuỳ chọn.
- Remote & Pipeline (`packages/muse-host`): tách lớp Transport (`StdioTransport` / `WssTransport` pinned TLS), `muse-host` HTTPS/WSS Gateway (đóng gói `.deb`/`.rpm`), kết nối Remote từ **Cài đặt ▸ Runtime**, quản lý Telegram trên Remote Host, và **Pipeline Runner** (`muse exec --json` + gate command).
- Hỗ trợ Linux (`OS-01`): đường dẫn XDG, cập nhật `.muse-launcher.sh`, target `deb` + `rpm` trong `electron-builder.yml`, ma trận kiểm thử [docs/linux-matrix.md](docs/linux-matrix.md) và CI song song Windows/Ubuntu (`xvfb-run`).
- CLI trên Docker: `docker compose up -d` trong `docker/`, chọn "CLI trên Docker" trong Cài đặt ▸ CLI/Runtime; dự án đã ghim được mount và đường dẫn được chuyển tự động ([docs/docker.md](docs/docker.md)).
- Nhật ký mọi lệnh gửi tới CLI, phân loại chỉ đọc / ghi session / ghi cấu hình / dùng model.

Tài liệu: [docs/](docs/README.md).

## Phát triển

Yêu cầu: Node.js 22+, Windows, Muse Code CLI đã cài.

```bash
npm install
npm start          # build và chạy ứng dụng
npm run typecheck
npm test           # unit/integration (Vitest, tests/unit); npm run check chạy cùng bộ này
npm run e2e        # build main + renderer rồi chạy E2E (Playwright _electron, tests/e2e) với provider echo
npm run smoke      # handshake MSP + session/list với CLI đang cài, provider echo, không gọi model
npm run dist       # tạo bộ cài release/MuseDesktop-Setup-<version>.exe và bản portable release/MuseDesktop-Portable-<version>-x64.zip
npm run dist:portable  # chỉ tạo bản portable (.zip)
npm run gen:msp    # sinh lại src/shared/msp/msp.d.ts từ CLI đang cài
```

Cấu trúc:

- `src/main` — tiến trình Electron: tìm CLI, chạy `muse serve`, chặn lệnh theo `src/shared/method-policy.ts`, mở terminal, xoá session, SecretStore, tích hợp GitHub/Vercel/Remote/Pipeline.
- `src/preload` — cầu nối IPC an toàn.
- `src/renderer` — giao diện React.
- `packages/muse-host` — WSS Gateway, chứng chỉ self-signed, Telegram worker/MCP, và cấu hình đóng gói `.deb`/`.rpm`.
- `build/` — script NSIS của bộ cài và `check-muse.ps1` (kiểm tra CLI trên máy hoặc Docker Desktop, chỉ đọc).
- `scripts/` — build, sinh icon, smoke MSP, script chụp màn hình bằng provider `echo` (không gọi model).
- `tests/` — `unit/` (Vitest) và `e2e/` (Playwright; `launch.ts` mở app với hồ sơ, data home và provider `echo` ở thư mục tạm).
