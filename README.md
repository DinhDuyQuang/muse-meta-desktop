# muse-meta-desktop

Muse Desktop là ứng dụng giao diện (Windows) cho **Muse Code CLI**. CLI vẫn là thành phần thực thi chính; ứng dụng chỉ thêm lớp giao diện và dùng chung cấu hình, session với CLI. Bạn vẫn chạy `muse` trong CMD/PowerShell như trước.

Phiên bản hiện tại: **0.4.0**. Các thay đổi của bản 0.4 và trạng thái từng yêu cầu: [docs/requirements-v0.4.md](docs/requirements-v0.4.md).

## Cài đặt

1. Cài Muse Code CLI trước (theo hướng dẫn của Meta Dashboard), trong PowerShell:
   ```powershell
   irm https://dev.meta.ai/install.ps1 | iex
   ```
2. Tải `MuseDesktop-Setup-<version>.exe` ở mục **Releases** và chạy. Bộ cài kiểm tra Muse Code CLI trước khi cài; nếu chưa có, nó hiển thị lệnh trên và không thay đổi gì trên máy.

Gỡ cài đặt: Start Menu ▸ "Gỡ cài đặt Muse Desktop", hoặc Settings ▸ Apps ▸ Installed apps.

## Tính năng

- Nhiều dự án (thư mục), mỗi dự án có danh sách session riêng; mở nhiều session cùng lúc thành tab.
- Chat với Muse qua `muse serve` (Muse Session Protocol): streaming, tool call, phê duyệt, câu hỏi, subagent, todo, goal.
- Lệnh slash của TUI, skills, `!lệnh` để chạy shell; chức năng chỉ có trong TUI có nút "Mở trong terminal".
- Usage (`/usage`) từ dữ liệu CLI đã ghi nhận, không gửi yêu cầu thêm tới model: cửa sổ 5 giờ và hạn mức tuần (% đã dùng, thời điểm đặt lại) ở header và bảng Usage.
- Kiểm tra và cập nhật Muse Code CLI (Cài đặt ▸ CLI/Runtime, hoặc bảng Trạng thái): đọc manifest kênh phát hành, cập nhật bằng chính launcher chính thức (`.muse-launcher.ps1`).
- Cài đặt Muse CLI (ghi qua chính CLI, có xác nhận), tài khoản, quyền, MCP/plugins/hooks, 24 theme giống TUI.
- Xoá session: chuyển thư mục session vào Thùng rác của Windows (CLI không có lệnh xoá).
- Dashboard khi mở app: lời chào, bắt đầu nhanh, hạn mức 5 giờ/tuần của cả tài khoản, workflow và tác vụ nền đang chạy, session gần đây.
- Workflows: theo dõi nhiều workflow cùng lúc, tạm dừng/tiếp tục/huỷ, bỏ qua hoặc chạy lại từng bước.
- File Explorer của dự án, chọn nhiều file/thư mục và tag vào chat (`@đường/dẫn`).
- Giọng nói: nút micro (chuyển thành chữ bằng `muse voice transcribe`) và nút đọc to câu trả lời.
- Ảnh và video: dán/kéo ảnh, đính kèm video mp4/mov, xem ảnh/video Muse tạo ngay trong chat và tải về; tạo video bằng skill `blender`.
- Chế độ model "Tự động": chọn model và mức suy luận theo loại yêu cầu (tin nhắn, code, ảnh, video, giọng nói).
- Tuỳ chọn giao diện: sáng/tối/theo hệ thống, 7 họ theme Muse (hồng, xanh dương, xanh lá), màu nhấn, mật độ, bo góc, độ rộng khung chat, cỡ chữ, giảm chuyển động.
- CLI trên Docker: `docker compose up -d` trong `docker/`, chọn "CLI trên Docker" trong Cài đặt ▸ CLI/Runtime; dự án đã ghim được mount và đường dẫn được chuyển tự động ([docs/docker.md](docs/docker.md)).
- Nhật ký mọi lệnh gửi tới CLI, phân loại chỉ đọc / ghi session / ghi cấu hình / dùng model.

Tài liệu: [docs/](docs/README.md).

## Phát triển

Yêu cầu: Node.js 22+, Windows, Muse Code CLI đã cài.

```bash
npm install
npm start          # build và chạy ứng dụng
npm run typecheck
npm run dist       # tạo bộ cài release/MuseDesktop-Setup-<version>.exe
npm run gen:msp    # sinh lại src/shared/msp/msp.d.ts từ CLI đang cài
```

Cấu trúc:

- `src/main` — tiến trình Electron: tìm CLI, chạy `muse serve`, chặn lệnh theo `src/shared/method-policy.ts`, mở terminal, xoá session.
- `src/preload` — cầu nối IPC an toàn.
- `src/renderer` — giao diện React.
- `build/` — script NSIS của bộ cài và `check-muse.ps1` (kiểm tra CLI, chỉ đọc).
- `scripts/` — build, sinh icon, kiểm thử đầu-cuối bằng provider `echo` (không gọi model).
