# Tài liệu Muse Desktop

- [Nhật ký thay đổi](../CHANGELOG.md): thay đổi từ bản 0.5.0 đến 0.11.0.
- [Hướng dẫn sử dụng](guide.md): Trang chủ, cuộc trò chuyện mới và chat chung, sidebar, popup Workflows/Tác vụ nền/Lịch sử/Pipeline, Thùng rác, Thư viện & phân tích file, Lưu trữ, Diff Viewer, Cá nhân hoá/Memory/RAG, Bí mật & Kết nối (GitHub, Vercel, Telegram), Remote Host, ảnh nền/font/con trỏ.
- [Kiến trúc](architecture.md): cấu trúc mã nguồn, quy tắc vận hành, luồng nghiệp vụ, dữ kiện về Muse CLI đã xác minh.
- [Cài đặt (`userSettings.json`)](settings.md): vị trí file (Windows & Linux), các khoá cấu hình, tin cậy và sandbox.
- [Chạy Muse CLI trên Docker](docker.md): `docker compose up -d`, đăng nhập trong container, mount dự án, chuyển đường dẫn `E:\x` ↔ `/host/e/x`, giới hạn, xử lý sự cố.
- [Skills, MCP, Plugins, Hooks](extensions.md): cài skill từ GitHub, Catalog MCP (`mode: optional`, `${VAR}`), Catalog Plugins, danh mục Hook Recipes.
- [Báo cáo tối ưu token](token-report.md): so sánh baseline và cơ chế tiết kiệm token (`turn_telemetry`, `SentAttachmentTracker`, `ContextComposer`).
- [Hướng dẫn `muse-host` (Remote Gateway & `.deb`)](muse-host.md): `init`, `pair`, `secret`, systemd service và ghép nối với Desktop.
- [Ma trận kiểm thử Linux](linux-matrix.md): danh sách kiểm tra trên Ubuntu Desktop (`.deb`) và Fedora Workstation (`.rpm`).
- [Tương thích Muse CLI](cli-compat.md): ma trận 1.4.28/1.5.1, dữ kiện CLI đã xác minh, `npm run msp:diff` ([báo cáo 1.4.28 → 1.5.1](msp-diff-1.4.28-1.5.1.md)).
- [Kế hoạch v0.5 → v0.11](plan-v0.5/plan.md): task theo phase, quyết định đã chốt; [tiến độ](plan-v0.5/progress.md).
- [Yêu cầu v0.4](requirements-v0.4.md): phân tích 23 yêu cầu, quyết định đã chốt, tiến độ theo giai đoạn.
- [Bản mẫu thiết kế](../design/preview.html): dashboard sáng/tối và 3 phương án logo (ảnh `design/preview-*.png`).
