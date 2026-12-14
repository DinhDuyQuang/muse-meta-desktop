# Yêu cầu Muse Desktop v0.4: quyết định và tiến độ

Nguồn: 23 yêu cầu của người dùng và câu trả lời của người dùng cho các điểm mở. Trạng thái: ✅ xong · 🟡 một phần · ⏳ chưa làm.

## Quyết định đã chốt

| Điểm | Quyết định |
|---|---|
| D1 Skills/Plugins/Hooks khi chưa mở session | Không tạo session nền. Vẫn xem được cả toàn cục và dự án đang chọn: dùng lệnh một lần của CLI (`muse skills list --workspace`, `muse mcp`, `muse plugins`) |
| D2 Phạm vi cài skill | Cả hai, người dùng chọn Toàn cục hoặc Dự án khi cài |
| D3 Vị trí cài đặt | `%USERPROFILE%\.config\muse-desktop\userSettings.json` |
| D4 Hạn mức | Hạn mức của cả tài khoản (mọi session, mọi đoạn chat), không theo session. Muse chỉ công bố cửa sổ 5 giờ và tuần; không có hạn mức tháng |
| D5 Voice | Chuyển giọng nói thành chữ. Muse CLI có sẵn `muse voice transcribe` (đã xác minh), dùng nó; nút micro ở mỗi câu trả lời để đọc to |
| D6 Video | Tạo video và xem ngay trong khung chat, có nút tải về. Phải miễn phí vĩnh viễn |
| D7 Tự chọn model | Ưu tiên chất lượng, được đổi model giữa chừng, kiểu "Orchestrator". Mặc định có sẵn, người dùng chỉnh model và effort cho từng loại yêu cầu |
| D8 Docker | Đăng nhập trong container bằng `muse login`. Phải đọc được file đính kèm và file trong dự án |
| D9 Thiết kế | Bản mẫu dashboard đã duyệt. Logo: phương án **B** (bong bóng chat, `design/logo-b-bubble.svg`). Bảng màu: giữ kem ấm + hồng của Muse, thêm nhiều sắc độ **cả xanh dương và xanh lá** (theme và màu nhấn đa dạng hơn) |
| D10 Tạo video | Dùng skill `blender` có sẵn của Muse (render trên máy, miễn phí) kết hợp ffmpeg; phát video ngay trong khung chat, có nút tải về |

Ghi chú: Muse Code là sản phẩm của Meta (cài từ `dev.meta.ai`, provider `meta`), không phải Google.

## Tiến độ

| # | Yêu cầu | Trạng thái | Ghi chú |
|---|---|---|---|
| 1 | Thêm option giao diện | ⏳ | Giai đoạn 2, sau khi duyệt bản mẫu |
| 2 | Thiết kế lại toàn bộ | 🟡 | Bản mẫu `design/preview.html`; đã thêm theme `muse-light`/`muse-dark` (mặc định `muse-light`) |
| 3 | Quản lý nhiều workflow | ⏳ | Giai đoạn 3 |
| 4 | Tác vụ nền không hiển thị | ✅ | Bảng Tác vụ gom mọi session đang mở (không chỉ tab hiện tại), tự làm mới 3 giây, thêm toolCall chạy nền từ transcript, xem output (`task/readTail`) |
| 5 | Hồ sơ, tên hiển thị | 🟡 | Đã có khoá `displayName`; giao diện Hồ sơ ở giai đoạn 2 |
| 6 | Menu Cài đặt | 🟡 | Nhóm lại tab (Chung, Giao diện, Skills, MCP, Plugins, Hooks, Cấu hình CLI, Tài khoản, Chẩn đoán); thiết kế lại ở giai đoạn 2 |
| 7 | Skills đúng danh sách + cài từ GitHub | ✅ | Xem [extensions.md](extensions.md) |
| 8 | MCP xem/sửa/thêm JSON, Apply ngay | ✅ | Ghi qua `muse mcp add-json`, kết nối lại để áp dụng |
| 9 | Plugin và Hook | ✅ | Plugins qua `muse plugins`; Hooks từ settings.json và `hook/list` |
| 10 | Tắt sandbox mặc định | ✅ | `hostFlags.disableSandbox = true`, áp dụng cả bản cài cũ khi chuyển dữ liệu |
| 11 | Bỏ qua Allow/Apply | ✅ | Tuỳ chọn "Tự động cho phép" (`allowAll`), Cài đặt ▸ Chung |
| 12 | Dashboard khi mở app | ⏳ | Giai đoạn 2 (bản mẫu đã có) |
| 13 | Dán ảnh vào chat | ✅ | Ctrl+V và kéo thả ảnh vào khung soạn, có ảnh thu nhỏ |
| 14 | Browser MCP | ✅ | Thẻ "Thêm Browser MCP" ở màn hình MCP |
| 15 | Mặc định MEDIUM và muse-spark-1.3 | ✅ | Session mới luôn dùng mặc định của Desktop; ghi vào CLI nếu CLI chưa có |
| 16 | UI và icon theo Muse | 🟡 | 3 phương án logo trong `design/`, chờ chọn |
| 17 | Voice, ảnh, video | ⏳ | Giai đoạn 3 |
| 18 | Tự chọn model | ⏳ | Giai đoạn 3 |
| 19 | userSettings.json | ✅ | Xem [settings.md](settings.md) |
| 20 | Hạn mức | ✅ | `usage/refresh`: cả tài khoản, không cần session, tự kiểm tra mỗi 5 phút |
| 21 | File Explorer + tag file | ⏳ | Giai đoạn 3 |
| 22 | Mọi dự án "Tin cậy" | ✅ | `hostFlags.trustWorkspace = true` |
| 23 | CLI trên Docker | ⏳ | Giai đoạn 4 |

## Kế hoạch còn lại

1. **Giai đoạn 2, thiết kế** (sau khi duyệt bản mẫu và chọn logo): dashboard là màn hình đầu, sidebar mới có hồ sơ, Cài đặt hai cột, option giao diện (sáng/tối/theo hệ thống, màu nhấn, mật độ, cỡ chữ, bo góc, độ rộng khung chat, giảm chuyển động), icon ứng dụng.
2. **Giai đoạn 3, tính năng**: bảng Workflows (pause/resume/cancel, skip/retry bước), File Explorer và tag nhiều file/thư mục, voice (ghi âm → `muse voice transcribe`, đọc to câu trả lời), video/ảnh trong khung chat, chế độ model "Tự động".
3. **Giai đoạn 4, Docker**: `docker/` với Dockerfile và `docker-compose.yml`, tuỳ chọn "CLI trên máy / CLI trên Docker".
4. **Phát hành**: bump phiên bản, bộ cài, tài liệu người dùng.
